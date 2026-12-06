import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';

import type { CanvasSnapshot } from './canvasSnapshot';
import { emptyArtboardSnapshot } from './canvasSnapshot';
import { refreshPanel } from './refreshPanel';
import type { PanelPorts } from '../panel/openArtboardPanel';

// The shipped loaders never reject, so this one is mocked: the first read rejects late, after a
// newer reload refresh started.
const reads = vi.hoisted(() => ({ next: [] as (() => Promise<unknown>)[] }));
vi.mock('./artboardDisk', () => ({
	readActiveArtboardFromDisk: () => reads.next.shift()?.() ?? Promise.resolve(undefined),
	initAndLoadArtboard: () => Promise.resolve(undefined),
}));
vi.mock('./panelComments', () => ({ postPanelComments: () => Promise.resolve() }));

test('a superseded refresh that fails never cancels the reload a newer refresh holds', async () => {
	const snapshot = emptyArtboardSnapshot();
	const posts: unknown[][] = [];
	const ports = {
		isTrusted: () => true,
		workspaceRoot: () => '/w',
		log: vi.fn(),
		postAnswer: vi.fn(),
		postSnapshot: (...args: [CanvasSnapshot, { reload?: true }?]) => {
			posts.push(args);
		},
		postComments: vi.fn(),
		writeClipboard: vi.fn(() => Promise.resolve()),
		confirmModal: vi.fn(() => Promise.resolve(true)),
	} satisfies PanelPorts;
	let failOlder: (error: Error) => void = () => {};
	let finishNewer: (value: CanvasSnapshot) => void = () => {};
	reads.next.push(
		() =>
			new Promise((_resolve, reject) => {
				failOlder = reject;
			}),
		() =>
			new Promise((resolve) => {
				finishNewer = resolve;
			}),
	);
	const older = refreshPanel({ ports });
	const newer = refreshPanel({ ports, reload: true });
	failOlder(new Error('read failed'));
	await older;
	finishNewer(snapshot);
	await newer;
	assert.deepEqual(posts, [[{ ...snapshot, errorMessage: undefined }, { reload: true }]]);
});
