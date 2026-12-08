import assert from 'node:assert/strict';
import { beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import { fake } from '../testing/fake';
import { parseSidebarAction, parseSidebarState } from '../webview/sidebar/sidebarMessages';
import { INSTALL_DESIGN_SKILL_COMMAND } from '../commands/commandIds';
import { AGENT_SPECS, CONNECT_AGENTS } from './agentConnect';

const homeMock = vi.hoisted(() => ({
	provider: undefined as vscode.WebviewViewProvider | undefined,
	commands: [] as unknown[][],
	commandError: undefined as Error | undefined,
}));

vi.mock('vscode', () => ({
	env: { appName: 'Cursor' },
	commands: {
		executeCommand: (...args: unknown[]) => {
			homeMock.commands.push(args);
			return homeMock.commandError ? Promise.reject(homeMock.commandError) : Promise.resolve();
		},
	},
	Uri: {
		joinPath: (base: { path: string }, ...segments: string[]) => ({
			path: [base.path, ...segments].join('/'),
		}),
	},
	window: {
		registerWebviewViewProvider: (_id: string, provider: vscode.WebviewViewProvider) => {
			homeMock.provider = provider;
			return { dispose: () => {} };
		},
	},
}));
vi.mock('../panel/sidebarHtml', async (importOriginal) => ({
	...(await importOriginal<typeof import('../panel/sidebarHtml')>()),
	buildSidebarHtml: () => '',
}));

const { registerSidebarHome, setSidebarAgentRule, setSidebarAgents, setSidebarMcpStatus } =
	await import('./sidebarHomeView');

const flush = (): Promise<void> =>
	new Promise((resolve) => {
		setImmediate(resolve);
	});

const noop = { dispose: () => {} };

const openView = ({ postError }: { postError?: Error } = {}): {
	posts: unknown[];
	webview: vscode.Webview;
	receive: (message: unknown) => void;
	dispose: () => void;
	changeVisibility: (visible: boolean) => void;
} => {
	const posts: unknown[] = [];
	let receive: ((message: unknown) => void) | undefined;
	let dispose: (() => void) | undefined;
	let visibilityListener: (() => void) | undefined;
	let visible = true;
	const webview = fake<vscode.Webview>({
		postMessage: (message: unknown) => {
			posts.push(message);
			return postError ? Promise.reject(postError) : Promise.resolve(true);
		},
		onDidReceiveMessage: (listener: (message: unknown) => void) => {
			receive = listener;
			return noop;
		},
	});
	const view = fake<vscode.WebviewView>({
		get visible() {
			return visible;
		},
		webview,
		onDidChangeVisibility: (listener: () => void) => {
			visibilityListener = listener;
			return noop;
		},
		onDidDispose: (listener: () => void) => {
			dispose = listener;
			return noop;
		},
	});
	void homeMock.provider?.resolveWebviewView(
		view,
		fake<vscode.WebviewViewResolveContext>({}),
		fake<vscode.CancellationToken>({}),
	);
	return {
		posts,
		webview,
		receive: (message) => receive?.(message),
		dispose: () => dispose?.(),
		changeVisibility: (next) => {
			visible = next;
			visibilityListener?.();
		},
	};
};

let logs: [string, unknown][] = [];
let trusted = true;
let root: string | undefined = '/a';
let visibleCalls = 0;
let agentStatuses: unknown[] = [];

beforeEach(() => {
	logs = [];
	trusted = true;
	root = '/a';
	visibleCalls = 0;
	agentStatuses = [];
	homeMock.commands = [];
	homeMock.commandError = undefined;
	registerSidebarHome({
		context: fake<vscode.ExtensionContext>({
			extensionUri: fake<vscode.Uri>({ path: '/ext' }),
			subscriptions: [],
		}),
		ports: {
			isTrusted: () => trusted,
			workspaceRoot: () => root,
			log: (scope, error) => {
				logs.push([scope, error]);
			},
		},
		onVisible: () => {
			visibleCalls += 1;
		},
		onAgentStatus: (agentStatus) => {
			agentStatuses.push(agentStatus);
		},
	});
});

test('the view runs scripts and loads only from dist/sidebar and media (rule 07)', () => {
	const { options } = openView().webview;
	assert.equal(options.enableScripts, true);
	assert.deepEqual(options.localResourceRoots, [
		{ path: '/ext/dist/sidebar' },
		{ path: '/ext/media' },
	]);
});

test('sidebar:ready posts the whole current state, once (12f-D7 repaint after a reload)', () => {
	const view = openView();
	assert.deepEqual(view.posts, []);
	view.receive({ type: 'sidebar:ready' });
	assert.equal(view.posts.length, 1);
	assert.ok(parseSidebarState(view.posts[0]).success);
	assert.deepEqual(homeMock.commands, []);
	assert.deepEqual(logs, []);
});

test('a malformed message logs sidebar.message once with the zod error as cause and runs nothing', () => {
	const view = openView();
	const malformed = { type: 'sidebar:open', extra: true };
	view.receive(malformed);
	assert.equal(logs.length, 1);
	const [scope, error] = logs[0] ?? [];
	assert.equal(scope, 'sidebar.message');
	assert.ok(error instanceof Error);
	const zodError = parseSidebarAction(malformed).error;
	assert.ok(zodError !== undefined);
	assert.deepEqual(error.cause, zodError);
	assert.deepEqual(homeMock.commands, []);
	assert.deepEqual(view.posts, []);
});

test('sidebar:connect with an unknown agent logs and runs nothing', () => {
	openView().receive({ type: 'sidebar:connect', agent: 'nope' });
	assert.deepEqual(
		logs.map(([scope]) => scope),
		['sidebar.message'],
	);
	assert.deepEqual(homeMock.commands, []);
});

test("a valid connect runs that agent's command; a rejected command logs sidebar.action", async () => {
	const agent = CONNECT_AGENTS[0];
	assert.ok(agent !== undefined);
	const failure = new Error('boom');
	homeMock.commandError = failure;
	openView().receive({ type: 'sidebar:connect', agent });
	assert.deepEqual(homeMock.commands, [[AGENT_SPECS[agent].commandId]]);
	await flush();
	assert.deepEqual(logs, [['sidebar.action', failure]]);
});

test('a valid install-skill runs the install command with its id; an unknown skill only logs', () => {
	const view = openView();
	view.receive({ type: 'sidebar:install-skill', skill: 'impeccable' });
	assert.deepEqual(homeMock.commands, [[INSTALL_DESIGN_SKILL_COMMAND, 'impeccable']]);
	assert.equal(logs.length, 0);
	view.receive({ type: 'sidebar:install-skill', skill: 'nope' });
	assert.deepEqual(homeMock.commands, [[INSTALL_DESIGN_SKILL_COMMAND, 'impeccable']]);
	assert.deepEqual(
		logs.map(([scope]) => scope),
		['sidebar.message'],
	);
});

test("a disposed view gets no posts, and an older view's dispose keeps the newer one", () => {
	const older = openView();
	older.dispose();
	setSidebarAgents({});
	assert.deepEqual(older.posts, []);

	const stale = openView();
	const newer = openView();
	stale.dispose();
	setSidebarAgents({});
	assert.deepEqual(stale.posts, []);
	assert.equal(newer.posts.length, 1);
});

test('a rejected postMessage logs sidebar.post', async () => {
	const failure = new Error('gone');
	const view = openView({ postError: failure });
	view.receive({ type: 'sidebar:ready' });
	await flush();
	assert.deepEqual(logs, [['sidebar.post', failure]]);
});

test('no folder posts mcp null; an untrusted folder posts no agents', () => {
	const view = openView();
	setSidebarMcpStatus({ mcpAvailable: true });
	setSidebarAgents({ claude: { entry: 'current', cli: 'found' } });
	root = undefined;
	view.receive({ type: 'sidebar:ready' });
	root = '/a';
	trusted = false;
	view.receive({ type: 'sidebar:ready' });
	const [, trustedState, noFolder, untrusted] = view.posts.map(
		(post) => parseSidebarState(post).data,
	);
	assert.equal(trustedState?.agents.length, 1);
	assert.equal(noFolder?.mcp, null);
	assert.equal(untrusted?.mcp, 'registered');
	assert.deepEqual(untrusted?.agents, []);
});

test('becoming visible again calls onVisible (agent status refresh on re-show)', () => {
	const view = openView();
	assert.equal(visibleCalls, 1);
	view.changeVisibility(false);
	assert.equal(visibleCalls, 1);
	view.changeVisibility(true);
	assert.equal(visibleCalls, 2);
});

test('setSidebarAgents judges the restart hint before its merge; setSidebarAgentRule posts the rule', () => {
	const view = openView();
	setSidebarAgents({ claude: { entry: 'none' } });
	const started = new Set(['claude'] as const);
	assert.deepEqual(setSidebarAgents({ claude: { entry: 'current' } }, started), ['claude']);
	// Stored current now: the same update connects nobody.
	assert.deepEqual(setSidebarAgents({ claude: { entry: 'current' } }, started), []);
	setSidebarAgentRule('found');
	assert.equal(parseSidebarState(view.posts.at(-1)).data?.agentRule, 'found');
});

test('a store write publishes the panel agent line only when it changed (13p)', () => {
	// The store is module state shared across tests: assert only what this test sets.
	setSidebarAgents({ grok: { entry: 'none' } });
	setSidebarMcpStatus({ mcpAvailable: true });
	const start = agentStatuses.length;
	assert.equal((agentStatuses.at(-1) as { editor: string | null }).editor, 'Cursor');
	setSidebarAgents({ grok: { entry: 'current', cli: 'found' } });
	assert.equal(agentStatuses.length, start + 1);
	const connected = agentStatuses.at(-1) as { connected: string[] };
	assert.ok(connected.connected.includes(AGENT_SPECS.grok.label));
	// The same line again (a refresh writes the rule, then the agents): no post.
	setSidebarAgentRule('found');
	setSidebarAgents({ grok: { entry: 'current' } });
	assert.equal(agentStatuses.length, start + 1);
	trusted = false;
	setSidebarAgentRule('missing');
	assert.equal(agentStatuses.length, start + 2);
	assert.equal(agentStatuses.at(-1), null);
});
