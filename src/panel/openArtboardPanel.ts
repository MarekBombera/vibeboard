import * as vscode from 'vscode';

import type { CanvasSnapshot } from '../host/canvasSnapshot';
import {
	commentRequestType,
	frameRequestType,
	isArtboardEditAttempt,
	isArtboardHistoryAttempt,
	isFrameActivateAttempt,
	isFrameHeightsAttempt,
	isFramePlaceAttempt,
	pageRequestType,
	parseChromeMessage,
} from '../host/chromeMessages';
import { ASSETS_DIR, VIBEBOARD_DIR } from '../disk/layout';
import { clearEditHistories, historyFlags, keepUnchangedHistories } from '../host/editHistory';
import {
	chromeLoadErrorMessage,
	firstWorkspaceFolder,
	logDiskError,
	missingChromeAssets,
} from '../host/hostFs';
import { type PanelAnswer, createPanelOutbox } from '../host/panelOutbox';
import type {
	CommentsUpdatedMessage,
	FrameActionMessage,
	PanelAgentStatus,
	PanelCommand,
	RevealFrameMessage,
	StartAction,
} from '../webview/hostMessages';
import { buildArtboardChromeHtml } from './artboardChromeHtml';

const ARTBOARD_VIEW_TYPE = 'vibeboard.artboard' as const;

let currentPanel: vscode.WebviewPanel | undefined;
// Each request handler gets every attempt raw, valid or not, and owns its one answer.
type ArtboardPanelHandlers = {
	onVisible: () => void;
	// On create, every view-state change and dispose (13b: the sidebar badge follows visibility).
	onViewState: () => void;
	onFramePlace: (value: unknown) => void;
	onFrameHeights: (value: unknown) => void;
	onFrameActivate: (value: unknown) => void;
	onEditRequest: (value: unknown) => void;
	onHistoryRequest: (value: unknown) => void;
	onCommentRequest: (value: unknown) => void;
	onPageRequest: (value: unknown) => void;
	onFrameRequest: (value: unknown) => void;
	// panel:reload, Reload from disk in the chrome: not a request, no answer.
	onReload: () => void;
	// panel:go-to, G in the chrome (13g2): runs Go to, no answer.
	onGoTo: () => void;
	// start:action, an empty-state button (13p): runs one command, no answer.
	onStartAction: (action: StartAction) => void;
};

let handlers: ArtboardPanelHandlers | undefined;
let chromeCspNonce = '';
// The panel's asset folder as a webview URI ending in '/' (assetUrls.ts); null with no folder.
let assetsBase: string | null = null;

const outbox = createPanelOutbox({
	post: (message) => {
		void currentPanel?.webview.postMessage(message);
	},
	readCspNonce: () => chromeCspNonce,
	readAssetsBase: () => assetsBase,
	readHistoryFlags: historyFlags,
	keepUnchangedHistories,
});

export const hasCurrentArtboardPanel = (): boolean => currentPanel !== undefined;

// Shown in its group, in any window.
export const isArtboardPanelVisible = (): boolean => currentPanel?.visible === true;

export const setArtboardPanelHandlers = (next: ArtboardPanelHandlers): void => {
	handlers = next;
};

export const postUiStatusToPanel = (partial: {
	mcpAvailable?: boolean;
	handoffStale?: boolean;
	agentStatus?: PanelAgentStatus;
}): void => {
	outbox.postUiStatus(partial);
};

// 13l: the frame title menu's Rename / Delete; dropped unless the chrome is ready.
export const postFrameActionToPanel = (message: FrameActionMessage): void => {
	outbox.postAnswer(message);
};

// 13g2: a palette panel command; dropped unless the chrome is ready (never held or replayed).
export const postPanelCommandToPanel = (command: PanelCommand): void => {
	outbox.postAnswer({ type: 'panel:command', command });
};

// 13g2: Go to's frame jump; held until the chrome is ready, then sent once after the view.
export const postRevealFrameToPanel = (message: RevealFrameMessage): void => {
	outbox.postRevealFrame(message);
};

// Every vscode-backed effect a host request or refresh handler uses. Built once in activate; trust
// and the root are getters, read at call time (a trust grant or folder change lands mid-session).
export type PanelPorts = {
	isTrusted: () => boolean;
	workspaceRoot: () => string | undefined;
	log: (scope: string, error: unknown) => void;
	postAnswer: (answer: PanelAnswer) => void;
	postSnapshot: (snapshot: CanvasSnapshot, options?: { reload?: true }) => void;
	postComments: (comments: Omit<CommentsUpdatedMessage, 'type'>) => void;
	writeClipboard: (text: string) => Promise<void>;
	// The native modal; true only when the user picks action.
	confirmModal: (prompt: { message: string; detail: string; action: string }) => Promise<boolean>;
};

// 13j-D8: the tab names the open page; plain text (VS Code renders no markup in a tab title).
const panelTitle = ({ pageId, pages }: Pick<CanvasSnapshot, 'pageId' | 'pages'>): string => {
	const title = pages.find((page) => page.id === pageId)?.title.trim() ?? '';
	return title === '' ? 'Vibeboard' : `Vibeboard · ${title}`;
};

export const createPanelPorts = (outputChannel: vscode.OutputChannel): PanelPorts => ({
	isTrusted: () => vscode.workspace.isTrusted,
	workspaceRoot: () => firstWorkspaceFolder()?.uri.fsPath,
	log: (scope, error) => {
		logDiskError({ scope, error, outputChannel });
	},
	postAnswer: (answer) => {
		outbox.postAnswer(answer);
	},
	postSnapshot: (snapshot, options) => {
		if (currentPanel !== undefined) {
			currentPanel.title = panelTitle(snapshot);
		}
		outbox.postSnapshot(snapshot, options);
	},
	postComments: (comments) => {
		outbox.postComments(comments);
	},
	writeClipboard: async (text) => {
		await vscode.env.clipboard.writeText(text);
	},
	confirmModal: async ({ message, detail, action }) =>
		(await vscode.window.showWarningMessage(message, { modal: true, detail }, action)) === action,
});

export type OpenArtboardPanelArgs = {
	context: vscode.ExtensionContext;
	preserveFocus?: boolean;
};

export const openArtboardPanel = ({
	context,
	preserveFocus: preserveFocusFlag,
}: OpenArtboardPanelArgs): vscode.WebviewPanel => {
	const preserveFocus = preserveFocusFlag === true;
	if (currentPanel) {
		currentPanel.reveal(undefined, preserveFocus);
		return currentPanel;
	}

	const showOptions = preserveFocus
		? { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }
		: vscode.ViewColumn.One;
	// The one workspace path the webview may serve: the chrome fetches assets from it for the frames.
	// ponytail: localResourceRoots is fixed at creation, so a folder change while the panel is open
	// keeps the old root until it reopens (upgrade: reassign panel.webview.options on
	// onDidChangeWorkspaceFolders); and the roots check is path-based, so a symlink inside assets/
	// that points elsewhere is served.
	const folder = firstWorkspaceFolder();
	const assetsRoot =
		folder === undefined ? undefined : vscode.Uri.joinPath(folder.uri, VIBEBOARD_DIR, ASSETS_DIR);
	const panel = vscode.window.createWebviewPanel(ARTBOARD_VIEW_TYPE, 'Vibeboard', showOptions, {
		enableScripts: true,
		localResourceRoots: [
			vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview'),
			...(assetsRoot === undefined ? [] : [assetsRoot]),
		],
	});
	assetsBase =
		assetsRoot === undefined ? null : `${panel.webview.asWebviewUri(assetsRoot).toString()}/`;
	panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'logo.svg');
	const chrome = buildArtboardChromeHtml({
		webview: panel.webview,
		extensionUri: context.extensionUri,
	});
	chromeCspNonce = chrome.cspNonce;
	panel.webview.html = chrome.html;
	void missingChromeAssets(context.extensionUri).then((missing) => {
		if (missing.length > 0) {
			void vscode.window.showErrorMessage(chromeLoadErrorMessage(missing));
		}
	});
	panel.webview.onDidReceiveMessage((message: unknown) => {
		if (isFramePlaceAttempt(message)) {
			handlers?.onFramePlace(message);
			return;
		}
		if (isFrameHeightsAttempt(message)) {
			handlers?.onFrameHeights(message);
			return;
		}
		if (isFrameActivateAttempt(message)) {
			handlers?.onFrameActivate(message);
			return;
		}
		if (isArtboardHistoryAttempt(message)) {
			handlers?.onHistoryRequest(message);
			return;
		}
		if (isArtboardEditAttempt(message)) {
			handlers?.onEditRequest(message);
			return;
		}
		if (commentRequestType(message) !== undefined) {
			handlers?.onCommentRequest(message);
			return;
		}
		if (pageRequestType(message) !== undefined) {
			handlers?.onPageRequest(message);
			return;
		}
		if (frameRequestType(message) !== undefined) {
			handlers?.onFrameRequest(message);
			return;
		}
		const parsed = parseChromeMessage(message);
		if (!parsed.success) {
			return;
		}
		if (parsed.data.type === 'panel:reload') {
			handlers?.onReload();
		} else if (parsed.data.type === 'panel:go-to') {
			handlers?.onGoTo();
		} else if (parsed.data.type === 'start:action') {
			handlers?.onStartAction(parsed.data.action);
		} else if (parsed.data.type === 'artboard:ready') {
			outbox.markReady();
		}
	});
	let wasVisible = panel.visible;
	panel.onDidChangeViewState(() => {
		handlers?.onViewState();
		if (!panel.visible) {
			outbox.markHidden();
		}
		const becameVisible = panel.visible && !wasVisible;
		wasVisible = panel.visible;
		if (!becameVisible) {
			return;
		}
		handlers?.onVisible();
	});
	panel.onDidDispose(() => {
		currentPanel = undefined;
		handlers?.onViewState();
		outbox.reset();
		// Undo history lives for the panel session only.
		clearEditHistories();
	});
	currentPanel = panel;
	handlers?.onViewState();
	return panel;
};
