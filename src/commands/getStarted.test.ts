import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

const mock = vi.hoisted(() => ({
	commands: [] as unknown[][],
	commandError: undefined as Error | undefined,
	opened: [] as string[],
	openResult: true as boolean | Error,
	errors: [] as string[],
}));

vi.mock('vscode', () => ({
	commands: {
		executeCommand: (...args: unknown[]) => {
			mock.commands.push(args);
			return mock.commandError ? Promise.reject(mock.commandError) : Promise.resolve();
		},
	},
	env: {
		openExternal: (uri: { value: string }) => {
			mock.opened.push(uri.value);
			return mock.openResult instanceof Error
				? Promise.reject(mock.openResult)
				: Promise.resolve(mock.openResult);
		},
	},
	Uri: { parse: (value: string) => ({ value }) },
	window: {
		showErrorMessage: (message: string) => {
			mock.errors.push(message);
			return Promise.resolve(undefined);
		},
	},
}));

const { getStarted } = await import('./getStarted');

const ERROR = 'Vibeboard could not open the tutorial. Check the Output panel: Vibeboard.';
let logs: string[] = [];

const run = (packageJSON: unknown = { homepage: 'https://example.test/vb' }): Promise<void> =>
	getStarted({
		context: fake<vscode.ExtensionContext>({
			extension: fake<vscode.Extension<unknown>>({ id: 'bombic.vibeboard', packageJSON }),
		}),
		ports: fake<PanelPorts>({
			log: (scope) => {
				logs.push(scope);
			},
		}),
	});

beforeEach(() => {
	mock.commands = [];
	mock.commandError = undefined;
	mock.opened = [];
	mock.openResult = true;
	mock.errors = [];
	logs = [];
});

test('opens the walkthrough and nothing external', async () => {
	await run();
	assert.deepEqual(mock.commands, [
		['workbench.action.openWalkthrough', 'bombic.vibeboard#getStarted', false],
	]);
	assert.deepEqual(mock.opened, []);
	assert.deepEqual(mock.errors, []);
});

test('no walkthrough command: logs and opens the README Quick start once', async () => {
	mock.commandError = new Error('command not found');
	await run();
	assert.deepEqual(logs, ['commands.getStarted']);
	assert.deepEqual(mock.opened, ['https://example.test/vb#quick-start']);
	assert.deepEqual(mock.errors, []);
});

test('a missing homepage, a declined or a failed open each log and show the error once', async () => {
	mock.commandError = new Error('command not found');
	for (const setup of [
		() => run({}),
		() => {
			mock.openResult = false;
			return run();
		},
		() => {
			mock.openResult = new Error('denied');
			return run();
		},
	]) {
		logs = [];
		mock.errors = [];
		await setup();
		assert.deepEqual(logs, ['commands.getStarted', 'commands.getStarted']);
		assert.deepEqual(mock.errors, [ERROR]);
	}
});

type Manifest = {
	contributes: {
		commands: { command: string }[];
		menus: { commandPalette: { command: string; when: string }[] };
		walkthroughs: {
			id: string;
			steps: { id: string; description: string; media: { svg?: string; image?: string } }[];
		}[];
	};
};

test('package.json: the walkthrough, its links and its commands', () => {
	const { contributes } = JSON.parse(
		readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
	) as Manifest;
	assert.equal(contributes.walkthroughs.length, 1);
	const [walkthrough] = contributes.walkthroughs;
	assert.equal(walkthrough?.id, 'getStarted');
	assert.deepEqual(
		walkthrough?.steps.map((step) => step.id),
		['open', 'connect', 'design', 'comment', 'edit', 'handoff'],
	);
	const contributed = new Set(contributes.commands.map((entry) => entry.command));
	for (const step of walkthrough?.steps ?? []) {
		for (const [, command] of step.description.matchAll(/\(command:([\w.]+)\)/g)) {
			assert.ok(
				command === 'vibeboard.home.focus' || contributed.has(command ?? ''),
				`${step.id}: ${command}`,
			);
		}
		const media = step.media.svg ?? step.media.image ?? '';
		assert.ok(existsSync(join(process.cwd(), media)), `${step.id}: ${media}`);
	}
	const hidden = new Set(contributes.menus.commandPalette.map((entry) => entry.command));
	for (const command of ['vibeboard.getStarted', 'vibeboard.copyStarterPrompt']) {
		assert.ok(contributed.has(command), command);
		assert.ok(!hidden.has(command), command);
	}
});
