import * as vscode from 'vscode';

import { firstWorkspaceFolder, NO_FOLDER_MESSAGE } from './hostFs';
import { refreshPanel } from './refreshPanel';
import { ensureArtboardWatcher } from './watchArtboardDisk';
import { type PanelPorts, openArtboardPanel } from '../panel/openArtboardPanel';

const MOVE_EDITOR_TO_NEW_WINDOW = 'workbench.action.moveEditorToNewWindow';

// Long enough for a revealed panel's view-state update to arrive; short enough that a press that
// cannot move does not feel dead.
const ACTIVE_TIMEOUT_MS = 1000;

// ponytail: one move at a time (a double-click, or the button plus the palette command, must not
// move twice); a press while a move is pending is logged and dropped. A move that never settles
// keeps dropping presses until the window reloads. Upgrade path: race the move against a timeout.
let movingToNewWindow = false;

// The built-in command moves the active group's editor. A revealed existing panel reports active
// only once its group is active: wait for that, so a code file never moves in its place. A new
// panel reports active when created, so this returns at once; it relies on the workbench opening
// a new webview editor, and activating its group, before the move command runs.
// ponytail: Cursor can drop a new panel (it blocks panels during its first-run settings import),
// and the move would then take the active code file. Upgrade path: check
// `vscode.window.tabGroups.activeTabGroup.activeTab` (a `TabInputWebview` of the artboard view).
const whenActive = (panel: vscode.WebviewPanel): Promise<boolean> => {
	if (panel.active) {
		return Promise.resolve(true);
	}
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			listener.dispose();
			resolve(false);
		}, ACTIVE_TIMEOUT_MS);
		const listener = panel.onDidChangeViewState(({ webviewPanel }) => {
			if (webviewPanel.active) {
				clearTimeout(timer);
				listener.dispose();
				resolve(true);
			}
		});
	});
};

const moveToNewWindow = async (panel: vscode.WebviewPanel, ports: PanelPorts): Promise<void> => {
	if (!(await whenActive(panel))) {
		ports.log(
			'panel.newWindow',
			new Error('The panel did not become the active editor; not moved.'),
		);
		return;
	}
	// ponytail: a panel already alone in an aux window moves into another new one and VS Code
	// closes the emptied window (one flash). Upgrade path: skip the move once an API says which
	// window a tab group is in.
	try {
		await vscode.commands.executeCommand(MOVE_EDITOR_TO_NEW_WINDOW);
	} catch (error) {
		ports.log('panel.newWindow', error);
	}
};

type HandleOpenArtboardArgs = {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
	/** Move the panel into its own OS window after the reveal. */
	newWindow?: boolean;
};

export const handleOpenArtboard = async ({
	context,
	ports,
	newWindow,
}: HandleOpenArtboardArgs): Promise<void> => {
	if (!firstWorkspaceFolder()) {
		await vscode.window.showErrorMessage(NO_FOLDER_MESSAGE);
		openArtboardPanel({ context });
		return;
	}
	const moving = newWindow === true;
	if (moving && movingToNewWindow) {
		ports.log('panel.newWindow', new Error('A move to a new window is pending; press dropped.'));
		return;
	}
	if (moving) {
		movingToNewWindow = true;
	}
	try {
		await refreshPanel({ ports, initialize: true });
		const panel = openArtboardPanel({ context });
		ensureArtboardWatcher({ context, ports });
		if (moving) {
			await moveToNewWindow(panel, ports);
		}
	} finally {
		if (moving) {
			movingToNewWindow = false;
		}
	}
};
