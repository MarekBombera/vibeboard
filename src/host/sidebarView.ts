import * as vscode from 'vscode';

import {
	type SidebarPageRow,
	MCP_STATUS_CONTEXT_KEY,
	SIDEBAR_HOME_VIEW_ID,
	SIDEBAR_PAGES_VIEW_ID,
	mcpStatusValue,
	readSidebarPages,
} from './sidebarPages';
import { OPEN_PAGE_COMMAND } from '../commands/commandIds';
import type { PanelPorts } from '../panel/openArtboardPanel';

let pagesChanged: vscode.EventEmitter<void> | undefined;

const toTreeItem = (row: SidebarPageRow): vscode.TreeItem => {
	if (row.kind === 'error') {
		const item = new vscode.TreeItem(row.message, vscode.TreeItemCollapsibleState.None);
		// Page ids are page-<n>, so this never collides.
		item.id = 'error';
		return item;
	}
	// TreeItem.label is plain text, so a user's page title renders as is.
	const item = new vscode.TreeItem(row.title, vscode.TreeItemCollapsibleState.None);
	// The page id keeps keyboard focus and selection on the same row across refreshes.
	item.id = row.pageId;
	item.tooltip = row.title;
	if (row.open) {
		item.description = 'open';
	}
	item.command = { command: OPEN_PAGE_COMMAND, title: 'Open Page', arguments: [row.pageId] };
	return item;
};

// Both views are native (D14: no webview in the sidebar); the home view is welcome content only.
export const registerSidebar = ({
	context,
	ports,
	onHomeVisible,
}: {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
	onHomeVisible: () => void;
}): void => {
	const emitter = new vscode.EventEmitter<void>();
	pagesChanged = emitter;
	const homeView = vscode.window.createTreeView(SIDEBAR_HOME_VIEW_ID, {
		treeDataProvider: {
			getTreeItem: (item: vscode.TreeItem) => item,
			getChildren: () => [],
		},
	});
	const pagesView = vscode.window.createTreeView(SIDEBAR_PAGES_VIEW_ID, {
		treeDataProvider: {
			onDidChangeTreeData: emitter.event,
			getTreeItem: (row: SidebarPageRow) => toTreeItem(row),
			getChildren: () => readSidebarPages({ ports }),
		},
	});
	context.subscriptions.push(
		homeView.onDidChangeVisibility(({ visible }) => {
			if (visible) {
				onHomeVisible();
			}
		}),
		homeView,
		pagesView,
		emitter,
		{
			dispose: () => {
				if (pagesChanged === emitter) {
					pagesChanged = undefined;
				}
			},
		},
	);
};

export const refreshSidebarPages = (): void => {
	pagesChanged?.fire();
};

export const setSidebarMcpStatus = ({
	mcpAvailable,
	ports,
}: {
	mcpAvailable: boolean;
	ports: Pick<PanelPorts, 'log'>;
}): void => {
	void vscode.commands
		.executeCommand('setContext', MCP_STATUS_CONTEXT_KEY, mcpStatusValue(mcpAvailable))
		.then(undefined, (error: unknown) => {
			ports.log('sidebar.mcpStatus', error);
		});
};
