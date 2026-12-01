import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lstat, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { PAGE_GONE_MESSAGE } from './panelRequestCopy';
import {
	MCP_STATUS_CONTEXT_KEY,
	SIDEBAR_HOME_VIEW_ID,
	SIDEBAR_PAGES_VIEW_ID,
	mcpStatusValue,
	openPageFromSidebar,
	readSidebarPages,
} from './sidebarPages';
import { OPEN_PAGE_COMMAND } from '../commands/commandIds';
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
	assert.deepEqual(await readSidebarPages({ ports }), [
		{ kind: 'page', pageId: FIRST_PAGE_ID, title: project?.pages[0]?.title, open: false },
		{ kind: 'page', pageId: PAGE_2, title: project?.pages[1]?.title, open: true },
	]);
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

test('mcpStatusValue maps the registration to the context value', () => {
	assert.equal(mcpStatusValue(true), 'registered');
	assert.equal(mcpStatusValue(false), 'unavailable');
});

test('a listed other page: opens it on disk, then the panel', async () => {
	await buildTwoPages(root);
	const sidebar = sidebarOpen(FIRST_PAGE_ID);
	await sidebar.run();
	assert.equal((await readProjectFile(root))?.openPageId, FIRST_PAGE_ID);
	assert.equal(sidebar.openPanel.mock.calls.length, 1);
	assert.equal(sidebar.showError.mock.calls.length, 0);
});

test('an unlisted page: the Pages menu copy, no panel, nothing written', async () => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	const sidebar = sidebarOpen('page-9');
	await sidebar.run();
	assert.deepEqual(sidebar.showError.mock.calls, [[PAGE_GONE_MESSAGE]]);
	assert.equal(sidebar.openPanel.mock.calls.length, 0);
	assert.equal(await projectBytes(root), before);
});

test.each([undefined, 42, '../x'])('a malformed id (%s): logged only', async (pageId) => {
	await buildTwoPages(root);
	const before = await projectBytes(root);
	const sidebar = sidebarOpen(pageId);
	await sidebar.run();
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
	await sidebar.run();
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
	await sidebar.run();
	assert.deepEqual(
		ports.log.mock.calls.map(([scope]) => scope),
		['sidebar.openPage'],
	);
});

type Manifest = {
	bugs: { url: string };
	homepage: string;
	contributes: {
		commands: { command: string }[];
		menus: { commandPalette: { command: string; when: string }[] };
		viewsContainers: { activitybar: { id: string; icon: string }[] };
		views: Record<string, { id: string }[]>;
		viewsWelcome: { view: string; when?: string; contents: string }[];
	};
};

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as Manifest;
const welcomeLinks = manifest.contributes.viewsWelcome.flatMap(({ contents }) =>
	[...contents.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map(([, text, target]) => ({ text, target })),
);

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

test('every command: link in the welcome content names a contributed command', () => {
	const contributed = manifest.contributes.commands.map(({ command }) => command);
	const commandLinks = welcomeLinks.filter(({ target }) => target?.startsWith('command:'));
	assert.ok(commandLinks.length > 0);
	for (const { target } of commandLinks) {
		assert.ok(contributed.includes(target?.slice('command:'.length) ?? ''), target);
	}
});

test('Report an issue is bugs.url; Changelog lives under homepage', () => {
	const linkTo = (text: string): string | undefined =>
		welcomeLinks.find((link) => link.text === text)?.target;
	assert.equal(linkTo('Report an issue'), manifest.bugs.url);
	assert.ok(linkTo('Changelog')?.startsWith(manifest.homepage));
});

test('Open Page is contributed and hidden from the Command Palette', () => {
	assert.ok(manifest.contributes.commands.some(({ command }) => command === OPEN_PAGE_COMMAND));
	assert.ok(
		manifest.contributes.menus.commandPalette.some(
			({ command, when }) => command === OPEN_PAGE_COMMAND && when === 'false',
		),
	);
});

test('welcome when clauses compare the MCP status only with mcpStatusValue values', () => {
	const values: string[] = [mcpStatusValue(true), mcpStatusValue(false)];
	const clauses = manifest.contributes.viewsWelcome.flatMap(({ when }) =>
		(when ?? '')
			.split('&&')
			.map((clause) => clause.trim())
			.filter((clause) => clause.includes(MCP_STATUS_CONTEXT_KEY)),
	);
	const compared = clauses.map((clause) => {
		const [key, value, ...rest] = clause.split('==').map((part) => part.trim());
		assert.equal(key, MCP_STATUS_CONTEXT_KEY, clause);
		assert.equal(rest.length, 0, clause);
		assert.ok(values.includes(value ?? ''), clause);
		return value;
	});
	assert.deepEqual(new Set(compared), new Set(values));
});
