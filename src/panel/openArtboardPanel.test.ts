import assert from 'node:assert/strict';
import { beforeEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import { emptyArtboardSnapshot } from '../host/canvasSnapshot';
import { fake } from '../testing/fake';

const panelMock = vi.hoisted(() => ({
	receive: undefined as ((message: unknown) => void) | undefined,
	viewState: undefined as (() => void) | undefined,
	posted: [] as unknown[],
	isTrusted: true,
	root: '/a' as string | undefined,
	warnings: [] as unknown[][],
	choice: undefined as string | undefined,
	clipboardError: undefined as Error | undefined,
	panelOptions: [] as unknown[],
	dispose: undefined as (() => void) | undefined,
	focused: true,
}));

vi.mock('vscode', () => ({
	ViewColumn: { One: 1, Beside: -2 },
	Uri: {
		joinPath: (base: { path?: string }, ...segments: string[]) => ({
			path: [base.path ?? '', ...segments].join('/'),
		}),
	},
	window: {
		createWebviewPanel: (...args: unknown[]) => {
			panelMock.panelOptions.push(args[3]);
			return {
				active: true,
				visible: true,
				webview: {
					html: '',
					asWebviewUri: (uri: { path: string }) => ({ toString: () => `webview:${uri.path}` }),
					postMessage: (message: unknown) => {
						panelMock.posted.push(message);
						return Promise.resolve(true);
					},
					onDidReceiveMessage: (listener: (message: unknown) => void) => {
						panelMock.receive = listener;
					},
				},
				reveal: () => {},
				onDidChangeViewState: (listener: () => void) => {
					panelMock.viewState = listener;
				},
				onDidDispose: (listener: () => void) => {
					panelMock.dispose = listener;
				},
			};
		},
		state: {
			get focused() {
				return panelMock.focused;
			},
		},
		showErrorMessage: () => Promise.resolve(undefined),
		showWarningMessage: (...args: unknown[]) => {
			panelMock.warnings.push(args);
			return Promise.resolve(panelMock.choice);
		},
	},
	workspace: {
		get isTrusted() {
			return panelMock.isTrusted;
		},
	},
	env: {
		clipboard: {
			writeText: () =>
				panelMock.clipboardError ? Promise.reject(panelMock.clipboardError) : Promise.resolve(),
		},
	},
}));
vi.mock('./artboardChromeHtml', () => ({
	buildArtboardChromeHtml: () => ({ html: '', cspNonce: 'nonce' }),
}));
vi.mock('../host/hostFs', () => ({
	missingChromeAssets: () => Promise.resolve([]),
	chromeLoadErrorMessage: () => '',
	firstWorkspaceFolder: () =>
		panelMock.root === undefined
			? undefined
			: { uri: { fsPath: panelMock.root, path: panelMock.root } },
}));

const { createPanelPorts, isArtboardPanelFocused, openArtboardPanel, setArtboardPanelHandlers } =
	await import('./openArtboardPanel');

beforeEach(() => {
	panelMock.isTrusted = true;
	panelMock.root = '/a';
	panelMock.warnings = [];
	panelMock.choice = undefined;
	panelMock.clipboardError = undefined;
	panelMock.focused = true;
});

test('each claimed chrome request type reaches exactly its own handler', () => {
	const calls: [string, unknown][] = [];
	let viewStates = 0;
	const handler =
		(name: string) =>
		(value: unknown): void => {
			calls.push([name, value]);
		};
	setArtboardPanelHandlers({
		onVisible: () => {
			calls.push(['onVisible', undefined]);
		},
		onFramePlace: handler('onFramePlace'),
		onFrameHeights: handler('onFrameHeights'),
		onFrameActivate: handler('onFrameActivate'),
		onEditRequest: handler('onEditRequest'),
		onHistoryRequest: handler('onHistoryRequest'),
		onCommentRequest: handler('onCommentRequest'),
		onPageRequest: handler('onPageRequest'),
		onFrameRequest: handler('onFrameRequest'),
		onAssetRequest: handler('onAssetRequest'),
		onReload: () => {
			calls.push(['onReload', { type: 'panel:reload' }]);
		},
		onGoTo: () => {
			calls.push(['onGoTo', { type: 'panel:go-to' }]);
		},
		onStartAction: (action) => {
			calls.push(['onStartAction', { type: 'start:action', action }]);
		},
		onClipboardRead: (requestId) => {
			calls.push(['onClipboardRead', { type: 'clipboard:read', requestId }]);
		},
		onViewState: () => {
			viewStates += 1;
		},
	});
	openArtboardPanel({ context: { extensionUri: {} } as unknown as vscode.ExtensionContext });
	// 13b: the sidebar badge hears about a new panel.
	assert.equal(viewStates, 1);
	const cases: [string, unknown][] = [
		['onFramePlace', { type: 'frame:place' }],
		['onFrameHeights', { type: 'frame:heights' }],
		// 13f2: claimed before frameRequestType, malformed or not.
		['onFrameActivate', { type: 'frame:activate' }],
		['onEditRequest', { type: 'artboard:edit' }],
		['onHistoryRequest', { type: 'artboard:history' }],
		['onCommentRequest', { type: 'comment:reply' }],
		['onPageRequest', { type: 'page:open' }],
		['onFrameRequest', { type: 'frame:restore' }],
		// Claimed before the parse: a malformed asset:read still gets its asset:loaded.
		['onAssetRequest', { type: 'asset:read' }],
		['onReload', { type: 'panel:reload' }],
		['onGoTo', { type: 'panel:go-to' }],
		['onStartAction', { type: 'start:action', action: 'tour' }],
		['onClipboardRead', { type: 'clipboard:read', requestId: 'r-1' }],
	];
	for (const [, message] of cases) {
		panelMock.receive?.(message);
	}
	// Unclaimed and ready messages reach no handler.
	panelMock.receive?.({ type: 'artboard:ready' });
	panelMock.receive?.({ type: 'unknown' });
	// A panel:reload with any other key is malformed: no handler.
	panelMock.receive?.({ type: 'panel:reload', requestId: 'r-1' });
	panelMock.receive?.({ type: 'start:action', action: 'delete' });
	panelMock.receive?.({ type: 'panel:go-to', pageId: 'page-1' });
	assert.deepEqual(calls, cases);
});

test('createPanelPorts: the delete confirm is the native modal; trust and root are read per call', async () => {
	const ports = createPanelPorts(fake<vscode.OutputChannel>({}));
	const prompt = { message: 'Delete "Home"?', detail: 'Gone.', action: 'Delete' };
	panelMock.choice = 'Delete';
	assert.equal(await ports.confirmModal(prompt), true);
	panelMock.choice = undefined;
	assert.equal(await ports.confirmModal(prompt), false);
	assert.deepEqual(panelMock.warnings, [
		['Delete "Home"?', { modal: true, detail: 'Gone.' }, 'Delete'],
		['Delete "Home"?', { modal: true, detail: 'Gone.' }, 'Delete'],
	]);

	assert.equal(ports.isTrusted(), true);
	assert.equal(ports.workspaceRoot(), '/a');
	panelMock.isTrusted = false;
	panelMock.root = undefined;
	assert.equal(ports.isTrusted(), false);
	assert.equal(ports.workspaceRoot(), undefined);
});

// Rule 02: a failed clipboard write must reject, so panelComments never marks the comment sent.
test('createPanelPorts: a rejected clipboard write rejects writeClipboard', async () => {
	const ports = createPanelPorts(fake<vscode.OutputChannel>({}));
	await ports.writeClipboard('prompt');
	panelMock.clipboardError = new Error('denied');
	await assert.rejects(ports.writeClipboard('prompt'), /denied/);
});

// 13g2: a hidden webview loses posts and reloads on show; everything waits for its artboard:ready.
test('a hidden panel holds a snapshot until the chrome posts artboard:ready again', () => {
	const panel = openArtboardPanel({
		context: { extensionUri: {} } as unknown as vscode.ExtensionContext,
	}) as { visible: boolean };
	const ports = createPanelPorts(fake<vscode.OutputChannel>({}));
	panelMock.receive?.({ type: 'artboard:ready' });
	panel.visible = false;
	panelMock.viewState?.();
	panelMock.posted = [];
	ports.postSnapshot(emptyArtboardSnapshot());
	assert.deepEqual(panelMock.posted, []);
	panel.visible = true;
	panelMock.viewState?.();
	panelMock.receive?.({ type: 'artboard:ready' });
	assert.ok(
		panelMock.posted.some((message) => (message as { type: string }).type === 'canvas:updated'),
	);
});

// 13j-D8: the tab names the open page, else just Vibeboard.
test('a posted snapshot retitles the panel tab', () => {
	const panel = openArtboardPanel({
		context: { extensionUri: {} } as unknown as vscode.ExtensionContext,
	}) as { title: string };
	const ports = createPanelPorts(fake<vscode.OutputChannel>({}));
	const pages = [
		{ id: 'page-1', title: ' Checkout ', updatedAt: null },
		{ id: 'page-2', title: '  ', updatedAt: null },
	];
	const titleFor = (pageId: string): string => {
		ports.postSnapshot({ ...emptyArtboardSnapshot(), pageId, pages });
		return panel.title;
	};
	assert.equal(titleFor('page-1'), 'Vibeboard · Checkout');
	assert.equal(titleFor(''), 'Vibeboard');
	assert.equal(titleFor('page-9'), 'Vibeboard');
	assert.equal(titleFor('page-2'), 'Vibeboard');
});

// The webview serves extension files only, never the workspace, even with a folder open: its roots
// check follows symlinks, so the host reads .vibeboard/assets/ (panelAssets.ts).
test('the panel serves only dist/webview, with a folder open', () => {
	panelMock.dispose?.();
	panelMock.panelOptions = [];
	openArtboardPanel({
		context: { extensionUri: { path: '/ext' } } as unknown as vscode.ExtensionContext,
	});
	assert.equal(panelMock.root, '/a');
	assert.deepEqual(
		(
			panelMock.panelOptions[0] as { localResourceRoots: { path: string }[] }
		).localResourceRoots.map(({ path }) => path),
		['/ext/dist/webview'],
	);
});

// F-596: the host reads the clipboard for a paste only while the panel is active and its window is
// focused; both must hold, and no panel means no read.
test('isArtboardPanelFocused needs an active panel in a focused window', () => {
	const panel = openArtboardPanel({
		context: { extensionUri: {} } as unknown as vscode.ExtensionContext,
	}) as { active: boolean };
	panel.active = true;
	assert.equal(isArtboardPanelFocused(), true);
	panel.active = false;
	assert.equal(isArtboardPanelFocused(), false);
	panel.active = true;
	panelMock.focused = false;
	assert.equal(isArtboardPanelFocused(), false);
	panelMock.focused = true;
	panelMock.dispose?.();
	assert.equal(isArtboardPanelFocused(), false);
});
