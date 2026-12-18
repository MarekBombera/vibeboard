import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

type TerminalListener<Event> = (event: Event) => void;

// The refresh reads the user's agent configs: an empty home keeps the real ones out.
const home = await mkdtemp(path.join(tmpdir(), 'vb-connect-'));

const mock = vi.hoisted(() => ({
	home: '',
	ended: undefined as TerminalListener<{ terminal: unknown }> | undefined,
	closed: undefined as TerminalListener<unknown> | undefined,
	reads: [] as ((ids: string[]) => void)[],
	posted: [] as (readonly string[])[],
}));
mock.home = home;

const noop = { dispose: () => {} };

vi.mock('node:os', async (importOriginal) => ({
	...(await importOriginal<typeof import('node:os')>()),
	homedir: () => mock.home,
}));
vi.mock('vscode', () => ({
	commands: { registerCommand: () => noop },
	workspace: {
		isTrusted: true,
		get workspaceFolders() {
			return [{ uri: { fsPath: mock.home } }];
		},
		onDidSaveTextDocument: () => noop,
	},
	window: {
		onDidChangeWindowState: () => noop,
		onDidEndTerminalShellExecution: (listener: TerminalListener<{ terminal: unknown }>) => {
			mock.ended = listener;
			return noop;
		},
		onDidCloseTerminal: (listener: TerminalListener<unknown>) => {
			mock.closed = listener;
			return noop;
		},
	},
}));
vi.mock('./designSkillStatus', () => ({
	installedDesignSkills: () =>
		new Promise<string[]>((resolve) => {
			mock.reads.push(resolve);
		}),
}));
vi.mock('./sidebarHomeView', () => ({
	setSidebarAgentRule: () => {},
	setSidebarAgents: () => [],
	setSidebarInstalledSkills: (ids: readonly string[]) => {
		mock.posted.push(ids);
	},
}));

const { refreshAgentConnect, refreshOnTerminalEnd, registerAgentConnect } =
	await import('./agentConnectView');

const terminal = fake<vscode.Terminal>({});

beforeEach(() => {
	mock.reads = [];
	mock.posted = [];
	registerAgentConnect({
		context: fake<vscode.ExtensionContext>({
			extensionUri: fake<vscode.Uri>({}),
			subscriptions: [],
		}),
		outputChannel: fake<vscode.OutputChannel>({ appendLine: () => {} }),
		ports: fake<PanelPorts>({}),
	});
});

afterAll(async () => {
	await rm(home, { recursive: true, force: true });
});

test('the end of a command in a watched terminal re-reads the installed skills', async () => {
	mock.ended?.({ terminal });
	assert.equal(mock.reads.length, 0);
	refreshOnTerminalEnd(terminal);
	mock.ended?.({ terminal });
	assert.equal(mock.reads.length, 1);
	mock.reads[0]?.(['hallmark']);
	await vi.waitFor(() => {
		assert.deepEqual(mock.posted, [['hallmark']]);
	});
	mock.closed?.(terminal);
	assert.equal(mock.reads.length, 2);
	mock.closed?.(terminal);
	assert.equal(mock.reads.length, 2);
});

test('a read that a newer refresh overtook is dropped', async () => {
	refreshAgentConnect();
	refreshAgentConnect();
	mock.reads[1]?.(['hallmark']);
	await vi.waitFor(() => {
		assert.deepEqual(mock.posted, [['hallmark']]);
	});
	mock.reads[0]?.([]);
	await new Promise((resolve) => {
		setTimeout(resolve, 50);
	});
	assert.deepEqual(mock.posted, [['hallmark']]);
});
