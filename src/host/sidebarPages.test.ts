import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lstat, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { PAGE_GONE_MESSAGE } from './panelRequestCopy';
import {
	SIDEBAR_HOME_VIEW_ID,
	SIDEBAR_PAGES_VIEW_ID,
	type SidebarPageRow,
	mcpStatusValue,
	nextPagesSeen,
	openPageFromSidebar,
	pagesBadge,
	readSidebarPages,
	unseenSidebarPages,
} from './sidebarPages';
import {
	COPY_AGENT_RULE_COMMAND,
	OPEN_IN_NEW_WINDOW_COMMAND,
	OPEN_PAGE_COMMAND,
	RELOAD_FROM_DISK_COMMAND,
} from '../commands/commandIds';
import { createArtboard } from '../disk/artboardFs';
import {
	FIRST_PAGE_ID,
	VIBEBOARD_DIR,
	manifestPathSegments,
	projectPathSegments,
} from '../disk/layout';
import { readProjectFile } from '../disk/layoutFs';
import { resolveOpenPage } from '../disk/openPage';
import { createPage } from '../disk/pageOps';

const PAGE_2 = 'page-2';
const READ_ERROR_ROW = {
	kind: 'error',
	message: 'Could not read the pages. Check the Output panel: Vibeboard.',
};

let root = '';
let host = { root: root as string | undefined, isTrusted: true };
let ports = {
	isTrusted: () => host.isTrusted,
	workspaceRoot: () => host.root,
	log: vi.fn((_scope: string, _error: unknown) => {}),
};

const exists = (workspaceRoot: string, segments: readonly string[]): Promise<boolean> =>
	lstat(join(workspaceRoot, ...segments)).then(
		() => true,
		() => false,
	);

const projectBytes = (workspaceRoot: string): Promise<string> =>
	readFile(join(workspaceRoot, ...projectPathSegments), 'utf8');

// page-1 (with an artboard, so createPage never adopts it) and page-2, which is open.
const buildTwoPages = async (workspaceRoot: string): Promise<void> => {
	await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	await createArtboard({
		page: { workspaceRoot, pageId: FIRST_PAGE_ID },
		artboardId: 'hero',
		html: '<main><h1>Hi</h1></main>\n',
		writeEnsurePanelMarker: false,
	});
	const created = await createPage({ workspaceRoot, writeEnsurePanelMarker: false });
	assert.equal(created.page.id, PAGE_2);
};

const sidebarOpen = (pageId: unknown, openPanel = vi.fn(() => Promise.resolve())) => {
	const showError = vi.fn((_message: string) => {});
	return {
		openPanel,
		showError,
		run: () => openPageFromSidebar({ pageId, ports, openPanel, showError }),
	};
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'vibeboard-sidebarPages-'));
	host = { root, isTrusted: true };
	ports = {
		isTrusted: () => host.isTrusted,
		workspaceRoot: () => host.root,
		log: vi.fn((_scope: string, _error: unknown) => {}),
	};
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

test('untrusted: lists nothing and touches no disk', async () => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	host.isTrusted = false;
	assert.deepEqual(await readSidebarPages({ ports }), []);
	assert.equal(await projectBytes(root), before);
	assert.equal(ports.log.mock.calls.length, 0);
});

test('no workspace root: lists nothing', async () => {
	host.root = undefined;
	assert.deepEqual(await readSidebarPages({ ports }), []);
});

test('fresh folder: lists nothing and creates no .vibeboard/', async () => {
	assert.deepEqual(await readSidebarPages({ ports }), []);
	assert.equal(await exists(root, [VIBEBOARD_DIR]), false);
});

test('page folders but no project.json: lists nothing and never rebuilds the index', async () => {
	await buildTwoPages(root);
	await rm(join(root, ...projectPathSegments));
	assert.equal(await exists(root, manifestPathSegments(FIRST_PAGE_ID)), true);

	assert.deepEqual(await readSidebarPages({ ports }), []);
	assert.equal(await exists(root, projectPathSegments), false);
});

test('two pages: rows in project.json order, only the open one marked', async () => {
	await buildTwoPages(root);
	const project = await readProjectFile(root);
	const rows = await readSidebarPages({ ports });
	assert.deepEqual(
		rows.map((row) => (row.kind === 'page' ? { ...row, updatedAt: typeof row.updatedAt } : row)),
		[
			{
				kind: 'page',
				pageId: FIRST_PAGE_ID,
				title: project?.pages[0]?.title,
				open: false,
				updatedAt: 'string',
			},
			{
				kind: 'page',
				pageId: PAGE_2,
				title: project?.pages[1]?.title,
				open: true,
				updatedAt: 'string',
			},
		],
	);
});

const T1 = '2026-12-06T10:00:00.000Z';
const T2 = '2026-12-06T10:05:00.000Z';
const row = (pageId: string, updatedAt: string | null, open = false): SidebarPageRow => ({
	kind: 'page',
	pageId,
	title: `Title ${pageId}`,
	open,
	updatedAt,
});

test('badge: the first page list sets a baseline and shows nothing', () => {
	const rows = [row('page-1', T1, true), row('page-2', T1)];
	const seen = nextPagesSeen({ seen: undefined, rows, panelVisible: false });
	assert.deepEqual(
		[...(seen ?? [])],
		[
			['page-1', T1],
			['page-2', T1],
		],
	);
	assert.equal(pagesBadge({ seen, rows, panelVisible: false }), undefined);
});

test('badge: an empty or failed read never sets a baseline or changes seen', () => {
	const errorRows: SidebarPageRow[] = [{ kind: 'error', message: 'x' }];
	for (const panelVisible of [true, false]) {
		assert.equal(nextPagesSeen({ seen: undefined, rows: [], panelVisible }), undefined);
		assert.equal(nextPagesSeen({ seen: undefined, rows: errorRows, panelVisible }), undefined);
		const seen = new Map([['page-1', T1]]);
		assert.equal(nextPagesSeen({ seen, rows: errorRows, panelVisible }), seen);
		assert.equal(pagesBadge({ seen, rows: errorRows, panelVisible }), undefined);
	}
	// Trust granted later: the first real list is a baseline, so existing pages show no badge.
	const rows = [row('page-1', T2, true)];
	const seen = nextPagesSeen({ seen: undefined, rows, panelVisible: false });
	assert.equal(pagesBadge({ seen, rows, panelVisible: false }), undefined);
});

test('badge: hidden after a change on the open page counts it; visible clears it', () => {
	const seen = new Map([
		['page-1', T1],
		['page-2', T1],
	]);
	const rows = [row('page-1', T2, true), row('page-2', T1)];
	const hiddenSeen = nextPagesSeen({ seen, rows, panelVisible: false });
	assert.equal(hiddenSeen, seen);
	assert.deepEqual(pagesBadge({ seen: hiddenSeen, rows, panelVisible: false }), {
		value: 1,
		tooltip: 'New changes on Title page-1',
	});
	assert.deepEqual(
		[...unseenSidebarPages({ seen: hiddenSeen, rows, panelVisible: false })],
		['page-1'],
	);
	const visibleSeen = nextPagesSeen({ seen, rows, panelVisible: true });
	assert.equal(pagesBadge({ seen: visibleSeen, rows, panelVisible: true }), undefined);
	assert.equal(unseenSidebarPages({ seen: visibleSeen, rows, panelVisible: false }).size, 0);
});

test('badge: other pages stay updated while visible until their page is open and shown', () => {
	let seen: ReadonlyMap<string, string> | undefined = new Map([
		['page-1', T1],
		['page-2', T1],
	]);
	let rows = [row('page-1', T1, true), row('page-2', T2)];
	seen = nextPagesSeen({ seen, rows, panelVisible: true });
	assert.deepEqual([...unseenSidebarPages({ seen, rows, panelVisible: true })], ['page-2']);
	assert.equal(pagesBadge({ seen, rows, panelVisible: true }), undefined);
	rows = [row('page-1', T1), row('page-2', T2, true)];
	seen = nextPagesSeen({ seen, rows, panelVisible: true });
	assert.equal(unseenSidebarPages({ seen, rows, panelVisible: false }).size, 0);
});

test('badge: three unseen pages read as a count', () => {
	const seen = new Map([['page-9', T1]]);
	const rows = [row('page-1', T1), row('page-2', T1), row('page-3', T1), row('page-9', T1)];
	assert.deepEqual(pagesBadge({ seen, rows, panelVisible: false }), {
		value: 3,
		tooltip: 'New changes on 3 pages',
	});
});

test('corrupt project.json: one error row, logged', async () => {
	await resolveOpenPage({ workspaceRoot: root, createIfFresh: true });
	await writeFile(join(root, ...projectPathSegments), '{ not json', 'utf8');
	assert.deepEqual(await readSidebarPages({ ports }), [READ_ERROR_ROW]);
	assert.equal(ports.log.mock.calls[0]?.[0], 'sidebar.pages');
});

test('a symlinked .vibeboard with a valid project.json: one error row', async () => {
	const other = await mkdtemp(join(tmpdir(), 'vibeboard-sidebarPages-'));
	try {
		await resolveOpenPage({ workspaceRoot: other, createIfFresh: true });
		await symlink(join(other, VIBEBOARD_DIR), join(root, VIBEBOARD_DIR));
		assert.deepEqual(await readSidebarPages({ ports }), [READ_ERROR_ROW]);
	} finally {
		await rm(other, { recursive: true, force: true });
	}
});

test('mcpStatusValue maps the registration to the sidebar MCP status', () => {
	assert.equal(mcpStatusValue(true), 'registered');
	assert.equal(mcpStatusValue(false), 'unavailable');
});

test('a listed other page: opens it on disk, then the panel', async () => {
	await buildTwoPages(root);
	const sidebar = sidebarOpen(FIRST_PAGE_ID);
	assert.equal(await sidebar.run(), true);
	assert.equal((await readProjectFile(root))?.openPageId, FIRST_PAGE_ID);
	assert.equal(sidebar.openPanel.mock.calls.length, 1);
	assert.equal(sidebar.showError.mock.calls.length, 0);
});

test('an unlisted page: the Pages menu copy, no panel, nothing written', async () => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	const sidebar = sidebarOpen('page-9');
	assert.equal(await sidebar.run(), false);
	assert.deepEqual(sidebar.showError.mock.calls, [[PAGE_GONE_MESSAGE]]);
	assert.equal(sidebar.openPanel.mock.calls.length, 0);
	assert.equal(await projectBytes(root), before);
});

test.each([undefined, 42, '../x'])('a malformed id (%s): logged only', async (pageId) => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	const sidebar = sidebarOpen(pageId);
	assert.equal(await sidebar.run(), false);
	assert.equal(await projectBytes(root), before);
	assert.equal(sidebar.showError.mock.calls.length, 0);
	assert.equal(sidebar.openPanel.mock.calls.length, 0);
	assert.equal(ports.log.mock.calls[0]?.[0], 'sidebar.openPage');
});

test('untrusted: nothing written, no panel, logged', async () => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	host.isTrusted = false;
	const sidebar = sidebarOpen(FIRST_PAGE_ID);
	assert.equal(await sidebar.run(), false);
	assert.equal(await projectBytes(root), before);
	assert.equal(sidebar.openPanel.mock.calls.length, 0);
	assert.equal(ports.log.mock.calls[0]?.[0], 'sidebar.openPage');
});

test('openPanel rejects: the call still resolves and logs', async () => {
	await buildTwoPages(root);
	const sidebar = sidebarOpen(
		FIRST_PAGE_ID,
		vi.fn(() => Promise.reject(new Error('panel failed'))),
	);
	assert.equal(await sidebar.run(), false);
	assert.deepEqual(
		ports.log.mock.calls.map(([scope]) => scope),
		['sidebar.openPage'],
	);
});

type Manifest = {
	contributes: {
		commands: { command: string; title?: string; category?: string }[];
		menus: { commandPalette: { command: string; when: string }[] };
		viewsContainers: { activitybar: { id: string; icon: string }[] };
		views: Record<string, { id: string; type?: string }[]>;
		viewsWelcome: { view: string; when?: string; contents: string }[];
	};
};

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as Manifest;

test('one Activity Bar container holding the home then the Pages view, with a safe icon', () => {
	const [container, ...rest] = manifest.contributes.viewsContainers.activitybar;
	assert.equal(rest.length, 0);
	assert.equal(container?.id, 'vibeboard');
	assert.deepEqual(
		manifest.contributes.views.vibeboard?.map(({ id }) => id),
		[SIDEBAR_HOME_VIEW_ID, SIDEBAR_PAGES_VIEW_ID],
	);
	const icon = readFileSync(join(process.cwd(), container?.icon ?? ''), 'utf8');
	assert.ok(icon.includes('viewBox="0 0 24 24"'));
	for (const banned of ['<text', 'href=', 'xlink:href']) {
		assert.ok(!icon.includes(banned), banned);
	}
});

test('the home view is a webview view, and no welcome content names it (12f-D1)', () => {
	const home = manifest.contributes.views.vibeboard?.find(({ id }) => id === SIDEBAR_HOME_VIEW_ID);
	assert.equal(home?.type, 'webview');
	assert.ok(manifest.contributes.viewsWelcome.every(({ view }) => view !== SIDEBAR_HOME_VIEW_ID));
	// The Pages view stays a native tree with its welcome lines.
	assert.ok(manifest.contributes.viewsWelcome.some(({ view }) => view === SIDEBAR_PAGES_VIEW_ID));
});

test('Copy Agent Rule is contributed and hidden from the Command Palette', () => {
	assert.ok(
		manifest.contributes.commands.some(({ command }) => command === COPY_AGENT_RULE_COMMAND),
	);
	assert.ok(
		manifest.contributes.menus.commandPalette.some(
			({ command, when }) => command === COPY_AGENT_RULE_COMMAND && when === 'false',
		),
	);
});

test('Open Page is contributed and shown in the Command Palette (13g2)', () => {
	assert.ok(manifest.contributes.commands.some(({ command }) => command === OPEN_PAGE_COMMAND));
	assert.ok(
		manifest.contributes.menus.commandPalette.every(({ command }) => command !== OPEN_PAGE_COMMAND),
	);
});

test('Open Artboard in New Window is contributed and shown in the Command Palette', () => {
	assert.ok(
		manifest.contributes.commands.some(({ command }) => command === OPEN_IN_NEW_WINDOW_COMMAND),
	);
	assert.ok(
		manifest.contributes.menus.commandPalette.every(
			({ command }) => command !== OPEN_IN_NEW_WINDOW_COMMAND,
		),
	);
});

test('Reload from Disk is contributed as "Vibeboard: Reload from Disk" and shown in the Command Palette', () => {
	assert.deepEqual(
		manifest.contributes.commands.find(({ command }) => command === RELOAD_FROM_DISK_COMMAND),
		{ command: RELOAD_FROM_DISK_COMMAND, title: 'Reload from Disk', category: 'Vibeboard' },
	);
	assert.ok(
		manifest.contributes.menus.commandPalette.every(
			({ command }) => command !== RELOAD_FROM_DISK_COMMAND,
		),
	);
});
