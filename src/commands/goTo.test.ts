import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vite-plus/test';

import { GO_TO_COMMAND, OPEN_PAGE_COMMAND, PANEL_COMMANDS } from './commandIds';
import { type GoToPorts, type GoToRead, openPageCommand, readGoToPages, runGoTo } from './goTo';
import { UNTRUSTED_WORKSPACE_MESSAGE } from '../host/canvasSnapshot';
import { NO_FOLDER_MESSAGE } from '../host/hostFs';

vi.mock('vscode', () => ({}));

const goToMock = vi.hoisted(() => {
	const state: { rows: unknown[]; frames: Record<string, unknown[] | Error> } = {
		rows: [],
		frames: {},
	};
	return state;
});

vi.mock('../host/sidebarPages', () => ({
	readSidebarPages: () => Promise.resolve(goToMock.rows),
}));

vi.mock('../disk/canvasView', () => ({
	readCanvasView: ({ page }: { page: { pageId: string } }) => {
		const frames = goToMock.frames[page.pageId] ?? [];
		return frames instanceof Error ? Promise.reject(frames) : Promise.resolve({ frames });
	},
}));

const frame = (id: string, label: string, x: number, y: number) => ({ id, label, x, y });

const PAGES = [
	{
		pageId: 'page-1',
		title: 'Marketing',
		open: false,
		frames: [
			frame('b', 'Pricing v3', 500, 0),
			frame('a', 'Hero', 0, 0),
			frame('c', 'Footer', 0, 900),
		],
	},
	{ pageId: 'page-2', title: 'App', open: true, frames: [frame('d', 'Login', 0, 0)] },
];

type GoToItem = Parameters<GoToPorts['pick']>[0]['items'][number];

// The QuickPick's items, as runGoTo hands them to `pick`.
const goToItems = async ({
	pages,
	pagesOnly,
}: {
	pages: Extract<GoToRead, { kind: 'pages' }>['pages'];
	pagesOnly: boolean;
}): Promise<GoToItem[]> => {
	let items: GoToItem[] = [];
	await runGoTo({
		pagesOnly,
		ports: {
			workspaceRoot: () => '/ws',
			isTrusted: () => true,
			read: () => Promise.resolve({ kind: 'pages', pages }),
			pick: (args) => {
				items = args.items;
				return Promise.resolve(undefined);
			},
			openPage: () => Promise.resolve(false),
			reveal: () => {},
			showInfo: () => {},
			showError: () => {},
		},
	});
	return items;
};

const labels = (items: GoToItem[]): string[] =>
	items.map((item) => (item.kind === 'separator' ? `-- ${item.label}` : item.label));

test('pages in order, then each page’s frames in reading order', async () => {
	const items = await goToItems({ pages: PAGES, pagesOnly: false });
	assert.deepEqual(labels(items), [
		'-- Pages',
		'Marketing',
		'App',
		'-- Frames',
		'Hero · Marketing',
		'Pricing v3 · Marketing',
		'Footer · Marketing',
		'Login · App',
	]);
	const open = items.filter((item) => item.kind === 'row' && item.description !== undefined);
	assert.deepEqual(labels(open), ['App']);
	assert.deepEqual(items[4], {
		kind: 'row',
		label: 'Hero · Marketing',
		target: { kind: 'frame', pageId: 'page-1', frameId: 'a' },
	});
	assert.deepEqual(items[1], {
		kind: 'row',
		label: 'Marketing',
		target: { kind: 'page', pageId: 'page-1' },
	});
});

test('pagesOnly lists no frames; no page with frames shows no Frames separator', async () => {
	assert.deepEqual(labels(await goToItems({ pages: PAGES, pagesOnly: true })), [
		'-- Pages',
		'Marketing',
		'App',
	]);
	const bare = PAGES.map((page) => ({ ...page, frames: [] }));
	assert.deepEqual(labels(await goToItems({ pages: bare, pagesOnly: false })), [
		'-- Pages',
		'Marketing',
		'App',
	]);
});

test('$( in a title or label renders literally, never as an icon', async () => {
	const items = await goToItems({
		pages: [
			{
				pageId: 'page-1',
				title: '$(alert) A',
				open: false,
				frames: [frame('x', '$(x)$(y)', 0, 0)],
			},
		],
		pagesOnly: false,
	});
	assert.deepEqual(labels(items).slice(1), ['$​(alert) A', '-- Frames', '$​(x)$​(y) · $​(alert) A']);
});

test('a page whose read fails keeps its row, lists no frames and is logged', async () => {
	goToMock.rows = [
		{ kind: 'page', pageId: 'page-1', title: 'One', open: true, updatedAt: null },
		{ kind: 'page', pageId: 'page-2', title: 'Two', open: false, updatedAt: null },
	];
	goToMock.frames = {
		'page-1': new Error('boom'),
		'page-2': [{ ...frame('hero', 'Hero', 0, 0), width: 400, html: '<p>x</p>' }],
	};
	const log = vi.fn((_scope: string, _error: unknown) => {});
	const read = await readGoToPages({
		ports: { isTrusted: () => true, workspaceRoot: () => '/ws', log },
	});
	assert.deepEqual(read, {
		kind: 'pages',
		pages: [
			{ pageId: 'page-1', title: 'One', open: true, frames: [] },
			{ pageId: 'page-2', title: 'Two', open: false, frames: [frame('hero', 'Hero', 0, 0)] },
		],
	});
	assert.deepEqual(
		log.mock.calls.map(([scope]) => scope),
		['goTo.read'],
	);
});

test('the sidebar’s error row becomes the read error', async () => {
	goToMock.rows = [{ kind: 'error', message: 'Could not read the pages.' }];
	assert.deepEqual(
		await readGoToPages({
			ports: { isTrusted: () => true, workspaceRoot: () => '/ws', log: vi.fn() },
		}),
		{ kind: 'error', message: 'Could not read the pages.' },
	);
});

const run = async ({
	root = '/ws',
	trusted = true,
	read = { kind: 'pages', pages: PAGES },
	picked,
	opened = true,
	pagesOnly = false,
}: {
	root?: string;
	trusted?: boolean;
	read?: GoToRead;
	picked?: { kind: 'page'; pageId: string } | { kind: 'frame'; pageId: string; frameId: string };
	opened?: boolean;
	pagesOnly?: boolean;
}) => {
	const calls: unknown[][] = [];
	const ports: GoToPorts = {
		workspaceRoot: () => (root === '' ? undefined : root),
		isTrusted: () => trusted,
		read: () => Promise.resolve(read),
		pick: (args) => {
			calls.push(['pick', args.placeHolder, args.items.length]);
			return Promise.resolve(picked);
		},
		openPage: (pageId) => {
			calls.push(['openPage', pageId]);
			return Promise.resolve(opened);
		},
		reveal: (target) => calls.push(['reveal', target]),
		showInfo: (message) => calls.push(['info', message]),
		showError: (message) => calls.push(['error', message]),
	};
	await runGoTo({ pagesOnly, ports });
	return calls;
};

test('runGoTo: no folder and untrusted show their errors, no pick', async () => {
	assert.deepEqual(await run({ root: '' }), [['error', NO_FOLDER_MESSAGE]]);
	assert.deepEqual(await run({ trusted: false }), [['error', UNTRUSTED_WORKSPACE_MESSAGE]]);
});

test('runGoTo: a read error shows it; no pages shows info, no pick', async () => {
	assert.deepEqual(await run({ read: { kind: 'error', message: 'bad' } }), [['error', 'bad']]);
	assert.deepEqual(await run({ read: { kind: 'pages', pages: [] } }), [
		['info', 'No pages yet. Run Vibeboard: Open Artboard to start one.'],
	]);
});

test('runGoTo: Esc does nothing; a page row opens the page only', async () => {
	assert.deepEqual(await run({}), [['pick', 'Go to a page or frame', 8]]);
	assert.deepEqual(await run({ pagesOnly: true, picked: { kind: 'page', pageId: 'page-1' } }), [
		['pick', 'Open a page', 3],
		['openPage', 'page-1'],
	]);
});

test('runGoTo: a frame row opens its page, then reveals only when it opened', async () => {
	const target = { kind: 'frame', pageId: 'page-1', frameId: 'b' } as const;
	assert.deepEqual(await run({ picked: target }), [
		['pick', 'Go to a page or frame', 8],
		['openPage', 'page-1'],
		['reveal', { pageId: 'page-1', frameId: 'b' }],
	]);
	assert.deepEqual(await run({ picked: target, opened: false }), [
		['pick', 'Go to a page or frame', 8],
		['openPage', 'page-1'],
	]);
});

test('Open Page: a page id opens it; anything else is the pages-only Go to', () => {
	const calls: unknown[][] = [];
	for (const arg of ['page-2', undefined, '../x', 7]) {
		openPageCommand({
			arg,
			openPage: (pageId) => calls.push(['openPage', pageId]),
			goTo: (pagesOnly) => calls.push(['goTo', pagesOnly]),
		});
	}
	assert.deepEqual(calls, [
		['openPage', 'page-2'],
		['goTo', true],
		['goTo', true],
		['goTo', true],
	]);
});

type Manifest = {
	contributes: {
		commands: { command: string; title: string; category: string }[];
		menus: { commandPalette: { command: string; when: string }[] };
		keybindings: { command: string; key: string; mac?: string; when: string }[];
	};
};

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as Manifest;

const PANEL_ACTIVE = "activeWebviewPanelId == 'vibeboard.artboard'";

test('PANEL_COMMANDS names every panel:command once, each contributed and shown only on the panel', () => {
	assert.deepEqual(
		Object.values(PANEL_COMMANDS).sort((first, second) => first.localeCompare(second)),
		[
			'comments-panel',
			'copy-open-comments',
			'fit-all',
			'mode-comment',
			'mode-edit',
			'mode-interact',
			'shortcuts',
		],
	);
	for (const commandId of Object.keys(PANEL_COMMANDS)) {
		const contributed = manifest.contributes.commands.find(({ command }) => command === commandId);
		assert.equal(contributed?.category, 'Vibeboard', commandId);
		assert.deepEqual(
			manifest.contributes.menus.commandPalette.filter(({ command }) => command === commandId),
			[{ command: commandId, when: PANEL_ACTIVE }],
		);
	}
});

test('Go to and Open Page are always in the palette; Go to has the panel keybinding', () => {
	assert.deepEqual(
		manifest.contributes.commands.find(({ command }) => command === GO_TO_COMMAND),
		{ command: GO_TO_COMMAND, title: 'Go to...', category: 'Vibeboard' },
	);
	for (const commandId of [GO_TO_COMMAND, OPEN_PAGE_COMMAND]) {
		assert.ok(
			manifest.contributes.menus.commandPalette.every(({ command }) => command !== commandId),
		);
	}
	assert.deepEqual(manifest.contributes.keybindings, [
		{
			command: GO_TO_COMMAND,
			key: 'ctrl+shift+o',
			mac: 'cmd+shift+o',
			when: `${PANEL_ACTIVE} && !inputFocus && !terminalFocus`,
		},
	]);
});
