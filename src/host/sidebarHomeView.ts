import * as vscode from 'vscode';

import { VIBEBOARD_VERSION } from '../mcp/mcpIdentity';
import { buildSidebarHtml, sidebarResourceRoots } from '../panel/sidebarHtml';
import { parseSidebarAction } from '../webview/sidebar/sidebarMessages';
import type { PanelAgentStatus } from '../webview/hostMessages';
import type { ConnectAgent } from './agentConnect';
import {
	type SidebarAgentUpdates,
	type SidebarFolder,
	type SidebarStatus,
	actionCommand,
	mergeSidebarStatus,
	newlyConnectedAgents,
	panelAgentStatus,
	sidebarState,
} from './sidebarHome';
import { SIDEBAR_HOME_VIEW_ID, type SidebarPorts, mcpStatusValue } from './sidebarPages';

// Never cleared on view dispose or folder change (parity with the context keys it replaces).
let status: SidebarStatus = { agents: {} };
let ports: SidebarPorts | undefined;
let currentView: vscode.WebviewView | undefined;
let onAgentStatus: ((agentStatus: PanelAgentStatus) => void) | undefined;
// The last line handed to the panel, as JSON: an agent refresh writes the store up to three
// times (skills, rule, agents), and an unchanged line is not re-posted.
let publishedAgentStatus: string | undefined;

const currentFolder = ({ isTrusted, workspaceRoot }: SidebarPorts): SidebarFolder => {
	if (workspaceRoot() === undefined) {
		return 'none';
	}
	return isTrusted() ? 'trusted' : 'untrusted';
};

// Every post is the whole state, so a post lost to a hidden or reloading view is repaired by the
// next one or by `sidebar:ready` (12f-D7).
const postSidebarState = (): void => {
	const view = currentView;
	const current = ports;
	if (view === undefined || current === undefined) {
		return;
	}
	const state = sidebarState({
		folder: currentFolder(current),
		status,
		version: VIBEBOARD_VERSION,
	});
	void view.webview.postMessage(state).then(undefined, (error: unknown) => {
		current.log('sidebar.post', error);
	});
};

// Every store write ends here: the sidebar's whole state, then the panel's agent line (13p) from the
// same status, so the two never disagree.
const publishStatus = (): void => {
	postSidebarState();
	const current = ports;
	if (current === undefined) {
		return;
	}
	const agentStatus = panelAgentStatus({
		folder: currentFolder(current),
		status,
		editorName: vscode.env.appName,
	});
	const json = JSON.stringify(agentStatus);
	if (json !== publishedAgentStatus) {
		publishedAgentStatus = json;
		onAgentStatus?.(agentStatus);
	}
};

const handleSidebarMessage = (raw: unknown, current: SidebarPorts): void => {
	const parsed = parseSidebarAction(raw);
	if (!parsed.success) {
		current.log(
			'sidebar.message',
			new Error('Malformed sidebar message.', { cause: parsed.error }),
		);
		return;
	}
	const action = parsed.data;
	if (action.type === 'sidebar:ready') {
		postSidebarState();
		return;
	}
	const result = actionCommand(action);
	if (result === undefined) {
		current.log('sidebar.message', new Error('Unknown agent or skill in sidebar action.'));
		return;
	}
	// Fire-and-forget: each command shows its own refusals and errors.
	void vscode.commands
		.executeCommand(result.command, ...result.args)
		.then(undefined, (error: unknown) => {
			current.log('sidebar.action', error);
		});
};

/** Records the MCP registration result and posts the new state. */
export const setSidebarMcpStatus = ({ mcpAvailable }: { mcpAvailable: boolean }): void => {
	status = { ...status, mcp: mcpStatusValue(mcpAvailable) };
	publishStatus();
};

/**
 * Merges agent entry and CLI reads (per field) and posts the new state. Returns the started agents
 * this update connected (13a restart hint), judged against the status before the merge.
 */
export const setSidebarAgents = (
	updates: SidebarAgentUpdates,
	connectStarted: ReadonlySet<ConnectAgent> = new Set(),
): ConnectAgent[] => {
	const connected = newlyConnectedAgents({ status, updates, connectStarted });
	status = mergeSidebarStatus(status, updates);
	publishStatus();
	return connected;
};

/** Records the agent rule's Found / Not found and posts the new state. */
export const setSidebarAgentRule = (agentRule: NonNullable<SidebarStatus['agentRule']>): void => {
	status = { ...status, agentRule };
	publishStatus();
};

/** Records which design skills are installed and posts the new state. */
export const setSidebarInstalledSkills = (installedSkills: readonly string[]): void => {
	status = { ...status, installedSkills };
	publishStatus();
};

// No retainContextWhenHidden: a reload ends with `sidebar:ready`, which re-posts the state.
export const registerSidebarHome = ({
	context,
	ports: sidebarPorts,
	onVisible,
	onAgentStatus: publishAgentStatus,
}: {
	context: vscode.ExtensionContext;
	ports: SidebarPorts;
	onVisible: () => void;
	onAgentStatus: (agentStatus: PanelAgentStatus) => void;
}): void => {
	ports = sidebarPorts;
	onAgentStatus = publishAgentStatus;
	publishedAgentStatus = undefined;
	const provider: vscode.WebviewViewProvider = {
		resolveWebviewView: (view) => {
			const { extensionUri } = context;
			view.webview.options = {
				enableScripts: true,
				localResourceRoots: sidebarResourceRoots(extensionUri),
			};
			const listeners = [
				view.webview.onDidReceiveMessage((message: unknown) => {
					handleSidebarMessage(message, sidebarPorts);
				}),
				view.onDidChangeVisibility(() => {
					if (view.visible) {
						onVisible();
					}
				}),
			];
			view.webview.html = buildSidebarHtml({ webview: view.webview, extensionUri });
			currentView = view;
			onVisible();
			view.onDidDispose(() => {
				for (const listener of listeners) {
					listener.dispose();
				}
				if (currentView === view) {
					currentView = undefined;
				}
			});
		},
	};
	context.subscriptions.push(
		vscode.window.registerWebviewViewProvider(SIDEBAR_HOME_VIEW_ID, provider),
		{
			dispose: () => {
				if (ports === sidebarPorts) {
					ports = undefined;
					onAgentStatus = undefined;
				}
			},
		},
	);
};
