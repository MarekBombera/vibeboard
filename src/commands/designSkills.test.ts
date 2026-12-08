import assert from 'node:assert/strict';
import { beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

const mock = vi.hoisted(() => ({
	trusted: true,
	folders: [{ uri: { fsPath: '/work' } }] as { uri: { fsPath: string } }[] | undefined,
	terminals: [] as { name: string; cwd: unknown }[],
	sent: [] as [string, boolean | undefined][],
	shownTerminals: 0,
	terminalError: undefined as Error | undefined,
	info: [] as string[],
	infoResult: undefined as string | undefined | Error,
	errors: [] as string[],
	opened: [] as string[],
	openedResult: true,
	picks: [] as unknown[][],
	pickResult: undefined as unknown,
}));

vi.mock('vscode', () => ({
	workspace: {
		get isTrusted() {
			return mock.trusted;
		},
		get workspaceFolders() {
			return mock.folders;
		},
	},
	window: {
		createTerminal: (options: { name: string; cwd: unknown }) => {
			if (mock.terminalError) {
				throw mock.terminalError;
			}
			mock.terminals.push(options);
			return {
				show: () => {
					mock.shownTerminals += 1;
				},
				sendText: (text: string, addNewLine?: boolean) => {
					mock.sent.push([text, addNewLine]);
				},
			};
		},
		showInformationMessage: (message: string) => {
			mock.info.push(message);
			return mock.infoResult instanceof Error
				? Promise.reject(mock.infoResult)
				: Promise.resolve(mock.infoResult);
		},
		showErrorMessage: (message: string) => {
			mock.errors.push(message);
			return Promise.resolve(undefined);
		},
		showQuickPick: (...args: unknown[]) => {
			mock.picks.push(args);
			return Promise.resolve(mock.pickResult);
		},
	},
	env: {
		openExternal: (uri: { value: string }) => {
			mock.opened.push(uri.value);
			return Promise.resolve(mock.openedResult);
		},
	},
	Uri: { parse: (value: string) => ({ value }) },
}));

const { installDesignSkill, showDesignSkills } = await import('./designSkills');

const NO_FOLDER = 'Open a trusted folder to install a design skill.';
const TERMINAL_FAILED = 'Could not open a terminal. Check the Output panel: Vibeboard.';

let logs: string[] = [];
const ports = fake<PanelPorts>({
	log: (scope) => {
		logs.push(scope);
	},
});

const flush = (): Promise<void> =>
	new Promise((resolve) => {
		setImmediate(resolve);
	});

beforeEach(() => {
	mock.trusted = true;
	mock.folders = [{ uri: { fsPath: '/work' } }];
	mock.terminals = [];
	mock.sent = [];
	mock.shownTerminals = 0;
	mock.terminalError = undefined;
	mock.info = [];
	mock.infoResult = undefined;
	mock.errors = [];
	mock.opened = [];
	mock.openedResult = true;
	mock.picks = [];
	mock.pickResult = undefined;
	logs = [];
});

test('a known skill: one terminal in the folder, the command typed and never run', async () => {
	mock.infoResult = 'Open on GitHub';
	installDesignSkill({ arg: 'impeccable', ports });
	assert.deepEqual(mock.terminals, [
		{ name: 'Vibeboard: Install Impeccable', cwd: { fsPath: '/work' } },
	]);
	assert.equal(mock.shownTerminals, 1);
	assert.deepEqual(mock.sent, [['npx impeccable install', false]]);
	assert.equal(mock.info.length, 1);
	for (const part of [
		'Created and maintained by Paul Bakaus',
		'Apache-2.0',
		'github.com/pbakaus/impeccable',
	]) {
		assert.ok(mock.info[0]?.includes(part), part);
	}
	await flush();
	assert.deepEqual(mock.opened, ['https://github.com/pbakaus/impeccable']);
	assert.deepEqual(mock.errors, []);
	assert.deepEqual(logs, []);
});

test.each(['nope', '__proto__', 7])('%s logs once and opens no terminal', (arg) => {
	installDesignSkill({ arg, ports });
	assert.deepEqual(logs, ['commands.installDesignSkill']);
	assert.deepEqual(mock.terminals, []);
	assert.deepEqual(mock.errors, []);
});

test('no folder, and an untrusted window, each refuse and open no terminal', () => {
	mock.folders = undefined;
	installDesignSkill({ arg: 'impeccable', ports });
	mock.folders = [{ uri: { fsPath: '/work' } }];
	mock.trusted = false;
	installDesignSkill({ arg: 'impeccable', ports });
	assert.deepEqual(mock.errors, [NO_FOLDER, NO_FOLDER]);
	assert.deepEqual(mock.terminals, []);
});

test('a terminal that fails to open shows the error once and no info message', () => {
	mock.terminalError = new Error('no pty');
	installDesignSkill({ arg: 'impeccable', ports });
	assert.deepEqual(mock.errors, [TERMINAL_FAILED]);
	assert.deepEqual(logs, ['commands.installDesignSkill']);
	assert.deepEqual(mock.info, []);
});

test('a rejected info message only logs: the command was already typed', async () => {
	mock.infoResult = new Error('gone');
	installDesignSkill({ arg: 'impeccable', ports });
	await flush();
	assert.deepEqual(logs, ['commands.installDesignSkill']);
	assert.deepEqual(mock.errors, []);
	assert.equal(mock.sent.length, 1);
});

test('a declined Open on GitHub only logs: the command was already typed', async () => {
	mock.infoResult = 'Open on GitHub';
	mock.openedResult = false;
	installDesignSkill({ arg: 'impeccable', ports });
	await flush();
	assert.deepEqual(mock.opened, ['https://github.com/pbakaus/impeccable']);
	assert.deepEqual(logs, ['commands.installDesignSkill']);
	assert.deepEqual(mock.errors, []);
});

test('the palette lists the three skills in order and installs the pick', async () => {
	mock.pickResult = { skillId: 'web-design-guidelines' };
	await showDesignSkills({ ports });
	const [items, options] = (mock.picks[0] ?? []) as [
		(vscode.QuickPickItem & { skillId: string })[],
		vscode.QuickPickOptions,
	];
	assert.deepEqual(
		items.map((item) => item.skillId),
		['impeccable', 'frontend-design', 'web-design-guidelines'],
	);
	assert.deepEqual(items[0], {
		label: 'Impeccable',
		description: 'Apache-2.0',
		detail:
			'Created and maintained by Paul Bakaus · github.com/pbakaus/impeccable · Design vocabulary and review for your agent: polish, critique and audit a design.',
		skillId: 'impeccable',
	});
	assert.deepEqual(options, {
		placeHolder: 'Install a design skill (typed into a terminal, you press Enter)',
		matchOnDescription: true,
		matchOnDetail: true,
	});
	assert.deepEqual(mock.sent, [
		['npx skills add vercel-labs/agent-skills --skill web-design-guidelines', false],
	]);
});

test('a dismissed palette list opens no terminal', async () => {
	await showDesignSkills({ ports });
	assert.equal(mock.picks.length, 1);
	assert.deepEqual(mock.terminals, []);
	assert.deepEqual(logs, []);
});
