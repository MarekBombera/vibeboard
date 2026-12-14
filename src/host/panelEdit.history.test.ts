import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { createArtboard, placeFrame, readArtboard } from '../disk/artboardFs';
import { LockTimeoutError } from '../disk/errors';
import { hashHtml } from '../disk/hash';
import { clearEditHistories, historyFlags } from './editHistory';
import { readCanvasLayoutFile } from '../disk/layoutFs';
import {
	FIRST_PAGE_ID,
	MIN_FRAME_WIDTH,
	artboardHtmlPathSegments,
	pageDirSegments,
	projectPathSegments,
} from '../disk/layout';
import { resolveOpenPage } from '../disk/openPage';
import { withWorkspaceLock } from '../disk/workspaceLock';
import { UNTRUSTED_WORKSPACE_MESSAGE } from './canvasSnapshot';
import { MALFORMED_HISTORY_MESSAGE, NOTHING_TO_UNDO_MESSAGE } from './panelRequestCopy';
import { placeFrameFromChrome } from './artboardDisk';
import { answerEditRequest, answerHistoryRequest } from './panelEdit';
import { parseHostMessage } from '../webview/hostMessageGuard';
import type { PanelPorts } from '../panel/openArtboardPanel';

// Pinned values: the module keeps these private.
const EDIT_FRAME_GONE_MESSAGE = 'This frame no longer exists.';
const HISTORY_CLEARED_MESSAGE = 'This frame changed on disk, so its undo history was cleared.';

// Undo and redo end to end over a real temp workspace: only the ports are faked
// (panelEdit.test.ts covers edit answers the same way).

const host = vi.hoisted(() => ({ isTrusted: true, root: '', logs: 0 }));

type Answer = {
	type: string;
	requestId: string;
	message?: string;
	hash?: string;
	generation?: number;
	html?: string;
	canUndo?: boolean;
	canRedo?: boolean;
};

const ports = {
	isTrusted: () => host.isTrusted,
	workspaceRoot: () => host.root,
	log: vi.fn((_scope: string, _error: unknown) => {
		host.logs += 1;
	}),
	postAnswer: vi.fn(),
	postSnapshot: vi.fn(),
	postComments: vi.fn(),
	writeClipboard: vi.fn(() => Promise.resolve()),
	confirmModal: vi.fn(() => Promise.resolve(true)),
} satisfies PanelPorts;
const ORIGINAL = '<main>\n  <p style="padding: 1px">x</p>\n</main>\n';
let requestCount = 0;

const lastAnswer = (): Answer => ports.postAnswer.mock.calls.at(-1)?.[0] as Answer;

const htmlPath = (pageId: string = FIRST_PAGE_ID): string =>
	join(host.root, ...artboardHtmlPathSegments(pageId, 'hero'));

const diskHtml = (pageId?: string): Promise<string> => readFile(htmlPath(pageId), 'utf8');

// One style edit on the <p> (source number 1) against the file's current hash.
const editStyles = async (
	styles: Array<{ field: string; value: string }>,
	pageId: string = FIRST_PAGE_ID,
): Promise<Answer> => {
	requestCount += 1;
	await answerEditRequest({
		value: {
			type: 'artboard:edit',
			requestId: `edit-${requestCount}`,
			pageId,
			frameId: 'hero',
			sourceNumber: 1,
			hash: hashHtml(await diskHtml(pageId)),
			styles,
		},
		ports,
	});
	return lastAnswer();
};

const editPadding = (value: string, pageId?: string): Promise<Answer> =>
	editStyles([{ field: 'padding', value }], pageId);

const historyStep = async (
	step: string,
	overrides: Record<string, unknown> = {},
): Promise<Answer | undefined> => {
	requestCount += 1;
	const before = ports.postAnswer.mock.calls.length;
	const snapshots = ports.postSnapshot.mock.calls.length;
	await answerHistoryRequest({
		value: {
			type: 'artboard:history',
			requestId: `step-${requestCount}`,
			pageId: FIRST_PAGE_ID,
			frameId: 'hero',
			step,
			...overrides,
		},
		ports,
	});
	const answer = ports.postAnswer.mock.calls.length > before ? lastAnswer() : undefined;
	// A place step starts a refresh: wait for its post so the temp folder outlives it.
	if (answer?.type === 'artboard:placed') {
		assert.deepEqual(parseHostMessage(answer), answer);
		await vi.waitFor(() => {
			assert.ok(ports.postSnapshot.mock.calls.length > snapshots);
		});
	}
	return answer;
};

beforeEach(async () => {
	host.isTrusted = true;
	host.logs = 0;
	vi.clearAllMocks();
	clearEditHistories();
	host.root = await mkdtemp(join(tmpdir(), 'vibeboard-history-'));
	await resolveOpenPage({ workspaceRoot: host.root, createIfFresh: true });
	await createArtboard({
		page: { workspaceRoot: host.root, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		html: ORIGINAL,
		writeEnsurePanelMarker: false,
	});
});

afterEach(async () => {
	await rm(host.root, { recursive: true, force: true });
});

test('undo restores the exact original bytes, redo the edited ones', async () => {
	const edited = await editPadding('8');
	assert.equal(edited.type, 'artboard:edited');
	assert.deepEqual([edited.canUndo, edited.canRedo], [true, false]);
	const editedHtml = await diskHtml();
	assert.notEqual(editedHtml, ORIGINAL);

	const undone = await historyStep('undo');
	assert.equal(await diskHtml(), ORIGINAL);
	assert.equal(undone?.type, 'artboard:edited');
	assert.equal(undone?.hash, hashHtml(ORIGINAL));
	assert.equal(undone?.generation, (edited.generation ?? 0) + 1);
	assert.deepEqual([undone?.canUndo, undone?.canRedo], [false, true]);
	assert.match(undone?.html ?? '', /data-cd-src="1"/);
	const read = await readArtboard({
		page: { workspaceRoot: host.root, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
	});
	assert.equal(read.generation, undone?.generation);

	const redone = await historyStep('redo');
	assert.equal(await diskHtml(), editedHtml);
	assert.deepEqual([redone?.canUndo, redone?.canRedo], [true, false]);
});

test('a two-change save writes once and one undo restores both declarations', async () => {
	const before = await readArtboard({
		page: { workspaceRoot: host.root, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
	});
	const edited = await editStyles([
		{ field: 'padding', value: '8' },
		{ field: 'font-weight', value: '700' },
	]);
	assert.equal(edited.generation, before.generation + 1);
	assert.equal(
		await diskHtml(),
		'<main>\n  <p style="padding: 8px; font-weight: 700">x</p>\n</main>\n',
	);
	assert.deepEqual([edited.canUndo, edited.canRedo], [true, false]);
	const undone = await historyStep('undo');
	assert.equal(await diskHtml(), ORIGINAL);
	assert.deepEqual([undone?.canUndo, undone?.canRedo], [false, true]);
});

test('a text edit writes the new text and one undo restores the original bytes', async () => {
	requestCount += 1;
	await answerEditRequest({
		value: {
			type: 'artboard:edit',
			requestId: `edit-${requestCount}`,
			pageId: FIRST_PAGE_ID,
			frameId: 'hero',
			sourceNumber: 1,
			hash: hashHtml(ORIGINAL),
			field: 'text',
			value: 'New',
			liveText: 'x',
		},
		ports,
	});
	assert.equal(lastAnswer().type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL.replace('>x<', '>New<'));
	assert.equal((await historyStep('undo'))?.type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL);
});

test('an outside write makes undo refuse, keep the outside bytes and forget the history', async () => {
	await editPadding('8');
	const outside = '<main>\n  <p>agent</p>\n</main>\n';
	await writeFile(htmlPath(), outside);
	assert.equal((await historyStep('undo'))?.message, HISTORY_CLEARED_MESSAGE);
	assert.equal(await diskHtml(), outside);
	assert.equal((await historyStep('undo'))?.message, NOTHING_TO_UNDO_MESSAGE);
});

test('a deleted file makes undo say the frame is gone and forget the history', async () => {
	await editPadding('8');
	await unlink(htmlPath());
	assert.equal((await historyStep('undo'))?.message, EDIT_FRAME_GONE_MESSAGE);
	await writeFile(htmlPath(), ORIGINAL);
	assert.equal((await historyStep('undo'))?.message, NOTHING_TO_UNDO_MESSAGE);
});

test('a held lock answers busy and keeps the history', async () => {
	await editPadding('8');
	let busy: Answer | undefined;
	await withWorkspaceLock({
		workspaceRoot: host.root,
		operation: async () => {
			busy = await historyStep('undo');
		},
	});
	assert.equal(busy?.type, 'ui:error');
	assert.equal(busy?.message, new LockTimeoutError().message);
	assert.equal((await historyStep('undo'))?.type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL);
}, 10_000);

// A request still awaiting the lock when the panel closes (or the folders change) is
// written, but records nothing: it read the epoch before its first await.
const clearWhileLocked = async <T>(start: () => Promise<T>): Promise<T> => {
	let pending: Promise<T> | undefined;
	await withWorkspaceLock({
		workspaceRoot: host.root,
		operation: async () => {
			pending = start();
			await new Promise((resolve) => setTimeout(resolve, 50));
			clearEditHistories();
		},
	});
	assert.ok(pending !== undefined);
	return pending;
};

test('an edit in flight across a clear is written but starts no history', async () => {
	const answer = await clearWhileLocked(() => editPadding('9'));
	assert.equal(answer.type, 'artboard:edited');
	assert.match(await diskHtml(), /padding: 9px/);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: false,
		canRedo: false,
	});
});

test('a step in flight across a clear is written but records nothing', async () => {
	await editPadding('8');
	const answer = await clearWhileLocked(() => historyStep('undo'));
	assert.equal(answer?.type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: false,
		canRedo: false,
	});
});

test('untrusted, malformed and unanswerable attempts write nothing', async () => {
	await editPadding('8');
	const editedHtml = await diskHtml();
	host.isTrusted = false;
	assert.equal((await historyStep('undo'))?.message, UNTRUSTED_WORKSPACE_MESSAGE);
	host.isTrusted = true;
	assert.equal((await historyStep('sideways'))?.message, MALFORMED_HISTORY_MESSAGE);
	assert.equal(
		(await historyStep('undo', { frameId: '../hero' }))?.message,
		MALFORMED_HISTORY_MESSAGE,
	);
	const logsBefore = host.logs;
	assert.equal(await historyStep('undo', { requestId: 'bad id' }), undefined);
	assert.equal(host.logs, logsBefore + 1);
	assert.equal(await diskHtml(), editedHtml);
	assert.equal((await historyStep('undo'))?.type, 'artboard:edited');
});

test('undo for page-2 while page-1 is open steps page-2 and reads and records its history only', async () => {
	const PAGE_2 = 'page-2';
	await mkdir(join(host.root, ...pageDirSegments(PAGE_2)));
	await writeFile(
		join(host.root, ...projectPathSegments),
		JSON.stringify({
			version: 1,
			openPageId: FIRST_PAGE_ID,
			pages: [
				{ id: FIRST_PAGE_ID, title: 'Page 1' },
				{ id: PAGE_2, title: 'Page 2' },
			],
		}),
	);
	await createArtboard({
		page: { workspaceRoot: host.root, pageId: PAGE_2 },
		artboardId: 'hero',
		html: ORIGINAL,
		writeEnsurePanelMarker: false,
	});
	await editPadding('8');
	const pageOneHtml = await diskHtml();
	await editPadding('9', PAGE_2);
	assert.match(await diskHtml(PAGE_2), /padding: 9px/);

	const undone = await historyStep('undo', { pageId: PAGE_2 });
	assert.equal(undone?.type, 'artboard:edited');
	assert.deepEqual([undone?.canUndo, undone?.canRedo], [false, true]);
	assert.equal(await diskHtml(PAGE_2), ORIGINAL);
	// page-1's file and history are untouched.
	assert.equal(await diskHtml(), pageOneHtml);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: true,
		canRedo: false,
	});
	assert.deepEqual(historyFlags({ pageId: PAGE_2, frameId: 'hero' }), {
		canUndo: false,
		canRedo: true,
	});
});

test("a page-2 step's conflict forgets page-2's history and keeps page-1's for the same frame id", async () => {
	const PAGE_2 = 'page-2';
	await mkdir(join(host.root, ...pageDirSegments(PAGE_2)));
	await writeFile(
		join(host.root, ...projectPathSegments),
		JSON.stringify({
			version: 1,
			openPageId: FIRST_PAGE_ID,
			pages: [
				{ id: FIRST_PAGE_ID, title: 'Page 1' },
				{ id: PAGE_2, title: 'Page 2' },
			],
		}),
	);
	await createArtboard({
		page: { workspaceRoot: host.root, pageId: PAGE_2 },
		artboardId: 'hero',
		html: ORIGINAL,
		writeEnsurePanelMarker: false,
	});
	await editPadding('8');
	await editPadding('9', PAGE_2);
	// An outside write on page-2 only: its step hits a ConflictError.
	await writeFile(htmlPath(PAGE_2), '<main>\n  <p>agent</p>\n</main>\n');

	assert.equal((await historyStep('undo', { pageId: PAGE_2 }))?.message, HISTORY_CLEARED_MESSAGE);
	assert.deepEqual(historyFlags({ pageId: PAGE_2, frameId: 'hero' }), {
		canUndo: false,
		canRedo: false,
	});
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: true,
		canRedo: false,
	});
});

const PAGE = (): { workspaceRoot: string; pageId: string } => ({
	workspaceRoot: host.root,
	pageId: FIRST_PAGE_ID,
});

type Box = { x: number; y: number; width: number };

const START: Box = { x: 0, y: 0, width: 800 };

const stored = async (): Promise<Box | undefined> => {
	const frame = (await readCanvasLayoutFile(PAGE())).frames.find(({ id }) => id === 'hero');
	return frame === undefined ? undefined : { x: frame.x, y: frame.y, width: frame.width };
};

// Pins hero at START, then a panel frame:place from START to `to`.
const panelPlace = async (to: Box, base: Box = START): Promise<string | undefined> =>
	placeFrameFromChrome({
		value: { type: 'frame:place', pageId: FIRST_PAGE_ID, id: 'hero', ...to, base },
		ports,
	});

const pinStart = async (): Promise<void> => {
	await placeFrame({ page: PAGE(), id: 'hero', ...START });
};

test('a panel move undoes and redoes through canvas.json and answers artboard:placed', async () => {
	await pinStart();
	assert.equal(await panelPlace({ x: 40, y: 16, width: 800 }), undefined);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: true,
		canRedo: false,
	});
	const undone = await historyStep('undo');
	assert.equal(undone?.type, 'artboard:placed');
	assert.deepEqual(
		{ frameId: (undone as Answer & { frameId?: string }).frameId, canUndo: undone?.canUndo },
		{ frameId: 'hero', canUndo: false },
	);
	assert.equal(undone?.canRedo, true);
	assert.deepEqual(await stored(), START);
	assert.equal((await historyStep('redo'))?.type, 'artboard:placed');
	assert.deepEqual(await stored(), { x: 40, y: 16, width: 800 });
});

test('an html edit and a resize undo newest first on one stack', async () => {
	await pinStart();
	await editPadding('8');
	await panelPlace({ ...START, width: 640 });
	assert.equal((await historyStep('undo'))?.type, 'artboard:placed');
	assert.deepEqual(await stored(), START);
	assert.equal((await historyStep('undo'))?.type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL);
});

test('a clamped width records the stored width; a no-op place records nothing', async () => {
	await pinStart();
	await panelPlace({ ...START, width: 1 });
	assert.equal((await stored())?.width, MIN_FRAME_WIDTH);
	// Recording the posted width (1) would make the undo's base check fail.
	assert.equal((await historyStep('undo'))?.type, 'artboard:placed');
	assert.equal((await stored())?.width, START.width);
	assert.equal((await historyStep('redo'))?.type, 'artboard:placed');
	assert.equal((await stored())?.width, MIN_FRAME_WIDTH);

	clearEditHistories();
	await panelPlace({ ...START, width: MIN_FRAME_WIDTH }, { ...START, width: MIN_FRAME_WIDTH });
	assert.equal((await historyStep('undo'))?.message, NOTHING_TO_UNDO_MESSAGE);
});

test('an Agent move since makes the place step refuse and forget only the place changes', async () => {
	await pinStart();
	await editPadding('8');
	await panelPlace({ ...START, x: 40 });
	await placeFrame({ page: PAGE(), id: 'hero', x: 300 });
	assert.equal((await historyStep('undo'))?.message, HISTORY_CLEARED_MESSAGE);
	assert.equal((await stored())?.x, 300);
	// The html change stays and is next.
	assert.equal((await historyStep('undo'))?.type, 'artboard:edited');
	assert.equal(await diskHtml(), ORIGINAL);
});

test('a deleted frame makes a place step say the frame is gone and forget the whole history', async () => {
	await pinStart();
	await editPadding('8');
	await panelPlace({ ...START, x: 40 });
	await unlink(htmlPath());
	assert.equal((await historyStep('undo'))?.message, EDIT_FRAME_GONE_MESSAGE);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: false,
		canRedo: false,
	});
});
