import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

import { answerAssetRequest } from './panelAssets';
import { readAsset } from '../disk/assets';
import type { PanelPorts } from '../panel/openArtboardPanel';
import { parseHostMessage } from '../webview/hostMessageGuard';

vi.mock('../disk/assets', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../disk/assets')>();
	return { ...actual, readAsset: vi.fn(actual.readAsset) };
});

const makePorts = (root: string | undefined, trusted = true) =>
	({
		isTrusted: () => trusted,
		workspaceRoot: () => root,
		log: vi.fn((_scope: string, _error: unknown) => {}),
		postAnswer: vi.fn((answer: { type: string }) => {
			assert.deepEqual(parseHostMessage(answer), answer);
		}),
		postSnapshot: vi.fn(() => {}),
		postComments: vi.fn(() => {}),
		writeClipboard: vi.fn(() => Promise.resolve()),
		confirmModal: vi.fn(() => Promise.resolve(false)),
	}) satisfies PanelPorts;

let root = '';

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'vibeboard-panelAssets-'));
	await mkdir(join(root, '.vibeboard', 'assets'), { recursive: true });
	await writeFile(join(root, '.vibeboard', 'assets', 'hero.png'), 'png');
});

afterEach(async () => {
	vi.mocked(readAsset).mockClear();
	await rm(root, { recursive: true, force: true });
});

const request = (name: unknown = 'hero.png') => ({ type: 'asset:read', requestId: 'r-1', name });

const answers = (ports: ReturnType<typeof makePorts>): unknown[] =>
	ports.postAnswer.mock.calls.map(([answer]) => answer);

test('answers the asset as a data: URL', async () => {
	const ports = makePorts(root);
	await answerAssetRequest({ value: request(), ports });
	assert.deepEqual(answers(ports), [
		{ type: 'asset:loaded', requestId: 'r-1', dataUrl: 'data:image/png;base64,cG5n' },
	]);
	assert.equal(ports.log.mock.calls.length, 0);
});

test('every failure is one null answer and one panel.asset log, never a ui:error', async () => {
	vi.mocked(readAsset).mockRejectedValueOnce(new Error('broken invariant'));
	const cases: [ReturnType<typeof makePorts>, unknown][] = [
		// The mocked rejection: a readAsset that throws despite its contract.
		[makePorts(root), request()],
		[makePorts(root, false), request()],
		[makePorts(undefined), request()],
		[makePorts(root), request(42)],
		[makePorts(root), { ...request(), extra: true }],
		[makePorts(root), request('../outside.png')],
		[makePorts(root), request('missing.png')],
	];
	for (const [ports, value] of cases) {
		await answerAssetRequest({ value, ports });
		assert.deepEqual(answers(ports), [{ type: 'asset:loaded', requestId: 'r-1', dataUrl: null }]);
		assert.deepEqual(
			ports.log.mock.calls.map(([scope]) => scope),
			['panel.asset'],
		);
	}
});

test('no usable requestId: logged, never answered', async () => {
	const ports = makePorts(root);
	await answerAssetRequest({ value: { type: 'asset:read', name: 'hero.png' }, ports });
	assert.equal(ports.postAnswer.mock.calls.length, 0);
	assert.equal(ports.log.mock.calls.length, 1);
});

test('a read that never ends answers null after 30 s, and the queue moves on', async () => {
	vi.useFakeTimers();
	try {
		vi.mocked(readAsset).mockImplementationOnce(async () => new Promise(() => {}));
		const ports = makePorts(root);
		const first = answerAssetRequest({ value: request(), ports });
		const second = answerAssetRequest({ value: { ...request(), requestId: 'r-2' }, ports });
		await vi.advanceTimersByTimeAsync(30_000);
		await Promise.all([first, second]);
		assert.deepEqual(answers(ports), [
			{ type: 'asset:loaded', requestId: 'r-1', dataUrl: null },
			{ type: 'asset:loaded', requestId: 'r-2', dataUrl: 'data:image/png;base64,cG5n' },
		]);
		assert.deepEqual(
			ports.log.mock.calls.map(([scope]) => scope),
			['panel.asset'],
		);
		// The abandoned read is told to stop.
		assert.equal(vi.mocked(readAsset).mock.calls[0]?.[0].signal?.aborted, true);
	} finally {
		vi.useRealTimers();
	}
});

test('reads one asset at a time', async () => {
	let finishFirst = (): void => {};
	vi.mocked(readAsset).mockImplementationOnce(
		async () =>
			new Promise((resolve) => {
				finishFirst = () => {
					resolve({ dataUrl: 'data:image/png;base64,MQ==' });
				};
			}),
	);
	const ports = makePorts(root);
	const first = answerAssetRequest({ value: request(), ports });
	const second = answerAssetRequest({ value: { ...request(), requestId: 'r-2' }, ports });
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.equal(vi.mocked(readAsset).mock.calls.length, 1);
	finishFirst();
	await Promise.all([first, second]);
	assert.equal(vi.mocked(readAsset).mock.calls.length, 2);
	assert.deepEqual(
		answers(ports).map((answer) => (answer as { requestId: string }).requestId),
		['r-1', 'r-2'],
	);
});

test('a post that throws is not answered a second time', async () => {
	const ports = makePorts(root);
	ports.postAnswer.mockImplementationOnce(() => {
		throw new Error('webview gone');
	});
	await answerAssetRequest({ value: request(), ports });
	assert.equal(ports.postAnswer.mock.calls.length, 1);
	assert.equal(ports.log.mock.calls.length, 1);
});

test('a post that throws on a refusal is logged, not posted again, and never rejects', async () => {
	const ports = makePorts(root, false);
	ports.postAnswer.mockImplementationOnce(() => {
		throw new Error('webview gone');
	});
	await answerAssetRequest({ value: request(), ports });
	assert.equal(ports.postAnswer.mock.calls.length, 1);
	assert.equal(ports.log.mock.calls.length, 2);
});

test('a refused name is logged once, and answered every time', async () => {
	const ports = makePorts(root);
	await answerAssetRequest({ value: request('logged-once.png'), ports });
	await answerAssetRequest({ value: request('logged-once.png'), ports });
	assert.deepEqual(answers(ports), [
		{ type: 'asset:loaded', requestId: 'r-1', dataUrl: null },
		{ type: 'asset:loaded', requestId: 'r-1', dataUrl: null },
	]);
	assert.equal(ports.log.mock.calls.length, 1);
});
