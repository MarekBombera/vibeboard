import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import { fake } from '../testing/fake';
import { chromeLoadErrorMessage, logDiskError, missingChromeAssets } from './hostFs';

const vscodeMock = vi.hoisted(() => ({
	stat: vi.fn<(uri: { path: string }) => Promise<void>>(),
	FileSystemError: class extends Error {
		constructor(readonly code: string) {
			super(code);
		}
	},
}));

vi.mock('vscode', () => ({
	Uri: {
		joinPath: (base: { path: string }, ...segments: string[]) => ({
			path: [base.path, ...segments].join('/'),
		}),
	},
	FileSystemError: vscodeMock.FileSystemError,
	workspace: { fs: { stat: vscodeMock.stat } },
}));

const extensionUri = fake<vscode.Uri>({ path: '/extension' });
const JS = 'dist/webview/chrome.js';
const CSS = 'dist/webview/chrome.css';
const notFound = (): Error => new vscodeMock.FileSystemError('FileNotFound');

const statFailing = (failures: Record<string, Error>): void => {
	vscodeMock.stat.mockImplementation((uri) => {
		const failure = failures[uri.path.replace('/extension/', '')];
		return failure === undefined ? Promise.resolve() : Promise.reject(failure);
	});
};

test('missingChromeAssets: both present → none missing', async () => {
	statFailing({});
	assert.deepEqual(await missingChromeAssets(extensionUri), []);
});

test('missingChromeAssets: chrome.js not found → only the js', async () => {
	statFailing({ [JS]: notFound() });
	assert.deepEqual(await missingChromeAssets(extensionUri), [JS]);
});

test('missingChromeAssets: both not found → js first, then css', async () => {
	statFailing({ [CSS]: notFound(), [JS]: notFound() });
	assert.deepEqual(await missingChromeAssets(extensionUri), [JS, CSS]);
});

test('missingChromeAssets: a non-not-found stat error counts as missing and still resolves', async () => {
	statFailing({ [CSS]: new Error('EACCES') });
	assert.deepEqual(await missingChromeAssets(extensionUri), [CSS]);
});

test('chromeLoadErrorMessage: exact text for js only, css only, and both', () => {
	assert.equal(
		chromeLoadErrorMessage([JS]),
		'Vibeboard could not load its panel: dist/webview/chrome.js is missing. Reinstall the extension, or run pnpm compile in a development checkout.',
	);
	assert.equal(
		chromeLoadErrorMessage([CSS]),
		'Vibeboard could not load its panel: dist/webview/chrome.css is missing. Reinstall the extension, or run pnpm compile in a development checkout.',
	);
	assert.equal(
		chromeLoadErrorMessage([JS, CSS]),
		'Vibeboard could not load its panel: dist/webview/chrome.js and dist/webview/chrome.css are missing. Reinstall the extension, or run pnpm compile in a development checkout.',
	);
});

test('logDiskError appends an Error cause’s message, and nothing for a non-Error cause', () => {
	const lines: string[] = [];
	const outputChannel = fake<vscode.OutputChannel>({
		appendLine: (line: string) => lines.push(line),
	});
	logDiskError({
		scope: 'scope',
		error: new Error('outer', { cause: new Error('inner detail') }),
		outputChannel,
	});
	logDiskError({ scope: 'scope', error: new Error('plain', { cause: 'text' }), outputChannel });
	logDiskError({
		scope: 'scope',
		error: new Error('canvas', { cause: new Error('[\n  {\n    "path": ["label"]\n  }\n]') }),
		outputChannel,
	});
	assert.match(lines[0] ?? '', /^scope: Error: outer\n[\s\S]*\n {2}cause: inner detail$/u);
	assert.doesNotMatch(lines[1] ?? '', /cause:/u);
	// A zod cause is multi-line JSON; it stays one cause line.
	assert.ok(lines[2]?.endsWith('\n  cause: [ { "path": ["label"] } ]'));
});

test('logDiskError never throws on a cause whose message getter throws', () => {
	const cause = new Error();
	Object.defineProperty(cause, 'message', {
		get: () => {
			throw new Error('getter');
		},
	});
	const outputChannel = fake<vscode.OutputChannel>({ appendLine: () => undefined });
	assert.doesNotThrow(() =>
		logDiskError({ scope: 'scope', error: new Error('outer', { cause }), outputChannel }),
	);
});
