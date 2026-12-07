import * as vscode from 'vscode';

import {
	type SidebarPageRow,
	SIDEBAR_PAGES_VIEW_ID,
	nextPagesSeen,
	pagesBadge,
	readSidebarPages,
	unseenSidebarPages,
} from './sidebarPages';
import { OPEN_PAGE_COMMAND } from '../commands/commandIds';
import { isArtboardPanelVisible, type PanelPorts } from '../panel/openArtboardPanel';
import type { SeenPages } from '../webview/agentWork';

let pagesChanged: vscode.EventEmitter<void> | undefined;
let pagesView: vscode.TreeView<SidebarPageRow> | undefined;
let sidebarPorts: PanelPorts | undefined;
// 13b badge state: what the panel has shown, and the last read's rows (undefined before one).
let seen: SeenPages | undefined;
// The folder `seen` belongs to: another folder starts a new baseline.
let seenRoot: string | undefined;
let rows: SidebarPageRow[] | undefined;
let unseen: ReadonlySet<string> = new Set();
// Last started wins.
let runCount = 0;

const pageDescription = (row: Extract<SidebarPageRow, { kind: 'page' }>): string | undefined => {
	const parts = [row.open ? 'open' : '', unseen.has(row.pageId) ? 'updated' : ''].filter(
		(part) => part !== '',
	);
	return parts.length === 0 ? undefined : parts.join(', ');
};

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
	item.description = pageDescription(row);
	item.command = { command: OPEN_PAGE_COMMAND, title: 'Open Page', arguments: [row.pageId] };
	return item;
};

// The Pages view stays a native tree; the home view above it is a webview view (sidebarHomeView.ts).
export const registerSidebar = ({
	context,
	ports,
}: {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
}): void => {
	const emitter = new vscode.EventEmitter<void>();
	pagesChanged = emitter;
	sidebarPorts = ports;
	const view = vscode.window.createTreeView(SIDEBAR_PAGES_VIEW_ID, {
		treeDataProvider: {
			onDidChangeTreeData: emitter.event,
			getTreeItem: (row: SidebarPageRow) => toTreeItem(row),
			// The last refresh's rows, so the tree adds no second sweep per settle.
			getChildren: () => rows ?? readSidebarPages({ ports }),
		},
	});
	pagesView = view;
	context.subscriptions.push(view, emitter, {
		dispose: () => {
			if (pagesChanged === emitter) {
				pagesChanged = undefined;
				pagesView = undefined;
				sidebarPorts = undefined;
			}
		},
	});
};

// Re-reads the pages, then sets the badge (13b-D2: while the panel is not visible) and the rows.
// ponytail: each watcher settle and each panel view-state change (focus moving between groups
// included) costs one page-list sweep (O(pages × files) lstats) next to the panel refresh's own;
// upgrade path: share the panel refresh's list while a panel exists.
// ponytail: a user's own write hidden within the 200 ms debounce (a save, then the panel hides)
// shows in the badge; upgrade path: the host tags writes with their origin.
export const refreshSidebarPages = (): void => {
	const ports = sidebarPorts;
	const view = pagesView;
	if (ports === undefined || view === undefined) {
		return;
	}
	runCount += 1;
	const run = runCount;
	// The folder this read is of (readSidebarPages reads it before its await, so a folder change
	// mid-read never lends this read's rows to the new folder).
	const root = ports.workspaceRoot();
	void readSidebarPages({ ports })
		.then((read) => {
			if (run !== runCount) {
				return;
			}
			const panelVisible = isArtboardPanelVisible();
			if (root !== seenRoot) {
				seenRoot = root;
				seen = undefined;
			}
			rows = read;
			seen = nextPagesSeen({ seen, rows: read, panelVisible });
			unseen = unseenSidebarPages({ seen, rows: read, panelVisible });
			view.badge = pagesBadge({ seen, rows: read, panelVisible });
			pagesChanged?.fire();
		})
		.catch((error: unknown) => {
			ports.log('sidebar.pages', error);
		});
};
