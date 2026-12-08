import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { type CanvasSnapshot, UNTRUSTED_WORKSPACE_MESSAGE } from './canvasSnapshot';
import { clearEditHistories, historyEpoch, historyFlags, recordEdit } from './editHistory';
import { answerFrameRequest } from './panelFrames';
import { MALFORMED_FRAME_REQUEST_MESSAGE } from './panelRequestCopy';
import { parseHostMessage } from '../webview/hostMessageGuard';
import { createArtboard } from '../disk/artboardFs';
import { hashHtml } from '../disk/hash';
import {
	FIRST_PAGE_ID,
	artboardHtmlPathSegments,
	canvasPathSegments,
	deletedDirSegments,
} from '../disk/layout';
import { resolveOpenPage } from '../disk/openPage';
import type { PanelPorts } from '../panel/openArtboardPanel';

// End to end over a real temp workspace: only the ports are faked. Every answer starts the real
// refreshPanel, so each request waits for its snapshot post before the next one.

const HERO_HTML = '<main><h1>Hi</h1></main>\n';

const makePorts = (root: string, trusted = true) =>
	({
		isTrusted: () => trusted,
		workspaceRoot: () => root,
		log: vi.fn((_scope: string, _error: unknown) => {}),
		postAnswer: vi.fn((answer: { type: string }) => {
			assert.deepEqual(parseHostMessage(answer), answer);
		}),
		postSnapshot: vi.fn((_snapshot: CanvasSnapshot) => {}),
		postComments: vi.fn((_comments: unknown) => {}),
		writeClipboard: vi.fn(() => Promise.resolve()),
		confirmModal: vi.fn(() => Promise.resolve(false)),
	}) satisfies PanelPorts;

let root = '';
let ports = makePorts(root);

beforeEach(async () => {
	clearEditHistories();
	root = await mkdtemp(join(tmpdir(), 'vibeboard-panelFrames-'));
	ports = makePorts(root);
	await resolveOpenPage({ workspaceRoot: root, createIfFresh: true });
	await createArtboard({
		page: { workspaceRoot: root, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		html: HERO_HTML,
		writeEnsurePanelMarker: false,
	});
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

// One answer, then the refresh it starts.
const send = async (value: Record<string, unknown>): Promise<unknown> => {
	const answersBefore = ports.postAnswer.mock.calls.length;
	const refreshesBefore = ports.postSnapshot.mock.calls.length;
	await answerFrameRequest({ value: { pageId: FIRST_PAGE_ID, ...value }, ports });
	await vi.waitFor(
		() => {
			assert.equal(ports.postSnapshot.mock.calls.length, refreshesBefore + 1);
		},
		{ timeout: 5000 },
	);
	assert.equal(ports.postAnswer.mock.calls.length, answersBefore + 1);
	return ports.postAnswer.mock.calls.at(-1)?.[0];
};

const heroExists = (): Promise<boolean> =>
	readFile(join(root, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero'))).then(
		() => true,
		() => false,
	);

test('rename writes the canvas label; a bad name answers the rename copy', async () => {
	assert.deepEqual(
		await send({ type: 'frame:rename', requestId: 'r-1', id: 'hero', label: '  Pricing v2 ' }),
		{ type: 'frame:saved', requestId: 'r-1' },
	);
	const canvas = await readFile(join(root, ...canvasPathSegments(FIRST_PAGE_ID)), 'utf8');
	assert.match(canvas, /"label": "Pricing v2"/);
	assert.deepEqual(await send({ type: 'frame:rename', requestId: 'r-2', id: 'hero', label: ' ' }), {
		type: 'ui:error',
		requestId: 'r-2',
		message: 'A frame name needs 1 to 80 characters and no control characters.',
	});
});

test('a stale hash answers the conflict copy with nothing moved; a delete forgets history and restore puts it back', async () => {
	assert.deepEqual(
		await send({
			type: 'frame:delete',
			requestId: 'd-1',
			id: 'hero',
			hash: hashHtml('<p>older</p>'),
		}),
		{
			type: 'ui:error',
			requestId: 'd-1',
			message: 'This frame changed since you last saw it. Nothing was deleted.',
		},
	);
	assert.equal(await heroExists(), true);

	recordEdit({
		pageId: FIRST_PAGE_ID,
		frameId: 'hero',
		base: { html: 'a', hash: hashHtml('a') },
		next: { html: HERO_HTML, hash: hashHtml(HERO_HTML) },
		epoch: historyEpoch(),
	});
	const deleted = (await send({
		type: 'frame:delete',
		requestId: 'd-2',
		id: 'hero',
		hash: hashHtml(HERO_HTML),
	})) as { type: string; deletionId?: string };
	assert.equal(deleted.type, 'frame:saved');
	assert.match(deleted.deletionId ?? '', /^frame-page-1-.*-hero$/);
	assert.equal(await heroExists(), false);
	assert.deepEqual(historyFlags({ pageId: FIRST_PAGE_ID, frameId: 'hero' }), {
		canUndo: false,
		canRedo: false,
	});

	assert.deepEqual(
		await send({ type: 'frame:restore', requestId: 'u-1', deletionId: deleted.deletionId }),
		{ type: 'frame:saved', requestId: 'u-1' },
	);
	assert.equal(await heroExists(), true);
	assert.deepEqual(
		await send({ type: 'frame:restore', requestId: 'u-2', deletionId: deleted.deletionId }),
		{ type: 'ui:error', requestId: 'u-2', message: 'That frame can no longer be restored.' },
	);
});

test('malformed and untrusted attempts answer ui:error; no requestId is logged only', async () => {
	assert.deepEqual(
		await send({ type: 'frame:delete', requestId: 'm-1', id: 'hero', extra: true }),
		{ type: 'ui:error', requestId: 'm-1', message: MALFORMED_FRAME_REQUEST_MESSAGE },
	);
	assert.deepEqual(await send({ type: 'frame:delete', requestId: 'm-2', id: '../x' }), {
		type: 'ui:error',
		requestId: 'm-2',
		message: MALFORMED_FRAME_REQUEST_MESSAGE,
	});
	ports = makePorts(root, false);
	assert.deepEqual(await send({ type: 'frame:delete', requestId: 'm-3', id: 'hero' }), {
		type: 'ui:error',
		requestId: 'm-3',
		message: UNTRUSTED_WORKSPACE_MESSAGE,
	});
	await answerFrameRequest({ value: { type: 'frame:delete', id: 'hero' }, ports });
	assert.equal(ports.postAnswer.mock.calls.length, 1);
	assert.equal(ports.log.mock.calls.length, 2);
	assert.equal(await heroExists(), true);
});

test('a DiskError naming a path answers the disk copy, not the path', async () => {
	const elsewhere = await mkdtemp(join(tmpdir(), 'vibeboard-panelFrames-target-'));
	try {
		await symlink(elsewhere, join(root, ...deletedDirSegments));
		assert.deepEqual(await send({ type: 'frame:delete', requestId: 'e-1', id: 'hero' }), {
			type: 'ui:error',
			requestId: 'e-1',
			message:
				"Could not read or write the design files. Check the Output panel: Vibeboard and the folder's permissions. Try again.",
		});
		assert.deepEqual(await readdir(elsewhere), []);
	} finally {
		await rm(elsewhere, { recursive: true, force: true });
	}
});
