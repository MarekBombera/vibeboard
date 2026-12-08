import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { copyFrameReference, runFrameTitleAction } from './frameTitleMenu';
import { createArtboard, placeFrame } from '../disk/artboardFs';
import { FIRST_PAGE_ID, manifestPathSegments } from '../disk/layout';
import { workspaceJoin } from '../disk/layoutFs';
import { resolveOpenPage } from '../disk/openPage';
import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

// Only listPages is swappable: a page the index drops while it still resolves.
const listMock = vi.hoisted(() => ({ dropPages: false }));

vi.mock('../disk/pageOps', async (importOriginal) => {
	const original = await importOriginal<typeof import('../disk/pageOps')>();
	return {
		...original,
		listPages: async (args: { workspaceRoot: string }) => {
			const listed = await original.listPages(args);
			return listMock.dropPages ? { ...listed, pages: [] } : listed;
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
	assert.deepEqual(result.info, ['Copied frame reference.']);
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
