import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { copyFrameReference, runFrameTitleAction } from './frameTitleMenu';
import { createArtboard, placeFrame, setActiveArtboard } from '../disk/artboardFs';
import { FIRST_PAGE_ID, manifestPathSegments } from '../disk/layout';
import { workspaceJoin } from '../disk/layoutFs';
import { resolveOpenPage } from '../disk/openPage';
import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

// Only listPages is swappable: a page the index drops while it still resolves, or no open page.
const listMock = vi.hoisted(() => ({ dropPages: false, noOpenPage: false }));

vi.mock('../disk/pageOps', async (importOriginal) => {
	const original = await importOriginal<typeof import('../disk/pageOps')>();
	return {
		...original,
		listPages: async (args: { workspaceRoot: string }) => {
			const listed = await original.listPages(args);
			return {
				openPageId: listMock.noOpenPage ? null : listed.openPageId,
				pages: listMock.dropPages ? [] : listed.pages,
			};
		},
	};
});

const run = (context: unknown): { posted: unknown[]; logged: string[] } => {
	const posted: unknown[] = [];
	const logged: string[] = [];
	runFrameTitleAction({
		action: 'delete',
		context,
		post: (message) => posted.push(message),
		log: (scope) => logged.push(scope),
	});
	return { posted, logged };
};

test('a valid menu context posts frame:action for that page and frame', () => {
	const { posted, logged } = run({
		webview: 'vibeboard.artboard',
		webviewSection: 'frameTitle',
		frameId: 'hero',
		pageId: 'page-2',
		preventDefaultContextMenuItems: true,
	});
	assert.deepEqual(posted, [
		{ type: 'frame:action', pageId: 'page-2', frameId: 'hero', action: 'delete' },
	]);
	assert.deepEqual(logged, []);
});

test('a bad or missing context is logged and posts nothing', () => {
	for (const context of [
		undefined,
		'hero',
		{ frameId: 'hero' },
		{ frameId: '../x', pageId: 'page-1' },
		{ frameId: 'hero', pageId: 'page-0' },
	]) {
		const { posted, logged } = run(context);
		assert.deepEqual(posted, [], JSON.stringify(context));
		assert.deepEqual(logged, ['frameTitleMenu']);
	}
});

const COPY_FAILED = 'Could not copy the frame reference. Reload from disk and try again.';

let root = '';

beforeEach(async () => {
	listMock.dropPages = false;
	listMock.noOpenPage = false;
	root = await mkdtemp(join(tmpdir(), 'vibeboard-frameTitleMenu-'));
	await resolveOpenPage({ workspaceRoot: root, createIfFresh: true });
	const page = { workspaceRoot: root, pageId: FIRST_PAGE_ID };
	await createArtboard({
		page,
		artboardId: 'hero',
		html: '<p>Hi</p>',
		writeEnsurePanelMarker: false,
	});
	await placeFrame({ page, id: 'hero', x: 0, y: 0, label: 'Pricing "v3" \\ final' });
	await createArtboard({
		page,
		artboardId: 'footer',
		html: '<p>Bye</p>',
		title: 'Site footer',
		writeEnsurePanelMarker: false,
	});
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

const copy = async (
	context: unknown,
	{ trusted = true, folder = true }: { trusted?: boolean; folder?: boolean } = {},
): Promise<{ clipboard: string[]; info: string[]; errors: string[]; logged: string[] }> => {
	const clipboard: string[] = [];
	const info: string[] = [];
	const errors: string[] = [];
	const logged: string[] = [];
	await copyFrameReference({
		context,
		ports: fake<PanelPorts>({
			isTrusted: () => trusted,
			workspaceRoot: () => (folder ? root : undefined),
			log: (scope) => logged.push(scope),
			writeClipboard: (text) => {
				clipboard.push(text);
				return Promise.resolve();
			},
		}),
		notify: { info: (text) => info.push(text), error: (text) => errors.push(text) },
	});
	return { clipboard, info, errors, logged };
};

test('copy frame reference writes the placed label, JSON-escaped, and never touches the manifest', async () => {
	const manifestPath = workspaceJoin(root, manifestPathSegments(FIRST_PAGE_ID));
	const manifestBefore = await readFile(manifestPath, 'utf8');
	const result = await copy({ frameId: 'hero', pageId: FIRST_PAGE_ID });
	assert.equal(await readFile(manifestPath, 'utf8'), manifestBefore);
	assert.deepEqual(result.clipboard, [
		'frame "Pricing \\"v3\\" \\\\ final" (id hero, page "Page 1")',
	]);
	assert.deepEqual(result.info, ['Copied reference to frame "Pricing "v3" \\ final".']);
	assert.deepEqual(result.errors, []);
});

test('copy frame reference resolves an unplaced frame label from its title', async () => {
	const result = await copy({ frameId: 'footer', pageId: FIRST_PAGE_ID });
	assert.deepEqual(result.clipboard, ['frame "Site footer" (id footer, page "Page 1")']);
});

test('copy frame reference failures log, show the error and write nothing', async () => {
	const valid = { frameId: 'hero', pageId: FIRST_PAGE_ID };
	const cases: [string, unknown, { trusted?: boolean; folder?: boolean }][] = [
		['unknown frame', { frameId: 'nope', pageId: FIRST_PAGE_ID }, {}],
		['unknown page', { frameId: 'hero', pageId: 'page-9' }, {}],
		['bad context', { frameId: '../x', pageId: FIRST_PAGE_ID }, {}],
		['page missing from the list', valid, {}],
		['untrusted', valid, { trusted: false }],
		['no folder', valid, { folder: false }],
	];
	for (const [name, context, ports] of cases) {
		listMock.dropPages = name === 'page missing from the list';
		const result = await copy(context, ports);
		assert.deepEqual(result.clipboard, [], name);
		assert.deepEqual(result.info, [], name);
		assert.deepEqual(result.errors, [COPY_FAILED], name);
		assert.deepEqual(result.logged, ['frameTitleMenu.copyReference'], name);
	}
});

// 13o: the palette runs the command with no context and copies the frame the user selected last.
const SELECT_FIRST =
	'Select a frame first: press Enter on its title, then run Copy Frame Reference again.';

const page1 = (): { workspaceRoot: string; pageId: string } => ({
	workspaceRoot: root,
	pageId: FIRST_PAGE_ID,
});

// Rewrites the manifest's active fields as the case needs them.
const writeActive = async (activeArtboardId: string, activeSetBy: 'user' | 'agent') => {
	const manifestPath = workspaceJoin(root, manifestPathSegments(FIRST_PAGE_ID));
	const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
	assert.ok(typeof manifest === 'object' && manifest !== null);
	await writeFile(manifestPath, JSON.stringify({ ...manifest, activeArtboardId, activeSetBy }));
};

const expectSelectFirst = (result: Awaited<ReturnType<typeof copy>>, name: string): void => {
	assert.deepEqual(result.clipboard, [], name);
	assert.deepEqual(result.info, [SELECT_FIRST], name);
	assert.deepEqual(result.errors, [], name);
	assert.deepEqual(result.logged, [], name);
};

test('no context with a user-set active frame copies it and names it', async () => {
	await setActiveArtboard({ page: page1(), artboardId: 'footer', setBy: 'user' });
	const result = await copy(undefined);
	assert.deepEqual(result.clipboard, ['frame "Site footer" (id footer, page "Page 1")']);
	assert.deepEqual(result.info, ['Copied reference to frame "Site footer".']);
	assert.deepEqual(result.errors, []);
});

test('no context with no usable selection only asks for one', async () => {
	await setActiveArtboard({ page: page1(), artboardId: 'hero', setBy: 'agent' });
	expectSelectFirst(await copy(undefined), 'agent-set');
	await writeActive('', 'user');
	expectSelectFirst(await copy(undefined), 'no active frame');
	await writeActive('ghost', 'user');
	expectSelectFirst(await copy(undefined), 'active id not on the page');
	await setActiveArtboard({ page: page1(), artboardId: 'hero', setBy: 'user' });
	listMock.noOpenPage = true;
	expectSelectFirst(await copy(undefined), 'no open page');
});

test('null and an empty object stay invalid menu contexts', async () => {
	await setActiveArtboard({ page: page1(), artboardId: 'hero', setBy: 'user' });
	for (const context of [null, {}]) {
		const result = await copy(context);
		assert.deepEqual(result.clipboard, [], JSON.stringify(context));
		assert.deepEqual(result.errors, [COPY_FAILED]);
		assert.deepEqual(result.logged, ['frameTitleMenu.copyReference']);
	}
});

test('a menu context copies its own frame while another is active', async () => {
	await setActiveArtboard({ page: page1(), artboardId: 'hero', setBy: 'user' });
	const result = await copy({ frameId: 'footer', pageId: FIRST_PAGE_ID });
	assert.deepEqual(result.clipboard, ['frame "Site footer" (id footer, page "Page 1")']);
	assert.deepEqual(result.info, ['Copied reference to frame "Site footer".']);
});
