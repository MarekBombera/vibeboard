import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import { type CallToolResult, type McpServer } from '@modelcontextprotocol/server';

import {
	registerArtboardTools,
	registerExtractImagesTool,
	resolveAfterEdit,
	resolveErrorOf,
} from './artboardTools';
import { createArtboard } from '../disk/artboardFs';
import { type CanvasFrame, serializeCanvasLayout } from '../disk/canvasLayout';
import {
	FIRST_PAGE_ID,
	CANVAS_SCHEMA_VERSION,
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	ROW_GAP,
	UNMEASURED_FRAME_HEIGHT,
	artboardHtmlPathSegments,
	artboardsDirSegments,
	COMMENTS_SCHEMA_VERSION,
	canvasPathSegments,
	commentsPathSegments,
	frameHeightsPathSegments,
	manifestPathSegments,
} from '../disk/layout';
import { InvalidArgsError, LockTimeoutError } from '../disk/errors';
import { resolveOpenPage } from '../disk/openPage';
import { VIBEBOARD_WORKSPACE_ROOTS_ENV } from './mcpIdentity';
import {
	DELETE_ARTBOARD_TOOL,
	EDIT_ARTBOARD_TOOL,
	EXTRACT_IMAGES_TOOL,
	LIST_ARTBOARDS_TOOL,
	PLACE_FRAME_TOOL,
	READ_ARTBOARD_TOOL,
	SET_ACTIVE_ARTBOARD_TOOL,
	SET_ARTBOARD_TOOL,
	UPDATE_ARTBOARD_TOOL,
} from './toolNames';

type CapturedHandler = (args: Record<string, unknown>) => Promise<CallToolResult>;

const tempRoots: string[] = [];

const makeTempRoot = async (): Promise<string> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-tools-'));
	tempRoots.push(workspaceRoot);
	return workspaceRoot;
};

afterEach(async () => {
	vi.restoreAllMocks();
	await Promise.all(
		tempRoots.splice(0).map((workspaceRoot) => rm(workspaceRoot, { recursive: true, force: true })),
	);
});

// toMcpToolError logs a DiskError to MCP stderr; a test that expects one asserts the line.
const spyStderr = () => vi.spyOn(process.stderr, 'write').mockReturnValue(true);

const loggedSymlinkDiskError = (stderr: ReturnType<typeof spyStderr>): boolean =>
	stderr.mock.calls.some(
		([line]) =>
			String(line).startsWith('vibeboard MCP: DiskError: ') &&
			String(line).includes('canvas.json must be a regular file (symlinks rejected).'),
	);

const captureHandlers = (): Map<string, CapturedHandler> => {
	const handlers = new Map<string, CapturedHandler>();
	// A client without the roots capability: the env roots are used.
	const stubServer = {
		server: { getClientCapabilities: () => undefined, setNotificationHandler: () => {} },
		registerTool: (name: string, _config: unknown, handler: CapturedHandler): void => {
			handlers.set(name, handler);
		},
	} as unknown as McpServer;
	registerArtboardTools(stubServer);
	registerExtractImagesTool(stubServer);
	return handlers;
};

const withWorkspaceRootsEnv = async (
	workspaceRoot: string,
	run: () => Promise<void>,
): Promise<void> => {
	const previousRoots = process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV] = JSON.stringify([workspaceRoot]);
	try {
		await run();
	} finally {
		if (previousRoots === undefined) {
			delete process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
		} else {
			process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV] = previousRoots;
		}
	}
};

const textOf = (result: CallToolResult): string => {
	const [firstBlock] = result.content;
	assert(firstBlock?.type === 'text');
	return firstBlock.text;
};

const bodyOf = (result: CallToolResult): Record<string, unknown> =>
	JSON.parse(textOf(result)) as Record<string, unknown>;

const errorCodeOf = (result: CallToolResult): unknown => {
	assert.equal(result.isError, true);
	return bodyOf(result).code;
};

const handlerFor = (toolName: string): CapturedHandler => {
	const handler = captureHandlers().get(toolName);
	assert.ok(handler !== undefined);
	return handler;
};

const captureStderr = async (run: () => Promise<void>): Promise<string> => {
	const originalWrite = process.stderr.write.bind(process.stderr);
	let captured = '';
	process.stderr.write = (chunk: string | Uint8Array): boolean => {
		captured += String(chunk);
		return true;
	};
	try {
		await run();
	} finally {
		process.stderr.write = originalWrite;
	}
	return captured;
};

test('filesystem errno goes to stderr, never into the tool result', async (context) => {
	if (process.getuid?.() === 0) {
		context.skip('root ignores chmod');
		return;
	}
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		const setArtboard = handlerFor(SET_ARTBOARD_TOOL);
		assert.equal((await setArtboard({ artboardId: 'hero', html: '<p>v1</p>' })).isError, false);
		const artboardsDir = join(workspaceRoot, ...artboardsDirSegments(FIRST_PAGE_ID));
		await chmod(artboardsDir, 0o000);
		let result: CallToolResult | undefined;
		try {
			const stderr = await captureStderr(async () => {
				result = await handlerFor(READ_ARTBOARD_TOOL)({ artboardId: 'hero' });
			});
			assert.match(stderr, /EACCES/);
		} finally {
			await chmod(artboardsDir, 0o755);
		}
		assert.ok(result !== undefined);
		assert.equal(errorCodeOf(result), 'DISK_ERROR');
		const resultText = textOf(result);
		assert.doesNotMatch(resultText, /EACCES|\n\s+at /);
		assert.ok(!resultText.includes(workspaceRoot));
	});
});

const canvasFileOf = (workspaceRoot: string): string =>
	join(workspaceRoot, ...canvasPathSegments(FIRST_PAGE_ID));

const readCanvasText = async (workspaceRoot: string): Promise<string | undefined> => {
	try {
		return await readFile(canvasFileOf(workspaceRoot), 'utf8');
	} catch {
		return undefined;
	}
};

// Through the disk lib, not set_artboard, so the frames stay unplaced (no canvas.json entry).
const seedArtboards = async (workspaceRoot: string, ids: readonly string[]): Promise<void> => {
	const page = await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	for (const artboardId of ids) {
		await createArtboard({
			page,
			artboardId,
			html: `<p>${artboardId}</p>`,
			title: artboardId,
			writeEnsurePanelMarker: false,
		});
	}
};

test('place_frame writes the stored layout and returns every frame', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero', 'hero-alt']);
		const result = await handlerFor(PLACE_FRAME_TOOL)({ id: 'hero', group: 'Desktop' });
		assert.equal(result.isError, false);

		const heroFrame = {
			id: 'hero',
			label: 'hero',
			x: 0,
			y: 0,
			width: DEFAULT_FRAME_WIDTH,
			group: 'Desktop',
		};
		const heroAlt = {
			id: 'hero-alt',
			label: 'hero-alt',
			x: DEFAULT_FRAME_WIDTH + FRAME_GAP,
			y: 0,
			width: DEFAULT_FRAME_WIDTH,
		};
		// The unplaced sibling is pinned where it stood.
		assert.equal(
			await readCanvasText(workspaceRoot),
			serializeCanvasLayout({ version: CANVAS_SCHEMA_VERSION, frames: [heroAlt, heroFrame] }),
		);
		assert.deepEqual(bodyOf(result).frames, [heroAlt, heroFrame]);
	});
});

test('list_artboards returns frames with auto-placed artboards and does not write', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const result = await handlerFor(LIST_ARTBOARDS_TOOL)({});
		assert.equal(result.isError, false);
		assert.deepEqual(
			(bodyOf(result).frames as Record<string, unknown>[]).map(
				({ artboardId, label, x, y, width }) => ({ artboardId, label, x, y, width }),
			),
			[{ artboardId: 'hero', label: 'hero', x: 0, y: 0, width: DEFAULT_FRAME_WIDTH }],
		);
		assert.equal(await readCanvasText(workspaceRoot), undefined);
	});
});

test('place_frame with an unknown id is ARTBOARD_NOT_FOUND and creates no file', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		const placeFrame = handlerFor(PLACE_FRAME_TOOL);
		assert.equal(errorCodeOf(await placeFrame({ id: 'hero' })), 'ARTBOARD_NOT_FOUND');
		await seedArtboards(workspaceRoot, ['hero']);
		const result = await placeFrame({ id: 'missing' });
		assert.equal(errorCodeOf(result), 'ARTBOARD_NOT_FOUND');
		assert.equal(bodyOf(result).artboardId, 'missing');
		assert.equal(await readCanvasText(workspaceRoot), undefined);
	});
});

test('a symlinked canvas.json is DISK_ERROR and is left alone', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const targetPath = join(workspaceRoot, 'elsewhere.json');
		const targetText = serializeCanvasLayout({ version: CANVAS_SCHEMA_VERSION, frames: [] });
		await writeFile(targetPath, targetText);
		await symlink(targetPath, canvasFileOf(workspaceRoot));
		const stderr = spyStderr();
		assert.equal(
			errorCodeOf(await handlerFor(PLACE_FRAME_TOOL)({ id: 'hero', x: 10 })),
			'DISK_ERROR',
		);
		assert.ok(loggedSymlinkDiskError(stderr));
		assert.equal(await readFile(targetPath, 'utf8'), targetText);
	});
});

test('list_artboards fails with DISK_ERROR on a symlinked canvas.json', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const targetPath = join(workspaceRoot, 'elsewhere.json');
		await writeFile(targetPath, '{}');
		await symlink(targetPath, canvasFileOf(workspaceRoot));
		const stderr = spyStderr();
		assert.equal(errorCodeOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})), 'DISK_ERROR');
		assert.ok(loggedSymlinkDiskError(stderr));
	});
});

// 13f1: placement lists through the cheap scan, which never reads the manifest.
test('place_frame places past a corrupt manifest and leaves it alone', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const manifestPath = join(workspaceRoot, ...manifestPathSegments(FIRST_PAGE_ID));
		await writeFile(manifestPath, '{ not json');
		const result = await handlerFor(PLACE_FRAME_TOOL)({ id: 'hero', x: 10 });
		assert.equal(result.isError, false, textOf(result));
		assert.equal(await readFile(manifestPath, 'utf8'), '{ not json');
	});
});

test('list_artboards without an artboards dir returns empty frames and skips canvas.json', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		// A page folder with no artboards dir.
		await resolveOpenPage({ workspaceRoot, createIfFresh: true });
		await writeFile(canvasFileOf(workspaceRoot), '{ not json');
		const result = await handlerFor(LIST_ARTBOARDS_TOOL)({});
		assert.equal(result.isError, false);
		assert.deepEqual(bodyOf(result).frames, []);
		assert.equal('artboards' in bodyOf(result), false);
	});
});

const writeCanvas = async (workspaceRoot: string, frames: CanvasFrame[]): Promise<void> => {
	await writeFile(
		canvasFileOf(workspaceRoot),
		serializeCanvasLayout({ version: CANVAS_SCHEMA_VERSION, frames }),
	);
};

const storedFrames = async (workspaceRoot: string): Promise<CanvasFrame[]> =>
	(JSON.parse((await readCanvasText(workspaceRoot)) ?? '{}') as { frames: CanvasFrame[] }).frames;

const createWith = async (args: Record<string, unknown>): Promise<Record<string, unknown>> => {
	const result = await handlerFor(SET_ARTBOARD_TOOL)({ html: '<p>new</p>', ...args });
	assert.equal(result.isError, false, textOf(result));
	return bodyOf(result);
};

test('set_artboard with neither group nor after starts a new row below every frame', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		const first = await createWith({ artboardId: 'first', title: '' });
		// An empty page: the origin; an empty title labels the frame with its id.
		assert.deepEqual(first.frame, { label: 'first', x: 0, y: 0, width: DEFAULT_FRAME_WIDTH });
		const second = await createWith({ artboardId: 'second', title: 'Second', width: 390 });
		assert.deepEqual(second.frame, {
			label: 'Second',
			x: 0,
			y: UNMEASURED_FRAME_HEIGHT + ROW_GAP,
			width: 390,
		});
		assert.deepEqual(await storedFrames(workspaceRoot), [
			{ id: 'first', label: 'first', x: 0, y: 0, width: DEFAULT_FRAME_WIDTH },
			{ id: 'second', label: 'Second', x: 0, y: UNMEASURED_FRAME_HEIGHT + ROW_GAP, width: 390 },
		]);
	});
});

test('set_artboard after lands at the end of the anchor row; group appends to its row; nothing else moves', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['v1', 'v2', 'zz-hand']);
		const stored: CanvasFrame[] = [
			{ id: 'v1', label: 'v1', x: 0, y: 500, width: 400, group: 'Pricing' },
			{ id: 'v2', label: 'v2', x: 424, y: 500, width: 400, group: 'Pricing' },
		];
		await writeCanvas(workspaceRoot, stored);
		// zz-hand has no entry: it resolves right of v2, and must stay there.
		const handBefore = {
			id: 'zz-hand',
			label: 'zz-hand',
			x: 824 + FRAME_GAP,
			y: 500,
			width: DEFAULT_FRAME_WIDTH,
		};
		const v3 = await createWith({ artboardId: 'v3', title: 'Pricing v3', after: 'v1' });
		// The row is the anchor's group; the hand-written frame at the same y is pushed past.
		assert.deepEqual(v3.frame, {
			label: 'Pricing v3',
			x: handBefore.x + DEFAULT_FRAME_WIDTH + FRAME_GAP,
			y: 500,
			width: 400,
			group: 'Pricing',
		});
		const afterFirst = await storedFrames(workspaceRoot);
		assert.deepEqual(afterFirst.slice(0, 3), [...stored, handBefore]);

		const v4 = await createWith({ artboardId: 'v4', title: 'Pricing v4', group: 'Pricing' });
		assert.deepEqual(v4.frame, {
			label: 'Pricing v4',
			x: (v3.frame as CanvasFrame).x + 400 + FRAME_GAP,
			y: 500,
			width: DEFAULT_FRAME_WIDTH,
			group: 'Pricing',
		});
		assert.deepEqual((await storedFrames(workspaceRoot)).slice(0, 4), afterFirst);
	});
});

test('set_artboard keeps an unplaced frame whose id sorts after the new id in its old slot', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['a', 'z']);
		await writeCanvas(workspaceRoot, [{ id: 'a', label: 'a', x: 0, y: 0, width: 400 }]);
		const listed = bodyOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})).frames as (Omit<
			CanvasFrame,
			'id'
		> & { artboardId: string })[];
		const zListed = listed.find(({ artboardId }) => artboardId === 'z');
		assert.ok(zListed);
		const zBefore = {
			id: zListed.artboardId,
			label: zListed.label,
			x: zListed.x,
			y: zListed.y,
			width: zListed.width,
		};
		await createWith({ artboardId: 'm', title: 'M' });
		const zAfter = (await storedFrames(workspaceRoot)).find(({ id }) => id === 'z');
		assert.deepEqual(zAfter, zBefore);
	});
});

test('set_artboard with an unknown after, or after naming itself, writes no artboard', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const setArtboard = handlerFor(SET_ARTBOARD_TOOL);
		for (const after of ['missing', 'new', 'bad id!']) {
			const result = await setArtboard({ artboardId: 'new', html: '', after });
			assert.equal(errorCodeOf(result), 'INVALID_ARGS', after);
			assert.equal(
				bodyOf(result).message,
				'after names no artboard on this page. Fix args and retry.',
			);
		}
		const listed = bodyOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})).frames as {
			artboardId: string;
		}[];
		assert.deepEqual(
			listed.map(({ artboardId }) => artboardId),
			['hero'],
		);
	});
});

test('set_artboard on a corrupt canvas.json creates the artboard and returns placementError', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		await writeFile(canvasFileOf(workspaceRoot), '{ not json');
		const body = await createWith({ artboardId: 'new' });
		assert.equal(body.artboardId, 'new');
		assert.equal('frame' in body, false);
		const placementError = body.placementError as { code: string; message: string };
		assert.equal(placementError.code, 'CORRUPT_CANVAS');
		// D1: the artboard exists, so path names it.
		assert.equal(body.path, join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'new')));
		assert.match(
			placementError.message,
			/ The artboard was created but not placed: tell the user canvas\.json needs repair\.$/,
		);
		assert.equal(await readCanvasText(workspaceRoot), '{ not json');
	});
});

// place_frame has no group-row target: a group retry is told to use after, and a plain one that
// place_frame({ id }) pins the frame where it stands.
test('set_artboard placementError retry advice matches what place_frame can do', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero']);
		const targetPath = join(workspaceRoot, 'elsewhere.json');
		await writeFile(targetPath, '{}');
		await symlink(targetPath, canvasFileOf(workspaceRoot));
		const stderr = spyStderr();
		const advice = async (args: Record<string, unknown>): Promise<string> => {
			const placementError = (await createWith(args)).placementError as {
				code: string;
				message: string;
			};
			assert.equal(placementError.code, 'DISK_ERROR');
			return placementError.message;
		};
		assert.match(
			await advice({ artboardId: 'grouped', group: 'checkout' }),
			/ The artboard was created but not placed: call place_frame with this id, the same group and width, and after: the last frame of that group's row \(none yet: leave after out\)\.$/,
		);
		assert.match(
			await advice({ artboardId: 'next', after: 'hero' }),
			/ call place_frame with this id and the same after, plus width and group: the ones you passed, else the after frame's\.$/,
		);
		assert.match(
			await advice({ artboardId: 'ungrouped', group: '' }),
			/ call place_frame\(\{ id \}\) to pin it where it stands now\.$/,
		);
		assert.match(
			await advice({ artboardId: 'plain' }),
			/ call place_frame\(\{ id \}\) to pin it where it stands now\.$/,
		);
		assert.ok(loggedSymlinkDiskError(stderr));
	});
});

test('place_frame after moves the frame to the end of the anchor row, keeping its group, label and width', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['v1', 'v2', 'moved']);
		await writeCanvas(workspaceRoot, [
			{ id: 'v1', label: 'v1', x: 0, y: 0, width: 400, group: 'Pricing' },
			{ id: 'v2', label: 'v2', x: 424, y: 0, width: 400, group: 'Pricing' },
			{ id: 'moved', label: 'Moved', x: 0, y: 3000, width: 390, group: 'Mobile' },
		]);
		const result = await handlerFor(PLACE_FRAME_TOOL)({ id: 'moved', after: 'v1' });
		assert.equal(result.isError, false, textOf(result));
		const body = bodyOf(result);
		// The row is the anchor's group; the frame keeps its own group (never the anchor's).
		assert.deepEqual(
			(body.frames as CanvasFrame[]).find(({ id }) => id === 'moved'),
			{
				id: 'moved',
				label: 'Moved',
				x: 824 + FRAME_GAP,
				y: 0,
				width: 390,
				group: 'Mobile',
			},
		);
		assert.deepEqual(body.overlaps, []);
	});
});

test('place_frame refuses after with x or y, after naming itself and an unknown after', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['hero', 'side']);
		const placeFrame = handlerFor(PLACE_FRAME_TOOL);
		const both = await placeFrame({ id: 'hero', after: 'side', x: 0 });
		assert.equal(errorCodeOf(both), 'INVALID_ARGS');
		assert.equal(
			errorCodeOf(await placeFrame({ id: 'hero', after: 'side', y: 0 })),
			'INVALID_ARGS',
		);
		for (const after of ['hero', 'missing']) {
			const result = await placeFrame({ id: 'hero', after });
			assert.equal(errorCodeOf(result), 'INVALID_ARGS', after);
			assert.equal(
				bodyOf(result).message,
				'after names no artboard on this page. Fix args and retry.',
			);
		}
		assert.equal(await readCanvasText(workspaceRoot), undefined);
	});
});

test('place_frame lists the frames the placed one overlaps, in list order', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['a', 'b', 'c']);
		await writeCanvas(workspaceRoot, [
			{ id: 'b', label: 'b', x: 0, y: 0, width: 400 },
			{ id: 'a', label: 'a', x: 5000, y: 0, width: 400 },
			{ id: 'c', label: 'c', x: 300, y: 1000, width: 400 },
		]);
		const placeFrame = handlerFor(PLACE_FRAME_TOOL);
		// Unmeasured frames are 1200 px tall: at y 100 it reaches into b and c.
		assert.deepEqual(bodyOf(await placeFrame({ id: 'a', x: 200, y: 100 })).overlaps, ['b', 'c']);
		// Its left edge touches c's right edge: no overlap.
		assert.deepEqual(bodyOf(await placeFrame({ id: 'a', x: 700, y: 0 })).overlaps, []);
	});
});

const writeHeights = async (
	workspaceRoot: string,
	heights: Record<string, number>,
): Promise<void> => {
	await writeFile(
		join(workspaceRoot, ...frameHeightsPathSegments(FIRST_PAGE_ID)),
		JSON.stringify({ version: 1, heights }),
	);
};

test('placement and list_artboards use the measured height hint', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await seedArtboards(workspaceRoot, ['tall', 'plain']);
		await writeCanvas(workspaceRoot, [
			{ id: 'tall', label: 'tall', x: 0, y: 0, width: 400 },
			{ id: 'plain', label: 'plain', x: 424, y: 0, width: 400 },
		]);
		// A hint for an id not on the page is ignored.
		await writeHeights(workspaceRoot, { tall: 3000, ghost: 9000 });
		const listed = bodyOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})).frames as Record<
			string,
			unknown
		>[];
		assert.deepEqual(
			listed.map(({ artboardId, height }) => [artboardId, height]),
			[
				['tall', 3000],
				['plain', undefined],
			],
		);
		assert.equal('height' in (listed[1] ?? {}), false);
		const next = await createWith({ artboardId: 'next' });
		assert.deepEqual(next.frame, {
			label: 'Frame',
			x: 0,
			y: 3000 + ROW_GAP,
			width: DEFAULT_FRAME_WIDTH,
		});
	});
});

// F-404: a reused id is a new frame; the deleted frame's height hint never applies to it.
test('set_artboard drops a stale height hint left by a deleted frame with the same id', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await createWith({ artboardId: 'hero' });
		await createWith({ artboardId: 'side' });
		await writeHeights(workspaceRoot, { hero: 3000, side: 500 });
		const deleted = await handlerFor(DELETE_ARTBOARD_TOOL)({ artboardId: 'hero' });
		assert.equal(deleted.isError, false, textOf(deleted));
		await createWith({ artboardId: 'hero' });
		const listed = bodyOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})).frames as Record<
			string,
			unknown
		>[];
		assert.deepEqual(
			listed.map(({ artboardId, height }) => [artboardId, height]),
			[
				['side', 500],
				['hero', undefined],
			],
		);
		assert.deepEqual(
			JSON.parse(
				await readFile(join(workspaceRoot, ...frameHeightsPathSegments(FIRST_PAGE_ID)), 'utf8'),
			),
			{ version: 1, heights: { side: 500 } },
		);
	});
});

test('MCP results carry activeSetBy and the renamed label; set_active_artboard stays { activeArtboardId }', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await createWith({ artboardId: 'pricing', title: 'Pricing' });
		await createWith({ artboardId: 'other', title: 'Other' });
		const setActive = await handlerFor(SET_ACTIVE_ARTBOARD_TOOL)({ artboardId: 'pricing' });
		assert.equal(setActive.isError, false, textOf(setActive));
		const { page: _page, ...setActiveBody } = bodyOf(setActive);
		assert.deepEqual(setActiveBody, { activeArtboardId: 'pricing' });
		assert.equal(bodyOf(await handlerFor(LIST_ARTBOARDS_TOOL)({})).activeSetBy, 'agent');
		const read = bodyOf(await handlerFor(READ_ARTBOARD_TOOL)({}));
		assert.equal(read.activeSetBy, 'agent');
		assert.equal(
			bodyOf(await handlerFor(READ_ARTBOARD_TOOL)({ artboardId: 'other' })).activeSetBy,
			null,
		);

		const updated = bodyOf(
			await handlerFor(UPDATE_ARTBOARD_TOOL)({
				artboardId: 'pricing',
				html: '<p>v2</p>',
				baseHash: read.hash,
				title: 'Pricing v2',
			}),
		);
		assert.equal(updated.label, 'Pricing v2');
		assert.equal(
			(await storedFrames(workspaceRoot)).find(({ id }) => id === 'pricing')?.label,
			'Pricing v2',
		);
	});
});

test('resolveAfterEdit never throws: a comment resolved or deleted meanwhile is a resolveError', async () => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-resolve-'));
	tempRoots.push(workspaceRoot);
	const page = await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	await writeFile(
		join(workspaceRoot, ...commentsPathSegments(page.pageId)),
		JSON.stringify({
			version: COMMENTS_SCHEMA_VERSION,
			comments: [
				{
					id: 'c1',
					frameId: 'hero',
					artboard: 'Hero',
					version: 1,
					selector: 'p',
					tagName: 'p',
					text: 'hero',
					rect: { x: 0, y: 0, width: 10, height: 10 },
					pin: { x: 0.5, y: 0.5 },
					styles: {},
					body: 'Fix it',
					isPage: false,
					status: 'resolved',
					createdAt: '2026-12-10T10:00:00.000Z',
					replies: [],
				},
			],
		}),
	);
	const outcome = async (commentId: string): Promise<unknown> =>
		resolveAfterEdit({ page, changed: true, resolve: { commentId, note: 'done' } });
	const resolved = (await outcome('c1')) as { resolveError: { code: string; message: string } };
	assert.equal(resolved.resolveError.code, 'COMMENT_RESOLVED');
	assert.match(resolved.resolveError.message, /already resolved\.$/);
	const deleted = (await outcome('gone')) as { resolveError: { code: string } };
	assert.equal(deleted.resolveError.code, 'COMMENT_NOT_FOUND');
});

test('resolveErrorOf adds the next step and never leaks a foreign message', () => {
	const busy = resolveErrorOf(new LockTimeoutError());
	assert.equal(busy.code, 'WORKSPACE_BUSY');
	// F-487: the saved-edit step leads, before the lock's own "Retry in a moment".
	assert.match(busy.message, /^The edit is saved; call resolve_comment with the same commentId/);
	const full = resolveErrorOf(new InvalidArgsError("This comment's thread is full."));
	assert.equal(full.code, 'INVALID_ARGS');
	assert.match(
		full.message,
		/^The edit is saved; tell the user, who can resolve it in the panel\./,
	);
	const foreign = resolveErrorOf(new Error('secret /Users/x'));
	assert.doesNotMatch(foreign.message, /secret|\/Users/);
	assert.equal(foreign.code, 'DISK_ERROR');
});

// 15g1: a 9,000-byte PNG as a data: URL (over the 8,192-byte warning threshold).
const bigImage = (fill: number): string =>
	`data:image/png;base64,${Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		Buffer.alloc(8992, fill),
	]).toString('base64')}`;

test('writes warn only about the embedded images they add', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		const created = await handlerFor(SET_ARTBOARD_TOOL)({
			artboardId: 'hero',
			html: `<main><img src="${bigImage(1)}"></main>`,
		});
		assert.equal(created.isError, false);
		assert.deepEqual((bodyOf(created).embeddedImages as { count: number }).count, 1);

		const added = await handlerFor(EDIT_ARTBOARD_TOOL)({
			artboardId: 'hero',
			edits: [{ find: '<main>', replace: `<main><img src="${bigImage(2)}">` }],
		});
		assert.equal(added.isError, false);
		assert.deepEqual(bodyOf(added).embeddedImages, {
			count: 1,
			images: [{ mime: 'image/png', bytes: 9000 }],
			next: 'Embedded images over 8 KB cost tokens on every read. Call extract_images({ artboardId: "hero", pageId: "page-1" }) to move those in src, poster or <style> url() into .vibeboard/assets/.',
		});
		const elsewhere = await handlerFor(EDIT_ARTBOARD_TOOL)({
			artboardId: 'hero',
			edits: [{ find: '<main>', replace: '<main><p>x</p>' }],
		});
		assert.equal(elsewhere.isError, false);
		assert.equal(bodyOf(elsewhere).embeddedImages, undefined);

		const copy = await handlerFor(SET_ARTBOARD_TOOL)({ artboardId: 'copy', from: 'hero' });
		assert.equal(copy.isError, false);
		assert.equal(bodyOf(copy).embeddedImages, undefined);

		const updated = await handlerFor(UPDATE_ARTBOARD_TOOL)({
			artboardId: 'copy',
			html: `<img src="${bigImage(3)}">`,
			baseGeneration: 1,
		});
		assert.equal(updated.isError, false);
		assert.equal((bodyOf(updated).embeddedImages as { count: number }).count, 1);

		// A placement failure still carries the warning: the artboard was written.
		await writeFile(join(workspaceRoot, ...canvasPathSegments(FIRST_PAGE_ID)), '{');
		const unplaced = await handlerFor(SET_ARTBOARD_TOOL)({
			artboardId: 'unplaced',
			html: `<img src="${bigImage(4)}">`,
		});
		assert.equal(unplaced.isError, false);
		assert.notEqual(bodyOf(unplaced).placementError, undefined);
		assert.equal((bodyOf(unplaced).embeddedImages as { count: number }).count, 1);
	});
});

test('extract_images moves the image and returns path, page, extracted and skipped', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceRootsEnv(workspaceRoot, async () => {
		await handlerFor(SET_ARTBOARD_TOOL)({ artboardId: 'hero', html: `<img src="${bigImage(5)}">` });
		const result = await handlerFor(EXTRACT_IMAGES_TOOL)({ artboardId: 'hero' });
		assert.equal(result.isError, false);
		const body = bodyOf(result);
		assert.equal(body.changed, true);
		assert.equal(
			body.path,
			join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
		);
		assert.deepEqual((body.page as { id: string }).id, FIRST_PAGE_ID);
		assert.equal((body.extracted as unknown[]).length, 1);
		assert.deepEqual(body.skipped, []);
	});
});
