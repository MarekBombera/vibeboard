import assert from 'node:assert/strict';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { fake } from '../testing/fake';

type ViewStateListener = (event: { webviewPanel: { active: boolean } }) => void;

const openMock = vi.hoisted(() => ({
	calls: [] as string[],
	folder: true,
	moveError: undefined as Error | undefined,
	holdMove: false,
	releaseMove: undefined as (() => void) | undefined,
	holdError: false,
	panelActive: true,
	viewStateListeners: [] as ViewStateListener[],
}));

vi.mock('vscode', () => ({
	commands: {
		executeCommand: (command: string) => {
			openMock.calls.push(command);
			if (openMock.moveError) {
				return Promise.reject(openMock.moveError);
			}
			if (openMock.holdMove) {
				return new Promise<void>((resolve) => {
					openMock.releaseMove = resolve;
				});
			}
			return Promise.resolve();
		},
	},
	window: {
		showErrorMessage: () => {
			openMock.calls.push('error');
			// A non-modal error resolves only when the user closes it.
			return openMock.holdError ? new Promise(() => {}) : Promise.resolve();
		},
	},
}));
vi.mock('./hostFs', () => ({
	NO_FOLDER_MESSAGE: 'no folder',
	firstWorkspaceFolder: () => (openMock.folder ? {} : undefined),
}));
vi.mock('./refreshPanel', () => ({
	refreshPanel: () => {
		openMock.calls.push('refresh');
		return Promise.resolve();
	},
}));
vi.mock('./watchArtboardDisk', () => ({
	ensureArtboardWatcher: () => {
		openMock.calls.push('watcher');
	},
}));
vi.mock('../panel/openArtboardPanel', () => ({
	openArtboardPanel: () => {
		openMock.calls.push('panel');
		return {
			active: openMock.panelActive,
			onDidChangeViewState: (listener: ViewStateListener) => {
				openMock.viewStateListeners.push(listener);
				return {
					dispose: () => {
						openMock.viewStateListeners = openMock.viewStateListeners.filter(
							(known) => known !== listener,
						);
					},
				};
			},
		};
	},
}));

const { handleOpenArtboard } = await import('./handleOpenArtboard');

const MOVE = 'workbench.action.moveEditorToNewWindow';
const OPENED = ['refresh', 'panel', 'watcher'];
const context = fake<vscode.ExtensionContext>({});
const log = vi.fn<PanelPorts['log']>();
const ports = fake<PanelPorts>({ log });

beforeEach(() => {
	openMock.calls = [];
	openMock.folder = true;
	openMock.moveError = undefined;
	openMock.holdMove = false;
	openMock.releaseMove = undefined;
	openMock.holdError = false;
	openMock.panelActive = true;
	openMock.viewStateListeners = [];
	log.mockClear();
});

afterEach(() => {
	vi.useRealTimers();
});

test('newWindow: refresh, panel, watcher, then one move', async () => {
	await handleOpenArtboard({ context, ports, newWindow: true });
	assert.deepEqual(openMock.calls, [...OPENED, MOVE]);
});

test('without newWindow the panel never moves', async () => {
	await handleOpenArtboard({ context, ports });
	assert.deepEqual(openMock.calls, OPENED);
});

test('no folder: the error and the panel, no move, and no guard held while the error is open', async () => {
	openMock.folder = false;
	openMock.holdError = true;
	void handleOpenArtboard({ context, ports, newWindow: true });
	void handleOpenArtboard({ context, ports, newWindow: true });
	await vi.waitFor(() => assert.deepEqual(openMock.calls, ['error', 'error']));
	openMock.holdError = false;
	openMock.calls = [];
	await handleOpenArtboard({ context, ports, newWindow: true });
	assert.deepEqual(openMock.calls, ['error', 'panel']);
});

test('a rejected move is logged and the call resolves', async () => {
	const error = new Error('no such command');
	openMock.moveError = error;
	await handleOpenArtboard({ context, ports, newWindow: true });
	assert.deepEqual(log.mock.calls, [['panel.newWindow', error]]);
	// The guard is released: the next press moves again.
	openMock.moveError = undefined;
	openMock.calls = [];
	await handleOpenArtboard({ context, ports, newWindow: true });
	assert.deepEqual(openMock.calls, [...OPENED, MOVE]);
});

test('while a move is pending, a second newWindow press is logged and dropped, plain Open still runs', async () => {
	openMock.holdMove = true;
	const first = handleOpenArtboard({ context, ports, newWindow: true });
	await vi.waitFor(() => assert.ok(openMock.releaseMove));
	// Later moves settle, so a missing guard fails the calls assertion instead of hanging.
	openMock.holdMove = false;
	await handleOpenArtboard({ context, ports, newWindow: true });
	assert.deepEqual(openMock.calls, [...OPENED, MOVE]);
	assert.deepEqual(
		log.mock.calls.map(([scope]) => scope),
		['panel.newWindow'],
	);
	await handleOpenArtboard({ context, ports });
	assert.deepEqual(openMock.calls, [...OPENED, MOVE, ...OPENED]);
	openMock.releaseMove?.();
	await first;
});

test('an inactive panel moves only once it reports active', async () => {
	openMock.panelActive = false;
	const pending = handleOpenArtboard({ context, ports, newWindow: true });
	await vi.waitFor(() => assert.equal(openMock.viewStateListeners.length, 1));
	assert.deepEqual(openMock.calls, OPENED);
	for (const listener of openMock.viewStateListeners) {
		listener({ webviewPanel: { active: false } });
	}
	assert.deepEqual(openMock.calls, OPENED);
	for (const listener of openMock.viewStateListeners) {
		listener({ webviewPanel: { active: true } });
	}
	await pending;
	assert.deepEqual(openMock.calls, [...OPENED, MOVE]);
	assert.equal(openMock.viewStateListeners.length, 0);
});

test('a panel that never becomes active is not moved: logged after 1 s', async () => {
	vi.useFakeTimers();
	openMock.panelActive = false;
	const pending = handleOpenArtboard({ context, ports, newWindow: true });
	await vi.advanceTimersByTimeAsync(999);
	assert.equal(log.mock.calls.length, 0);
	await vi.advanceTimersByTimeAsync(1);
	await pending;
	assert.deepEqual(openMock.calls, OPENED);
	assert.deepEqual(
		log.mock.calls.map(([scope]) => scope),
		['panel.newWindow'],
	);
	assert.equal(openMock.viewStateListeners.length, 0);
});
