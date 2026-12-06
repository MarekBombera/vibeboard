import assert from 'node:assert/strict';
import { beforeEach, test, vi } from 'vite-plus/test';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';
import { STARTER_PROMPT } from '../webview/firstRun';

const shown = vi.hoisted(() => ({ info: [] as string[], error: [] as string[] }));

vi.mock('vscode', () => ({
	window: {
		showInformationMessage: (message: string) => {
			shown.info.push(message);
			return Promise.resolve(undefined);
		},
		showErrorMessage: (message: string) => {
			shown.error.push(message);
			return Promise.resolve(undefined);
		},
	},
}));

const { copyStarterPrompt } = await import('./copyStarterPrompt');

beforeEach(() => {
	shown.info = [];
	shown.error = [];
});

test('copies the starter prompt and says so once', async () => {
	const writeClipboard = vi.fn(() => Promise.resolve());
	const log = vi.fn();
	await copyStarterPrompt(fake<PanelPorts>({ writeClipboard, log }));
	assert.deepEqual(writeClipboard.mock.calls, [[STARTER_PROMPT]]);
	assert.deepEqual(shown.info, ["Vibeboard prompt copied. Paste it into your agent's chat."]);
	assert.deepEqual(shown.error, []);
	assert.equal(log.mock.calls.length, 0);
});

test('a failed clipboard write logs and shows the error line, no info line', async () => {
	const failure = new Error('no clipboard');
	const log = vi.fn();
	await copyStarterPrompt(fake<PanelPorts>({ writeClipboard: () => Promise.reject(failure), log }));
	assert.deepEqual(log.mock.calls, [['commands.copyStarterPrompt', failure]]);
	assert.deepEqual(shown.error, [
		'Vibeboard could not copy the prompt. Check the Output panel: Vibeboard.',
	]);
	assert.deepEqual(shown.info, []);
});
