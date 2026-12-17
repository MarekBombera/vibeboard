import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, parse } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import { hashHtml } from '../disk/hash';
import { registerArtboardTools } from './artboardTools';
import {
	ARTBOARDS_TOMBSTONE_TEXT,
	FIRST_PAGE_ID,
	VIBEBOARD_DIR,
	LOCK_FILE,
	MAX_PATCH_EDITS,
	MAX_READ_UNITS,
	COMMENTS_SCHEMA_VERSION,
	MAX_COMMENT_REPLIES,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	commentsPathSegments,
} from '../disk/layout';
import { NOTE_MESSAGE } from '../disk/comments';
import {
	VIBEBOARD_MCP_SERVER_NAME,
	VIBEBOARD_VERSION,
	VIBEBOARD_WORKSPACE_ROOT_ENV,
	VIBEBOARD_WORKSPACE_ROOTS_ENV,
} from './mcpIdentity';
import {
	DELETE_ARTBOARD_TOOL,
	EDIT_ARTBOARD_TOOL,
	EXPORT_ARTBOARD_TOOL,
	LIST_ARTBOARDS_TOOL,
	PLACE_FRAME_TOOL,
	READ_ARTBOARD_TOOL,
	SET_ACTIVE_ARTBOARD_TOOL,
	SET_ARTBOARD_TOOL,
	UPDATE_ARTBOARD_TOOL,
} from './toolNames';

const tempRoots: string[] = [];
let contractClient: Client | undefined;
let contractServer: McpServer | undefined;

const makeTempRoot = async (): Promise<string> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-contract-'));
	tempRoots.push(workspaceRoot);
	return workspaceRoot;
};

const connectContractPair = async (): Promise<Client> => {
	contractServer = new McpServer({
		name: VIBEBOARD_MCP_SERVER_NAME,
		version: VIBEBOARD_VERSION,
	});
	registerArtboardTools(contractServer);
	contractClient = new Client({ name: 'vibeboard-contract', version: '0.0.0' });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([
		contractClient.connect(clientTransport),
		contractServer.connect(serverTransport),
	]);
	return contractClient;
};

afterEach(async () => {
	try {
		if (contractClient !== undefined) {
			await contractClient.close();
		}
	} finally {
		contractClient = undefined;
		try {
			if (contractServer !== undefined) {
				await contractServer.close();
			}
		} finally {
			contractServer = undefined;
			await Promise.all(
				tempRoots
					.splice(0)
					.map((workspaceRoot) => rm(workspaceRoot, { recursive: true, force: true })),
			);
		}
	}
});

const restoreEnvVar = (name: string, previous: string | undefined): void => {
	if (previous === undefined) {
		delete process.env[name];
		return;
	}
	process.env[name] = previous;
};

const withWorkspaceEnv = async (workspaceRoot: string, run: () => Promise<void>): Promise<void> => {
	const previousRoots = process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	const previousRoot = process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV] = JSON.stringify([workspaceRoot]);
	process.env[VIBEBOARD_WORKSPACE_ROOT_ENV] = workspaceRoot;
	try {
		await run();
	} finally {
		restoreEnvVar(VIBEBOARD_WORKSPACE_ROOTS_ENV, previousRoots);
		restoreEnvVar(VIBEBOARD_WORKSPACE_ROOT_ENV, previousRoot);
	}
};

const withoutWorkspaceEnv = async (run: () => Promise<void>): Promise<void> => {
	const previousRoots = process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	const previousRoot = process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	delete process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	delete process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	try {
		await run();
	} finally {
		restoreEnvVar(VIBEBOARD_WORKSPACE_ROOTS_ENV, previousRoots);
		restoreEnvVar(VIBEBOARD_WORKSPACE_ROOT_ENV, previousRoot);
	}
};

const describeResult = (result: CallToolResult): string =>
	JSON.stringify({
		isError: result.isError,
		content: result.content,
		structuredContent: result.structuredContent,
	});

const textBlocksOf = (result: CallToolResult): string[] => {
	if (!Array.isArray(result.content)) {
		return [];
	}
	return result.content.flatMap((block) => {
		if (
			typeof block === 'object' &&
			block !== null &&
			'type' in block &&
			block.type === 'text' &&
			'text' in block &&
			typeof block.text === 'string'
		) {
			return [block.text];
		}
		return [];
	});
};

const parsedToolBody = (result: CallToolResult): Record<string, unknown> | undefined => {
	if (
		result.structuredContent !== undefined &&
		typeof result.structuredContent === 'object' &&
		result.structuredContent !== null &&
		!Array.isArray(result.structuredContent)
	) {
		return result.structuredContent as Record<string, unknown>;
	}
	const [firstText] = textBlocksOf(result);
	if (firstText === undefined) {
		return undefined;
	}
	try {
		const parsed: unknown = JSON.parse(firstText);
		if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
	} catch {
		return undefined;
	}
	return undefined;
};

const requireToolBody = (result: CallToolResult): Record<string, unknown> => {
	const body = parsedToolBody(result);
	assert.ok(body !== undefined, `expected JSON tool body: ${describeResult(result)}`);
	return body;
};

const assertToolSuccess = (result: CallToolResult): Record<string, unknown> => {
	assert.notEqual(result.isError, true, describeResult(result));
	return requireToolBody(result);
};

const requireErrorCode = (result: CallToolResult, code: string): Record<string, unknown> => {
	assert.equal(result.isError, true, describeResult(result));
	const body = requireToolBody(result);
	assert.equal(body.code, code, describeResult(result));
	assert.equal('page' in body, false, describeResult(result));
	return body;
};

const callArtboardTool = (
	client: Client,
	name: string,
	args: Record<string, unknown> = {},
): Promise<CallToolResult> => client.callTool({ name, arguments: args });

const seedArtboard = async (
	client: Client,
	artboardId: string,
	html: string,
): Promise<CallToolResult> => {
	const result = await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId, html });
	assertToolSuccess(result);
	return result;
};

const PAGE_ONE = { id: 'page-1', title: 'Page 1' };

test('every artboard tool success carries the open page read before the op', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		// set_artboard creates the project first, so its own result already names page-1.
		const created = await seedArtboard(client, 'hero', '<p>hero</p>');
		const calls: [string, Record<string, unknown>][] = [
			[UPDATE_ARTBOARD_TOOL, { artboardId: 'hero', html: '<p>v2</p>', baseGeneration: 1 }],
			[READ_ARTBOARD_TOOL, {}],
			[LIST_ARTBOARDS_TOOL, {}],
			[PLACE_FRAME_TOOL, { id: 'hero', x: 0, y: 0 }],
			[SET_ACTIVE_ARTBOARD_TOOL, { artboardId: 'hero' }],
			[EXPORT_ARTBOARD_TOOL, {}],
		];
		const pages = [assertToolSuccess(created).page];
		for (const [name, args] of calls) {
			pages.push(assertToolSuccess(await callArtboardTool(client, name, args)).page);
		}
		assert.deepEqual(pages, Array(calls.length + 1).fill(PAGE_ONE));
	});
});

test('a 0.4 folder migrates on the first call, whose result names page-1', async () => {
	const workspaceRoot = await makeTempRoot();
	await mkdir(join(workspaceRoot, VIBEBOARD_DIR, 'artboards'), { recursive: true });
	await writeFile(join(workspaceRoot, VIBEBOARD_DIR, 'artboards', 'hero.html'), '<p>hero</p>');
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const body = assertToolSuccess(await callArtboardTool(client, LIST_ARTBOARDS_TOOL));
		assert.deepEqual(body.page, PAGE_ONE);
		assert.deepEqual(
			(body.frames as { artboardId: string }[]).map(({ artboardId }) => artboardId),
			['hero'],
		);
	});
});

test('set_active_artboard hero then omit-id read returns hero', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		await seedArtboard(client, 'hero-alt', '<p>hero-alt</p>');
		assertToolSuccess(
			await callArtboardTool(client, SET_ACTIVE_ARTBOARD_TOOL, { artboardId: 'hero' }),
		);
		const readResult = await callArtboardTool(client, READ_ARTBOARD_TOOL);
		assert.equal(assertToolSuccess(readResult).artboardId, 'hero');
	});
});

test('omit-id read_artboard after one set_artboard returns that id', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const result = await callArtboardTool(client, READ_ARTBOARD_TOOL);
		assert.equal(assertToolSuccess(result).artboardId, 'hero');
	});
});

test('export_artboard reuses a fresh export and writes a new one after a change', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const first = assertToolSuccess(await callArtboardTool(client, EXPORT_ARTBOARD_TOOL));
		assert.equal(first.reused, false);
		assert.deepEqual(Object.keys((first.frames as object[])[0] ?? {}), [
			'artboardId',
			'artboardHash',
			'path',
		]);
		const again = assertToolSuccess(await callArtboardTool(client, EXPORT_ARTBOARD_TOOL));
		assert.equal(again.reused, true);
		assert.equal(again.exportId, first.exportId);
		assert.equal(again.handoffPath, first.handoffPath);
		assert.deepEqual(Object.keys((again.frames as object[])[0] ?? {}), [
			'artboardId',
			'artboardHash',
		]);
		assert.deepEqual(await readdir(join(workspaceRoot, VIBEBOARD_DIR, 'handoff')), [
			first.exportId,
		]);
		assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				edits: [{ find: 'hero', replace: 'hero 2' }],
			}),
		);
		const changed = assertToolSuccess(await callArtboardTool(client, EXPORT_ARTBOARD_TOOL));
		assert.equal(changed.reused, false);
		assert.notEqual(changed.exportId, first.exportId);
	});
});

test('tools/list has no list_pages or handoff_status, and calling them is the unknown-tool error', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const names = (await client.listTools()).tools.map(({ name }) => name);
		for (const removed of ['list_pages', 'handoff_status']) {
			assert.equal(names.includes(removed), false, removed);
			const result = await client.callTool({ name: removed, arguments: {} }).then(
				(value) => ({ value }),
				(error: unknown) => ({ error }),
			);
			// The SDK answers an unknown tool itself: a protocol error, or an isError result naming it.
			if ('error' in result) {
				assert.match(String(result.error), new RegExp(removed));
			} else {
				assert.equal(result.value.isError, true, removed);
				assert.match(JSON.stringify(result.value.content), new RegExp(`${removed}.*not found`));
			}
		}
	});
});

test('no workspace env returns NO_WORKSPACE', async () => {
	// A filesystem root is refused as the working folder, so nothing is written anywhere.
	const cwd = vi.spyOn(process, 'cwd').mockReturnValue(parse(process.cwd()).root);
	try {
		await withoutWorkspaceEnv(async () => {
			const client = await connectContractPair();
			const result = await callArtboardTool(client, LIST_ARTBOARDS_TOOL);
			requireErrorCode(result, 'NO_WORKSPACE');
		});
	} finally {
		cwd.mockRestore();
	}
});

test('unknown rootPath returns INVALID_ROOT plus roots', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const result = await callArtboardTool(client, LIST_ARTBOARDS_TOOL, {
			rootPath: '/not-open',
		});
		const body = requireErrorCode(result, 'INVALID_ROOT');
		assert.deepEqual(body.roots, [workspaceRoot]);
	});
});

test('update_artboard stale generation returns conflict', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const result = await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
			artboardId: 'hero',
			html: '<p>stale</p>',
			baseGeneration: 2,
		});
		const body = requireErrorCode(result, 'conflict');
		assert.equal(body.artboardId, 'hero');
		assert.equal(body.expectedGeneration, 2);
		assert.equal(body.actualGeneration, 1);
	});
});

test('place_frame unknown id returns ARTBOARD_NOT_FOUND', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const result = await callArtboardTool(client, PLACE_FRAME_TOOL, { id: 'missing' });
		const body = requireErrorCode(result, 'ARTBOARD_NOT_FOUND');
		assert.equal(body.artboardId, 'missing');
	});
});

test('delete_artboard moves the files to deleted/ and names the folder; a missing id or unknown key is refused', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const body = assertToolSuccess(
			await callArtboardTool(client, DELETE_ARTBOARD_TOOL, { artboardId: 'hero' }),
		);
		assert.equal(body.artboardId, 'hero');
		assert.equal(body.activeArtboardId, '');
		assert.deepEqual(body.page, { id: FIRST_PAGE_ID, title: 'Page 1' });
		assert.match(String(body.deletedTo), /^\.vibeboard\/deleted\/frame-page-1-[0-9T]+Z-hero\/$/);
		assert.deepEqual((await readdir(join(workspaceRoot, String(body.deletedTo)))).sort(), [
			'frame.json',
			'hero.html',
			'hero.meta.json',
		]);
		await assert.rejects(
			access(join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero'))),
		);

		requireErrorCode(
			await callArtboardTool(client, DELETE_ARTBOARD_TOOL, { artboardId: 'hero' }),
			'ARTBOARD_NOT_FOUND',
		);
		requireErrorCode(
			await callArtboardTool(client, DELETE_ARTBOARD_TOOL, { artboardId: 'hero', baseHash: 'x' }),
			'INVALID_ARGS',
		);
	});
});

test('export_artboard with artboardId returns authored INVALID_ARGS', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const result = await callArtboardTool(client, EXPORT_ARTBOARD_TOOL, { artboardId: 'hero' });
		const body = requireErrorCode(result, 'INVALID_ARGS');
		assert.equal(body.message, 'export_artboard does not take artboardId. Fix args and retry.');
	});
});

test('place_frame names each wrong-typed field; a non-string id is INVALID_ARGS', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'a', '<p>a</p>');
		for (const [field, badArgs] of [
			['x', { x: '10' }],
			['x', { x: null }],
			['y', { y: null }],
			['width', { width: '300' }],
			['label', { label: 3 }],
			['group', { group: 3 }],
			['id', { id: 42 }],
		] as const) {
			const body = requireErrorCode(
				await callArtboardTool(client, PLACE_FRAME_TOOL, { id: 'a', ...badArgs }),
				'INVALID_ARGS',
			);
			assert.ok(String(body.message).startsWith(`${field} must be `), field);
		}
	});
});

test('update_artboard rejects a malformed base and writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const generationMessage = 'baseGeneration must be an integer >= 1. Fix args and retry.';
		for (const [base, message] of [
			[{ baseGeneration: 0 }, generationMessage],
			[{ baseGeneration: 1.5 }, generationMessage],
			[
				{ baseHash: 'sha256:zz' },
				'baseHash must be sha256: plus 64 hex characters. Fix args and retry.',
			],
		] as const) {
			const body = requireErrorCode(
				await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
					artboardId: 'hero',
					html: '<p>clobber</p>',
					...base,
				}),
				'INVALID_ARGS',
			);
			assert.equal(body.message, message);
		}
		const read = await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero' });
		assert.equal(assertToolSuccess(read).generation, 1);
	});
});

test('viewport is an unknown key on create and update, and leaves every result; meta keeps it', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const created = requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>hero</p>',
				viewport: '1280x800',
			}),
			'INVALID_ARGS',
		);
		assert.match(String(created.message), /^set_artboard does not take viewport\./);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR)));
		const seeded = assertToolSuccess(await seedArtboard(client, 'hero', '<p>hero</p>'));
		const meta = (): Promise<{ viewport: string }> =>
			readFile(metaPath(workspaceRoot, 'hero'), 'utf8').then(
				(text) => JSON.parse(text) as { viewport: string },
			);
		assert.equal((await meta()).viewport, '1280x800');
		const stored = JSON.parse(await readFile(metaPath(workspaceRoot, 'hero'), 'utf8')) as Record<
			string,
			unknown
		>;
		await writeFile(
			metaPath(workspaceRoot, 'hero'),
			JSON.stringify({ ...stored, viewport: '390x844' }),
		);
		const updateRefused = requireErrorCode(
			await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>hero</p>',
				baseGeneration: 1,
				viewport: '390x844',
			}),
			'INVALID_ARGS',
		);
		assert.match(String(updateRefused.message), /^update_artboard does not take viewport\./);
		const updated = assertToolSuccess(
			await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>hero 2</p>',
				baseGeneration: 1,
			}),
		);
		assert.equal((await meta()).viewport, '390x844');
		const whole = assertToolSuccess(await callArtboardTool(client, READ_ARTBOARD_TOOL));
		const slice = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { offset: 0, limit: 4 }),
		);
		await seedArtboard(client, 'big', 'x'.repeat(MAX_READ_UNITS + 1));
		const tooLarge = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'big' }),
		);
		assert.equal(tooLarge.tooLarge, true);
		for (const body of [seeded, updated, whole, slice, tooLarge]) {
			assert.equal('viewport' in body, false);
		}
	});
});

test('place_frame with artboardId and no id names the unknown key', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const body = requireErrorCode(
			await callArtboardTool(client, PLACE_FRAME_TOOL, { artboardId: 'hero' }),
			'INVALID_ARGS',
		);
		assert.equal(body.message, 'place_frame does not take artboardId. Fix args and retry.');
	});
});

test('wrong-typed html, baseGeneration, and rootPath are observed at the client', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const htmlResult = await callArtboardTool(client, SET_ARTBOARD_TOOL, {
			artboardId: 'hero',
			html: 42,
		});
		assert.equal(
			requireErrorCode(htmlResult, 'INVALID_ARGS').message,
			'html must be a string. Fix args and retry.',
		);
		assert.deepEqual(await readdir(workspaceRoot), []);

		const generationResult = await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
			artboardId: 'hero',
			html: '<p>hero</p>',
			baseGeneration: '1',
		});
		assert.equal(
			requireErrorCode(generationResult, 'INVALID_ARGS').message,
			'baseGeneration must be an integer >= 1. Fix args and retry.',
		);

		const rootPathResult = await callArtboardTool(client, LIST_ARTBOARDS_TOOL, {
			rootPath: { path: workspaceRoot },
		});
		assert.equal(
			requireErrorCode(rootPathResult, 'INVALID_ARGS').message,
			'rootPath must be a string. Fix args and retry.',
		);
	});
});

// update_artboard's read-compare-write runs under the cross-process lock, like the panel's.
test('update_artboard under a fresh foreign lock returns WORKSPACE_BUSY and writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>v1</p>');
		const htmlPath = join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero'));
		const metaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero'));
		const metaBefore = await readFile(metaPath, 'utf8');
		await writeFile(join(workspaceRoot, VIBEBOARD_DIR, LOCK_FILE), '1 live-holder', 'utf8');
		const result = await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
			artboardId: 'hero',
			html: '<p>v2</p>',
			baseGeneration: 1,
		});
		requireErrorCode(result, 'WORKSPACE_BUSY');
		assert.equal(await readFile(htmlPath, 'utf8'), '<p>v1</p>');
		assert.equal(await readFile(metaPath, 'utf8'), metaBefore);
	});
});

test('concurrent update_artboard: first Promise.all element wins, second conflicts', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>v1</p>');
		const [firstResult, secondResult] = await Promise.all([
			callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>first</p>',
				baseGeneration: 1,
			}),
			callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>second</p>',
				baseGeneration: 1,
			}),
		]);
		assertToolSuccess(firstResult);
		const conflictBody = requireErrorCode(secondResult, 'conflict');
		assert.equal(conflictBody.artboardId, 'hero');
		assert.equal(conflictBody.expectedGeneration, 1);
		assert.equal(conflictBody.actualGeneration, 2);
		const readResult = await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero' });
		assert.equal(assertToolSuccess(readResult).html, '<p>first</p>');
	});
});

test('set_artboard with an invalid id or no html on a fresh root creates nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId: 'has space!', html: '' }),
			'INVALID_ARTBOARD_ID',
		);
		requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId: 'hero' }),
			'INVALID_ARGS',
		);
		assert.deepEqual(await readdir(workspaceRoot), []);
	});
});

test('set_artboard on a fresh root creates the project, the tombstone and the page-1 artboard', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		assert.deepEqual(
			JSON.parse(await readFile(join(workspaceRoot, '.vibeboard/project.json'), 'utf8')),
			{ version: 1, openPageId: 'page-1', pages: [{ id: 'page-1', title: 'Page 1' }] },
		);
		assert.equal(
			await readFile(join(workspaceRoot, '.vibeboard/artboards'), 'utf8'),
			ARTBOARDS_TOMBSTONE_TEXT,
		);
		assert.equal(
			await readFile(join(workspaceRoot, '.vibeboard/pages/page-1/artboards/hero.html'), 'utf8'),
			'<p>hero</p>',
		);
	});
});

test('set_artboard after the open page folder was deleted is PAGE_NOT_FOUND and recreates nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const pageDir = join(workspaceRoot, '.vibeboard/pages/page-1');
		await rm(pageDir, { recursive: true });
		const body = requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId: 'side', html: '' }),
			'PAGE_NOT_FOUND',
		);
		assert.equal(
			body.message,
			'Page "page-1" has no folder. Restore .vibeboard/pages/page-1/, or delete .vibeboard/project.json to rebuild the page list from the page folders.',
		);
		await assert.rejects(access(pageDir));
	});
});

test('a project.json that is not JSON is CORRUPT_PROJECT and is left as it was', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const projectPath = join(workspaceRoot, '.vibeboard/project.json');
		await writeFile(projectPath, '{ not json');
		const body = requireErrorCode(
			await callArtboardTool(client, LIST_ARTBOARDS_TOOL),
			'CORRUPT_PROJECT',
		);
		assert.equal(
			body.message,
			'Project index is invalid. Fix .vibeboard/project.json (version 1), or delete it to rebuild the page list from the page folders. Page titles then reset to "Page <n>".',
		);
		assert.equal(await readFile(projectPath, 'utf8'), '{ not json');
	});
});

test('CORRUPT_META results still carry artboardId and name the page meta path', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		await writeFile(
			join(workspaceRoot, '.vibeboard/pages/page-1/artboards/hero.meta.json'),
			'{ not json',
		);
		const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
		let result: Awaited<ReturnType<typeof callArtboardTool>>;
		try {
			result = await callArtboardTool(client, EXPORT_ARTBOARD_TOOL);
		} finally {
			stderr.mockRestore();
		}
		const body = requireErrorCode(result, 'CORRUPT_META');
		assert.equal(body.artboardId, 'hero');
		assert.equal(
			body.message,
			'Artboard "hero" meta is invalid. Restore .vibeboard/pages/page-1/artboards/hero.meta.json or set_artboard a new id.',
		);
	});
});

// Every file under a folder, path to bytes (missing folder: empty).
const readFiles = async (dir: string): Promise<Record<string, string>> => {
	const files: Record<string, string> = {};
	const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		if (entry.isFile()) {
			const path = join(entry.parentPath, entry.name);
			files[path] = await readFile(path, 'utf8');
		}
	}
	return files;
};

// page-1 open and non-blank, page-2 and page-3 indexed with folders; no .ensure-panel left.
const seedThreePages = async (client: Client, workspaceRoot: string): Promise<void> => {
	await seedArtboard(client, 'hero', '<p>hero</p>');
	await rm(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel'));
	for (const pageId of ['page-2', 'page-3']) {
		await mkdir(join(workspaceRoot, VIBEBOARD_DIR, 'pages', pageId));
	}
	await writeFile(
		join(workspaceRoot, VIBEBOARD_DIR, 'project.json'),
		JSON.stringify({
			version: 1,
			openPageId: 'page-1',
			pages: ['page-1', 'page-2', 'page-3'].map((id) => ({ id, title: `Page ${id.slice(5)}` })),
		}),
	);
};

test('every artboard tool with pageId acts on that page and leaves the open page and the panel alone', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		const projectPath = join(workspaceRoot, VIBEBOARD_DIR, 'project.json');
		const page1Dir = join(workspaceRoot, VIBEBOARD_DIR, 'pages', 'page-1');
		const before = {
			project: await readFile(projectPath, 'utf8'),
			page1: await readFiles(page1Dir),
		};
		const pageId = 'page-2';
		const created = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: '<p>1</p>',
				pageId,
			}),
		);
		assert.equal(created.panelEnsured, false);
		const calls: [string, Record<string, unknown>][] = [
			[UPDATE_ARTBOARD_TOOL, { artboardId: 'side', html: '<p>2</p>', baseGeneration: 1, pageId }],
			[READ_ARTBOARD_TOOL, { pageId }],
			[LIST_ARTBOARDS_TOOL, { pageId }],
			[PLACE_FRAME_TOOL, { id: 'side', x: 0, y: 0, pageId }],
			[SET_ACTIVE_ARTBOARD_TOOL, { artboardId: 'side', pageId }],
			[EXPORT_ARTBOARD_TOOL, { pageId }],
			[DELETE_ARTBOARD_TOOL, { artboardId: 'side', pageId }],
		];
		const bodies = [created];
		for (const [name, args] of calls) {
			bodies.push(assertToolSuccess(await callArtboardTool(client, name, args)));
		}
		assert.deepEqual(
			bodies.map(({ page }) => page),
			Array(bodies.length).fill({ id: 'page-2', title: 'Page 2' }),
		);
		const [, , read, list, , , exported] = bodies;
		assert.ok(read && list && exported);
		assert.equal(read.html, '<p>2</p>');
		// One frame list with exactly the contract keys; the pages and the open page beside it.
		assert.deepEqual(Object.keys(list), [
			'activeArtboardId',
			'activeSetBy',
			'frames',
			'artboardsDir',
			'openPageId',
			'pages',
			'page',
		]);
		assert.deepEqual(
			(list.frames as Record<string, unknown>[]).map((frame) => Object.keys(frame)),
			[['artboardId', 'label', 'x', 'y', 'width', 'title', 'size', 'hash', 'generation']],
		);
		assert.equal(list.openPageId, 'page-1');
		assert.deepEqual(
			list.pages,
			['page-1', 'page-2', 'page-3'].map((id) => ({ id, title: `Page ${id.slice(5)}` })),
		);
		assert.equal(exported.reused, false);
		const implement = await readFile(
			join(workspaceRoot, String(exported.handoffPath), 'IMPLEMENT.md'),
			'utf8',
		);
		assert.match(implement, /Page 2/);
		assert.equal(
			JSON.parse(
				await readFile(
					join(workspaceRoot, VIBEBOARD_DIR, 'pages', pageId, 'manifest.json'),
					'utf8',
				),
			).lastExport?.exportId,
			exported.exportId,
		);
		assert.deepEqual(
			{ project: await readFile(projectPath, 'utf8'), page1: await readFiles(page1Dir) },
			before,
		);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel')));
		// The open page named by pageId behaves as omitting it: the marker is written.
		const onOpen = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'third',
				html: '',
				pageId: 'page-1',
			}),
		);
		assert.equal(onOpen.panelEnsured, true);
		await access(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel'));
	});
});

test('pageId refusals: unlisted and folderless pages are PAGE_NOT_FOUND, a malformed one INVALID_ARGS', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		await rm(join(workspaceRoot, VIBEBOARD_DIR, 'pages', 'page-3'), { recursive: true });
		const unlisted = requireErrorCode(
			await callArtboardTool(client, LIST_ARTBOARDS_TOOL, { pageId: 'page-9' }),
			'PAGE_NOT_FOUND',
		);
		assert.equal(
			unlisted.message,
			'Page "page-9" does not exist. Call list_artboards() without pageId for the page ids.',
		);
		const folderless = requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'x',
				html: '',
				pageId: 'page-3',
			}),
			'PAGE_NOT_FOUND',
		);
		assert.match(String(folderless.message), /has no folder/);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR, 'pages', 'page-3')));
		const malformed = requireErrorCode(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { pageId: 'Page 2' }),
			'INVALID_ARGS',
		);
		assert.equal(
			malformed.message,
			'pageId must be a page id such as page-2. Call list_artboards() without pageId for the page ids.',
		);
	});
});

test('list_artboards in a fresh folder: no frames, no pages, openPageId null, nothing created', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const body = assertToolSuccess(await callArtboardTool(client, LIST_ARTBOARDS_TOOL));
		assert.deepEqual(body.frames, []);
		assert.equal(body.openPageId, null);
		assert.deepEqual(body.pages, []);
		// No page exists yet: runOnPage reports page null (the skill's Background says so).
		assert.equal(body.page, null);
		assert.equal('artboards' in body, false);
		assert.deepEqual(await readdir(workspaceRoot), []);
	});
});

test('on a fresh root pageId page-1 acts like omitting it; any other pageId writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		for (const name of [LIST_ARTBOARDS_TOOL, EXPORT_ARTBOARD_TOOL, READ_ARTBOARD_TOOL]) {
			assert.deepEqual(
				await callArtboardTool(client, name, { pageId: 'page-1' }),
				await callArtboardTool(client, name),
				name,
			);
		}
		requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '',
				pageId: 'page-2',
			}),
			'PAGE_NOT_FOUND',
		);
		assert.deepEqual(await readdir(workspaceRoot), []);
		const created = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '',
				pageId: 'page-1',
			}),
		);
		assert.deepEqual(created.page, PAGE_ONE);
		assert.equal(created.panelEnsured, true);
	});
});

// 3 * MAX_READ_UNITS + 17 units, lines of varied length, an emoji across the first window end.
const bigHtml = (): string => {
	const size = 3 * MAX_READ_UNITS + 17;
	const head = 'x'.repeat(MAX_READ_UNITS - 1);
	let body = `${head}\u{1F600}`;
	for (let line = 0; body.length < size; line += 1) {
		body += `${'y'.repeat(line % 97)}\n`;
	}
	return body.slice(0, size);
};

const readSlices = async (
	client: Client,
	args: Record<string, unknown>,
	from = 0,
	limit = MAX_READ_UNITS,
): Promise<Record<string, unknown>[]> => {
	const slices: Record<string, unknown>[] = [];
	let offset: unknown = from;
	while (offset !== null) {
		const body = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, {
				...args,
				offset,
				limit,
			}),
		);
		slices.push(body);
		offset = body.nextOffset;
	}
	return slices;
};

const metaPath = (workspaceRoot: string, artboardId: string): string =>
	join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, artboardId));

const upperCaseStoredHash = async (workspaceRoot: string, artboardId: string): Promise<void> => {
	const meta = JSON.parse(await readFile(metaPath(workspaceRoot, artboardId), 'utf8')) as {
		hash: string;
	};
	meta.hash = `sha256:${meta.hash.slice('sha256:'.length).toUpperCase()}`;
	await writeFile(metaPath(workspaceRoot, artboardId), JSON.stringify(meta));
};

test('read_artboard pages a big artboard; a whole read fails closed; hash shows a change', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const html = bigHtml();
		await seedArtboard(client, 'big', html);
		const fileText = await readFile(
			join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'big')),
			'utf8',
		);
		const slices = await readSlices(client, { artboardId: 'big' });
		assert.equal(slices.map((slice) => slice.html).join(''), fileText);
		assert.equal(slices[0]?.nextOffset, MAX_READ_UNITS - 1);
		assert.ok(slices.every((slice) => slice.size === html.length && slice.hash === hashHtml(html)));

		const whole = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'big' }),
		);
		assert.equal('html' in whole, false);
		assert.equal(whole.tooLarge, true);
		assert.equal(whole.size, html.length);
		assert.match(String(whole.next), /"big"/);

		const first = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, {
				artboardId: 'big',
				offset: 0,
				limit: MAX_READ_UNITS,
			}),
		);
		assertToolSuccess(
			await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'big',
				html: `${html}!`,
				baseHash: first.hash,
			}),
		);
		const second = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, {
				artboardId: 'big',
				offset: first.nextOffset,
				limit: MAX_READ_UNITS,
			}),
		);
		assert.notEqual(second.hash, first.hash);
	});
});

test('a read_artboard slice of a page that is not open reads that page and writes no marker', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: '<p>side</p>',
				pageId: 'page-2',
			}),
		);
		const body = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, {
				artboardId: 'side',
				offset: 3,
				limit: 4,
				pageId: 'page-2',
			}),
		);
		assert.deepEqual(
			{ html: body.html, offset: body.offset, nextOffset: body.nextOffset, page: body.page },
			{ html: 'side', offset: 3, nextOffset: 7, page: { id: 'page-2', title: 'Page 2' } },
		);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel')));
	});
});

test('read_artboard offset and limit refusals name the field; an unknown id is not-found first', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>hero</p>');
		const max = MAX_READ_UNITS.toLocaleString('en-US');
		const refusals: [Record<string, unknown>, string][] = [
			[{ limit: 0 }, `limit must be an integer from 1 to ${max}. Fix args and retry.`],
			[
				{ limit: MAX_READ_UNITS + 1 },
				`limit must be an integer from 1 to ${max}. Fix args and retry.`,
			],
			[{ offset: -1, limit: 10 }, 'offset must be an integer >= 0. Fix args and retry.'],
			[{ offset: 1.5, limit: 10 }, 'offset must be an integer >= 0. Fix args and retry.'],
			[
				{ offset: 0 },
				`read_artboard takes offset only with limit. Add limit (at most ${max}) and retry.`,
			],
			[
				{ offset: 5 },
				`read_artboard takes offset only with limit. Add limit (at most ${max}) and retry.`,
			],
		];
		for (const [args, message] of refusals) {
			const body = requireErrorCode(
				await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero', ...args }),
				'INVALID_ARGS',
			);
			assert.equal(body.message, message, JSON.stringify(args));
		}
		requireErrorCode(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'nope', offset: 0 }),
			'ARTBOARD_NOT_FOUND',
		);
	});
});

const AGENTS_SECTION = [
	'<section class="agents">',
	'  <h2>Agents</h2>',
	'  <ul>',
	'    <li>One <b>bold</b></li>',
	'    <li>Two</li>',
	'  </ul>',
	'</section>',
].join('\n');

const sectionPage = (filler: string): string =>
	`<!doctype html>\n<html>\n<head><title>t</title></head>\n<body>\n<p>${filler}</p>\n${AGENTS_SECTION}\n<p>a</p>\n<p>b</p>\n</body>\n</html>\n`;

test('read_artboard by selector on the active artboard: the section, its range, and slices that cover it', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const filler = Array.from({ length: 4000 }, (_, index) => `line ${index}`).join('\n');
		await seedArtboard(client, 'hero', sectionPage(filler));
		const fileText = await readFile(
			join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
			'utf8',
		);
		const body = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { selector: 'section.agents' }),
		);
		const start = fileText.indexOf('<section');
		assert.deepEqual(
			{
				html: body.html,
				start: body.start,
				end: body.end,
				occurrences: body.occurrences,
				selector: body.selector,
				path: body.path,
				page: body.page,
				size: body.size,
			},
			{
				html: AGENTS_SECTION,
				start,
				end: start + AGENTS_SECTION.length,
				occurrences: 1,
				selector: 'section.agents',
				path: join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
				page: PAGE_ONE,
				size: fileText.length,
			},
		);
		assert.ok(start > MAX_READ_UNITS, 'the section starts past the first slice');
		// A limit below the section's length, so the element is joined across slices.
		const limit = Math.ceil(AGENTS_SECTION.length / 3);
		const slices = await readSlices(client, { artboardId: 'hero' }, start, limit);
		assert.ok(
			slices.filter((slice) => Number(slice.offset) < Number(body.end)).length >= 2,
			'the section spans at least two slices',
		);
		const joined = slices.map((slice) => String(slice.html)).join('');
		assert.equal(joined.slice(0, Number(body.end) - start), body.html);
	});
});

test('read_artboard by selector with pageId reads a page that is not open', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: sectionPage('side'),
				pageId: 'page-2',
			}),
		);
		const body = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, {
				artboardId: 'side',
				selector: '.agents > h2',
				pageId: 'page-2',
			}),
		);
		assert.deepEqual(
			{ html: body.html, page: body.page },
			{ html: '<h2>Agents</h2>', page: { id: 'page-2', title: 'Page 2' } },
		);
	});
});

test('read_artboard selector refusals: with offset or limit, empty or over the cap, no match, two matches', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', sectionPage('x'));
		const together =
			'read_artboard takes selector without offset and limit. Drop offset and limit, or drop selector, and retry.';
		const schema = 'selector must be 1 to 1,000 UTF-16 units. Fix args and retry.';
		const refusals: [Record<string, unknown>, string][] = [
			[{ selector: 'section', offset: 0 }, together],
			[{ selector: 'section', limit: 10 }, together],
			[{ selector: 'p'.repeat(1001) }, schema],
			[{ selector: '' }, schema],
		];
		for (const [args, message] of refusals) {
			const body = requireErrorCode(
				await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero', ...args }),
				'INVALID_ARGS',
			);
			assert.equal(body.message, message, JSON.stringify(args).slice(0, 80));
		}
		const missing = requireErrorCode(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero', selector: 'nav' }),
			'SELECTOR_NOT_FOUND',
		);
		assert.deepEqual(Object.keys(missing).sort(), ['artboardId', 'code', 'message']);
		assert.equal(missing.artboardId, 'hero');
		const ambiguous = requireErrorCode(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero', selector: 'li' }),
			'SELECTOR_AMBIGUOUS',
		);
		assert.deepEqual(ambiguous, {
			code: 'SELECTOR_AMBIGUOUS',
			message:
				'Selector "li" matches 2 elements in artboard "hero". Make it match one (add an #id, a class or :nth-of-type(n)) and retry.',
			artboardId: 'hero',
		});
	});
});

test('list_artboards size and hash equal read_artboard, upper-case stored hashes, id-mismatched and corrupt meta included', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>h\u{1F600}</p>');
		await seedArtboard(client, 'side', '<p>side</p>');
		await seedArtboard(client, 'broken', '<p>broken</p>');
		await seedArtboard(client, 'corrupt', '<p>corrupt</p>');
		await upperCaseStoredHash(workspaceRoot, 'hero');
		// A corrupt-JSON meta reads as defaults: listed and read alike, generation 1.
		await writeFile(metaPath(workspaceRoot, 'corrupt'), '{ not json');
		// A foreign-id meta lists the artboard without a generation.
		await writeFile(
			metaPath(workspaceRoot, 'broken'),
			await readFile(metaPath(workspaceRoot, 'side'), 'utf8'),
		);

		const list = assertToolSuccess(await callArtboardTool(client, LIST_ARTBOARDS_TOOL));
		const listed = list.frames as {
			artboardId: string;
			size: number;
			hash: string;
			generation?: number;
		}[];
		assert.deepEqual(listed.map(({ artboardId }) => artboardId).sort(), [
			'broken',
			'corrupt',
			'hero',
			'side',
		]);
		for (const artboardId of ['hero', 'side', 'corrupt']) {
			const read = assertToolSuccess(
				await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId }),
			);
			const entry = listed.find((artboard) => artboard.artboardId === artboardId);
			assert.deepEqual(
				{ size: entry?.size, hash: entry?.hash, generation: entry?.generation },
				{ size: read.size, hash: read.hash, generation: read.generation },
			);
			assert.equal(read.hash, String(read.hash).toLowerCase());
		}
		assert.equal(listed.find((artboard) => artboard.artboardId === 'corrupt')?.generation, 1);
		const broken = listed.find((artboard) => artboard.artboardId === 'broken');
		assert.deepEqual(
			{ size: broken?.size, hash: broken?.hash, generation: broken?.generation },
			{ size: '<p>broken</p>'.length, hash: hashHtml('<p>broken</p>'), generation: undefined },
		);
	});
});

const pageOneHtmlPath = (workspaceRoot: string, artboardId: string): string =>
	join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, artboardId));

test('edit_artboard splices one value into a big artboard and returns generation and hash only', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const filler = `<p>${'x'.repeat(150_000)}</p>`;
		const html = `<style>.cta{color:#c00}</style>${filler}`;
		assert.ok(html.length > 150_000);
		const created = assertToolSuccess(await seedArtboard(client, 'big', html));
		const body = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'big',
				baseHash: created.hash,
				edits: [{ find: 'color:#c00', replace: 'color:#0a0' }],
			}),
		);
		const onDisk = await readFile(pageOneHtmlPath(workspaceRoot, 'big'), 'utf8');
		assert.equal(onDisk, `<style>.cta{color:#0a0}</style>${filler}`);
		assert.deepEqual(body, {
			artboardId: 'big',
			generation: Number(created.generation) + 1,
			hash: hashHtml(onDisk),
			changed: true,
			path: pageOneHtmlPath(workspaceRoot, 'big'),
			page: PAGE_ONE,
		});
	});
});

test('edit_artboard: a stale base is conflict, an ambiguous find writes nothing, $& lands literally', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const html = '<p>a</p><p>a</p><i>b</i>';
		const created = assertToolSuccess(await seedArtboard(client, 'hero', html));
		const htmlPath = pageOneHtmlPath(workspaceRoot, 'hero');
		const conflict = requireErrorCode(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: hashHtml('<p>older</p>'),
				edits: [{ find: '<i>b</i>', replace: '' }],
			}),
			'conflict',
		);
		assert.equal(
			conflict.message,
			'Artboard "hero" changed since your base or while this edit ran. Read it again (read_artboard; for edit_artboard also the file at path), then redo your change against the new version.',
		);
		const ambiguous = requireErrorCode(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: created.hash,
				edits: [{ find: '<p>a</p>', replace: '' }],
			}),
			'FIND_AMBIGUOUS',
		);
		assert.equal(ambiguous.artboardId, 'hero');
		assert.match(String(ambiguous.message), /edits\[0\]\.find .* offsets 0 and 8 /);
		assert.equal(await readFile(htmlPath, 'utf8'), html);
		assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: created.hash,
				edits: [{ find: 'b', replace: '$&' }],
			}),
		);
		assert.equal(await readFile(htmlPath, 'utf8'), '<p>a</p><p>a</p><i>$&</i>');
	});
});

test('edit_artboard accepts a find and a replace of exactly MAX_READ_UNITS', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const atCap = 'x'.repeat(MAX_READ_UNITS);
		const created = assertToolSuccess(await seedArtboard(client, 'cap', `<p>${atCap}</p>`));
		const body = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'cap',
				baseHash: created.hash,
				edits: [{ find: atCap, replace: 'y'.repeat(MAX_READ_UNITS) }],
			}),
		);
		assert.equal(body.changed, true);
		assert.equal(
			await readFile(pageOneHtmlPath(workspaceRoot, 'cap'), 'utf8'),
			`<p>${'y'.repeat(MAX_READ_UNITS)}</p>`,
		);
	});
});

test('edit_artboard refuses malformed args with the authored message and writes nothing', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const created = assertToolSuccess(await seedArtboard(client, 'hero', '<p>a</p>'));
		const base = { artboardId: 'hero', baseHash: created.hash };
		const edit = { find: 'a', replace: 'b' };
		const editsMessage = `edits must be an array of 1 to ${MAX_PATCH_EDITS} { find, replace } objects. Fix args and retry.`;
		const entryMessage =
			'Each edits entry must be an object { find, replace }. Fix args and retry.';
		const findMessage =
			'edits[].find must be 1 to 22,528 UTF-16 units of exact text with no lone surrogate. Fix args and retry.';
		const replaceMessage =
			'edits[].replace must be at most 22,528 UTF-16 units with no lone surrogate. Fix args and retry.';
		const overCap = 'x'.repeat(MAX_READ_UNITS + 1);
		const cases: [Record<string, unknown>, string][] = [
			[base, editsMessage],
			[{ ...base, edits: [] }, editsMessage],
			[{ ...base, edits: Array(MAX_PATCH_EDITS + 1).fill(edit) }, editsMessage],
			[{ ...base, edits: ['x'] }, entryMessage],
			[{ ...base, edits: [null] }, entryMessage],
			[{ ...base, edits: [{ find: '', replace: 'b' }] }, findMessage],
			[{ ...base, edits: [{ find: overCap, replace: 'b' }] }, findMessage],
			[{ ...base, edits: [{ find: 'a', replace: overCap }] }, replaceMessage],
			[{ ...base, edits: [{ find: 'a\uD800', replace: 'b' }] }, findMessage],
			[{ ...base, edits: [{ find: 'a', replace: '\uDC00' }] }, replaceMessage],
			[
				{ artboardId: 'hero', baseHash: 'sha256:xyz', edits: [edit] },
				'baseHash must be sha256: plus 64 hex characters. Fix args and retry.',
			],
			[
				{ ...base, edits: [{ ...edit, replaceAll: true }] },
				'edit_artboard does not take replaceAll. Fix args and retry.',
			],
		];
		for (const [args, message] of cases) {
			const body = requireErrorCode(
				await callArtboardTool(client, EDIT_ARTBOARD_TOOL, args),
				'INVALID_ARGS',
			);
			assert.equal(body.message, message, JSON.stringify(args).slice(0, 120));
		}
		assert.equal(await readFile(pageOneHtmlPath(workspaceRoot, 'hero'), 'utf8'), '<p>a</p>');
	});
});

const storedComment = (
	id: string,
	overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
	id,
	frameId: 'hero',
	artboard: 'Hero',
	version: 1,
	selector: 'p',
	tagName: 'p',
	text: 'hero',
	rect: { x: 0, y: 0, width: 10, height: 10 },
	pin: { x: 0.5, y: 0.5 },
	styles: {},
	body: 'Change the copy',
	isPage: false,
	status: 'open',
	createdAt: '2026-12-10T10:00:00.000Z',
	replies: [],
	...overrides,
});

const writePageComments = async (
	workspaceRoot: string,
	pageId: string,
	comments: Record<string, unknown>[],
): Promise<string> => {
	const filePath = join(workspaceRoot, ...commentsPathSegments(pageId));
	await writeFile(filePath, JSON.stringify({ version: COMMENTS_SCHEMA_VERSION, comments }), 'utf8');
	return filePath;
};

const readStoredComment = async (
	filePath: string,
	id: string,
): Promise<Record<string, unknown> & { replies: Record<string, unknown>[] }> => {
	const file = JSON.parse(await readFile(filePath, 'utf8')) as {
		comments: (Record<string, unknown> & { replies: Record<string, unknown>[] })[];
	};
	const comment = file.comments.find((entry) => entry.id === id);
	assert.ok(comment !== undefined, id);
	return comment;
};

test('edit_artboard with resolve checks the comment before writing, then resolves it after', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		const fullReplies = Array.from({ length: MAX_COMMENT_REPLIES }, (_, index) => ({
			id: `r${index}`,
			author: 'user',
			body: 'note',
			createdAt: '2026-12-10T10:00:00.000Z',
		}));
		const commentsPath = await writePageComments(workspaceRoot, FIRST_PAGE_ID, [
			storedComment('open'),
			storedComment('done', { status: 'resolved' }),
			storedComment('full', { replies: fullReplies }),
			storedComment('elsewhere', { frameId: 'other' }),
		]);
		await writePageComments(workspaceRoot, 'page-2', [storedComment('away')]);
		const htmlPath = pageOneHtmlPath(workspaceRoot, 'hero');
		const metaPath = join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero'));
		const snapshot = async (): Promise<string[]> => [
			await readFile(htmlPath, 'utf8'),
			await readFile(metaPath, 'utf8'),
			await readFile(commentsPath, 'utf8'),
		];
		const before = await snapshot();
		const edit = (resolve: unknown): Promise<CallToolResult> =>
			callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				edits: [{ find: 'hero', replace: 'fixed' }],
				resolve,
			});
		const refusals: [unknown, string, RegExp | string][] = [
			[{ commentId: 'open', note: '   ' }, 'INVALID_ARGS', NOTE_MESSAGE],
			[{ commentId: 'nope', note: 'done' }, 'COMMENT_NOT_FOUND', /./],
			[{ commentId: 'away', note: 'done' }, 'INVALID_ARGS', /on page "page-2".*pageId "page-2"/],
			[{ commentId: 'done', note: 'done' }, 'COMMENT_RESOLVED', /./],
			[{ commentId: 'full', note: 'done' }, 'INVALID_ARGS', /thread is full/],
			[{ commentId: 'elsewhere', note: 'done' }, 'INVALID_ARGS', /another frame, not "hero"/],
			[{ id: 'open', note: 'done' }, 'INVALID_ARGS', /does not take id/],
		];
		// A failing edit throws before the resolve: the comment stays open, nothing written.
		requireErrorCode(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				edits: [{ find: 'absent', replace: 'x' }],
				resolve: { commentId: 'open', note: 'done' },
			}),
			'FIND_NOT_FOUND',
		);
		assert.deepEqual(await snapshot(), before, 'failing edit');
		for (const [resolve, code, message] of refusals) {
			const body = requireErrorCode(await edit(resolve), code);
			if (typeof message === 'string') {
				assert.equal(body.message, message);
			} else {
				assert.match(String(body.message), message, JSON.stringify(resolve));
			}
			assert.deepEqual(await snapshot(), before, JSON.stringify(resolve));
		}

		const unchanged = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				edits: [{ find: 'hero', replace: 'hero' }],
				resolve: { commentId: 'open', note: 'done' },
			}),
		);
		assert.equal(unchanged.changed, false);
		assert.equal((unchanged.resolveError as Record<string, unknown>).code, 'NOTHING_CHANGED');
		assert.equal('resolved' in unchanged, false);
		assert.equal((await readStoredComment(commentsPath, 'open')).status, 'open');

		const body = assertToolSuccess(await edit({ commentId: 'open', note: '  Fixed the copy  ' }));
		assert.equal(body.resolved, true);
		assert.equal('resolveError' in body, false);
		assert.equal(await readFile(htmlPath, 'utf8'), '<p>fixed</p>');
		const resolved = await readStoredComment(commentsPath, 'open');
		assert.equal(resolved.status, 'resolved');
		assert.equal(resolved.replies.at(-1)?.author, 'agent');
		assert.equal(resolved.replies.at(-1)?.body, 'Fixed the copy');
	});
});

test('edit_artboard with resolve and pageId resolves the comment on that page', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: '<p>side</p>',
				pageId: 'page-2',
			}),
		);
		const commentsPath = await writePageComments(workspaceRoot, 'page-2', [
			storedComment('away', { frameId: 'side' }),
		]);
		const body = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'side',
				edits: [{ find: 'side', replace: 'edited' }],
				resolve: { commentId: 'away', note: 'done' },
				pageId: 'page-2',
			}),
		);
		assert.equal(body.resolved, true);
		assert.deepEqual(body.page, { id: 'page-2', title: 'Page 2' });
		assert.equal((await readStoredComment(commentsPath, 'away')).status, 'resolved');
	});
});

test('edit_artboard with pageId edits that page and leaves the open page and the panel alone', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		const created = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: '<p>side</p>',
				pageId: 'page-2',
			}),
		);
		const projectPath = join(workspaceRoot, VIBEBOARD_DIR, 'project.json');
		const projectBefore = await readFile(projectPath, 'utf8');
		const body = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'side',
				baseHash: created.hash,
				edits: [{ find: 'side', replace: 'edited' }],
				pageId: 'page-2',
			}),
		);
		assert.deepEqual(body.page, { id: 'page-2', title: 'Page 2' });
		assert.equal(
			await readFile(join(workspaceRoot, ...artboardHtmlPathSegments('page-2', 'side')), 'utf8'),
			'<p>edited</p>',
		);
		assert.equal(await readFile(projectPath, 'utf8'), projectBefore);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel')));
	});
});

const SOURCE_HTML = '<!doctype html>\r\n<p class="a">Žluť 🐴</p>\r\n';

test('set_artboard from: a same-page copy is byte-equal, placed after its source, active; edits apply', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', SOURCE_HTML);
		const htmlPath = (id: string): string =>
			join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, id));
		const copy = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'hero-mobile',
				from: 'hero',
				after: 'hero',
				width: 390,
			}),
		);
		assert.equal(await readFile(htmlPath('hero-mobile'), 'utf8'), SOURCE_HTML);
		assert.equal(copy.hash, hashHtml(SOURCE_HTML));
		assert.equal(copy.generation, 1);
		assert.equal(copy.active, true);
		const frame = copy.frame as { width: number; y: number; x: number };
		assert.equal(frame.width, 390);
		assert.equal(await readFile(htmlPath('hero'), 'utf8'), SOURCE_HTML);
		const list = assertToolSuccess(await callArtboardTool(client, LIST_ARTBOARDS_TOOL));
		const frames = list.frames as { artboardId: string; x: number; y: number }[];
		const source = frames.find(({ artboardId }) => artboardId === 'hero');
		assert.ok(source);
		assert.equal(frame.y, source.y);
		assert.ok(frame.x > source.x);
		assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'hero-dark',
				from: 'hero',
				edits: [{ find: 'class="a"', replace: 'class="dark"' }],
			}),
		);
		assert.equal(
			await readFile(htmlPath('hero-dark'), 'utf8'),
			SOURCE_HTML.replace('class="a"', 'class="dark"'),
		);
	});
});

test('set_artboard from another page lands on the target page and writes no panel marker', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side',
				html: SOURCE_HTML,
				pageId: 'page-2',
			}),
		);
		const page1Dir = join(workspaceRoot, VIBEBOARD_DIR, 'pages', 'page-1');
		const page1Before = await readFiles(page1Dir);
		const copy = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'side-copy',
				from: 'side',
				fromPageId: 'page-2',
				pageId: 'page-3',
			}),
		);
		assert.deepEqual(copy.page, { id: 'page-3', title: 'Page 3' });
		assert.equal(copy.panelEnsured, false);
		assert.equal(
			await readFile(
				join(workspaceRoot, ...artboardHtmlPathSegments('page-3', 'side-copy')),
				'utf8',
			),
			SOURCE_HTML,
		);
		assert.deepEqual(await readFiles(page1Dir), page1Before);
		await assert.rejects(access(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel')));
	});
});

test('set_artboard from: every refusal returns its code and leaves the folder as it was', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		await seedArtboard(client, 'side', '<p>side</p>');
		await rm(join(workspaceRoot, VIBEBOARD_DIR, '.ensure-panel'), { force: true });
		const vibeboardDir = join(workspaceRoot, VIBEBOARD_DIR);
		const before = await readFiles(vibeboardDir);
		const refusals: [Record<string, unknown>, string, RegExp?][] = [
			[
				{ from: 'hero', edits: [{ find: '<b>', replace: '' }] },
				'FIND_NOT_FOUND',
				/^edits\[0\]\.find/,
			],
			[{ from: 'gone' }, 'ARTBOARD_NOT_FOUND'],
			[{ from: 'HERO' }, 'ARTBOARD_NOT_FOUND'],
			[{ from: 'hero', fromPageId: 'page-9' }, 'PAGE_NOT_FOUND'],
			[{ from: 'hero', fromPageId: 'nope' }, 'INVALID_ARGS', /^fromPageId must be a page id/],
			[{ from: 'hero', html: '' }, 'INVALID_ARGS', /needs html or from, not both/],
			[{}, 'INVALID_ARGS', /needs html or from, not both/],
			[{ html: '', edits: [{ find: 'a', replace: 'b' }] }, 'INVALID_ARGS', /edits needs from/],
			[{ html: '', fromPageId: 'page-2' }, 'INVALID_ARGS', /fromPageId needs from/],
			[{ from: 'has space!' }, 'INVALID_ARGS', /^from must be an artboard id/],
			[{ artboardId: 'side', from: 'hero' }, 'ARTBOARD_EXISTS'],
			[{ from: 'hero', after: 'nope' }, 'INVALID_ARGS', /^after names no artboard/],
		];
		for (const [args, code, message] of refusals) {
			const body = requireErrorCode(
				await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId: 'copy', ...args }),
				code,
			);
			if (message !== undefined) {
				assert.match(String(body.message), message);
			}
		}
		requireErrorCode(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, { artboardId: 'hero', from: 'hero' }),
			'ARTBOARD_EXISTS',
		);
		assert.deepEqual(await readFiles(vibeboardDir), before);
	});
});

test('set_artboard from in a fresh folder creates no .vibeboard', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		const cases: [Record<string, unknown>, string][] = [
			[{}, 'ARTBOARD_NOT_FOUND'],
			[{ pageId: 'page-1' }, 'ARTBOARD_NOT_FOUND'],
			[{ pageId: 'page-2' }, 'PAGE_NOT_FOUND'],
		];
		for (const [args, code] of cases) {
			requireErrorCode(
				await callArtboardTool(client, SET_ARTBOARD_TOOL, {
					artboardId: 'copy',
					from: 'hero',
					...args,
				}),
				code,
			);
		}
		assert.deepEqual(await readdir(workspaceRoot), []);
	});
});

test('D1: every listed result carries the absolute path of the file it wrote or read', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedThreePages(client, workspaceRoot);
		const pathOf = (pageId: string, id: string): string =>
			join(workspaceRoot, VIBEBOARD_DIR, 'pages', pageId, 'artboards', `${id}.html`);
		const assertPath = async (
			body: Record<string, unknown>,
			expected: string,
			html?: string,
		): Promise<void> => {
			assert.equal(typeof body.path, 'string');
			assert.ok(isAbsolute(body.path as string));
			assert.equal(body.path, expected);
			if (html !== undefined) {
				assert.equal(await readFile(expected, 'utf8'), html);
			}
		};
		const heroPath = pathOf('page-1', 'hero');
		// read_artboard without artboardId: the active artboard's path.
		const whole = assertToolSuccess(await callArtboardTool(client, READ_ARTBOARD_TOOL));
		assert.equal(whole.artboardId, 'hero');
		await assertPath(whole, heroPath, whole.html as string);
		const updated = assertToolSuccess(
			await callArtboardTool(client, UPDATE_ARTBOARD_TOOL, {
				artboardId: 'hero',
				html: '<p>two</p>',
				baseHash: whole.hash,
			}),
		);
		await assertPath(updated, heroPath, '<p>two</p>');
		const edited = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: updated.hash,
				edits: [{ find: 'two', replace: 'three' }],
			}),
		);
		await assertPath(edited, heroPath, '<p>three</p>');
		const same = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: edited.hash,
				edits: [{ find: 'three', replace: 'three' }],
			}),
		);
		assert.equal(same.changed, false);
		await assertPath(same, heroPath, '<p>three</p>');
		const slice = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'hero', limit: 3 }),
		);
		await assertPath(slice, heroPath);
		// A page that is not open: that page's file.
		const big = `<p>${'x'.repeat(MAX_READ_UNITS)}</p>`;
		const created = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'big',
				html: big,
				pageId: 'page-2',
			}),
		);
		await assertPath(created, pathOf('page-2', 'big'), big);
		const tooLarge = assertToolSuccess(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'big', pageId: 'page-2' }),
		);
		assert.equal(tooLarge.tooLarge, true);
		await assertPath(tooLarge, pathOf('page-2', 'big'));
		assert.equal((await readFile(tooLarge.path as string, 'utf8')).length, tooLarge.size);
		// An empty page: the list stays as it was.
		const empty = assertToolSuccess(
			await callArtboardTool(client, LIST_ARTBOARDS_TOOL, { pageId: 'page-3' }),
		);
		assert.deepEqual(empty.frames, []);
		// A copy names the new artboard on the target page, never the source.
		const copy = assertToolSuccess(
			await callArtboardTool(client, SET_ARTBOARD_TOOL, {
				artboardId: 'big-copy',
				from: 'big',
				fromPageId: 'page-2',
				pageId: 'page-3',
			}),
		);
		await assertPath(copy, pathOf('page-3', 'big-copy'), big);
		// list_artboards: one artboardsDir, no path per entry; <artboardsDir>/<id>.html is the file.
		const listed = assertToolSuccess(await callArtboardTool(client, LIST_ARTBOARDS_TOOL));
		const entries = listed.frames as Record<string, unknown>[];
		assert.ok(entries.length > 0);
		assert.equal(
			listed.artboardsDir,
			join(workspaceRoot, VIBEBOARD_DIR, 'pages', 'page-1', 'artboards'),
		);
		for (const entry of entries) {
			assert.equal('path' in entry, false);
			await readFile(join(listed.artboardsDir, `${entry.artboardId as string}.html`), 'utf8');
		}
		assert.ok((listed.frames as Record<string, unknown>[]).every((frame) => !('path' in frame)));
		assert.equal('path' in listed, false);
	});
});

test('edit_artboard without baseHash edits the bytes on disk and returns path; a malformed one is refused', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>a</p>');
		const malformed = requireErrorCode(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				baseHash: 'sha256:xyz',
				edits: [{ find: 'a', replace: 'b' }],
			}),
			'INVALID_ARGS',
		);
		assert.equal(
			malformed.message,
			'baseHash must be sha256: plus 64 hex characters. Fix args and retry.',
		);
		const body = assertToolSuccess(
			await callArtboardTool(client, EDIT_ARTBOARD_TOOL, {
				artboardId: 'hero',
				edits: [{ find: 'a', replace: 'b' }],
			}),
		);
		const htmlPath = pageOneHtmlPath(workspaceRoot, 'hero');
		assert.equal(await readFile(htmlPath, 'utf8'), '<p>b</p>');
		assert.equal(body.path, htmlPath);
		assert.equal(body.hash, hashHtml('<p>b</p>'));
		assert.equal(body.changed, true);
	});
});

test('read_artboard with a case-variant id is ARTBOARD_NOT_FOUND, never a path to a missing name', async () => {
	const workspaceRoot = await makeTempRoot();
	await withWorkspaceEnv(workspaceRoot, async () => {
		const client = await connectContractPair();
		await seedArtboard(client, 'hero', '<p>a</p>');
		// Without meta the case variant used to read hero.html and name HERO.html in path.
		await rm(join(workspaceRoot, ...artboardMetaPathSegments(FIRST_PAGE_ID, 'hero')));
		requireErrorCode(
			await callArtboardTool(client, READ_ARTBOARD_TOOL, { artboardId: 'HERO' }),
			'ARTBOARD_NOT_FOUND',
		);
	});
});
