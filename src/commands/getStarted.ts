import * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';

const OPEN_FAILED_MESSAGE =
	'Vibeboard could not open the tutorial. Check the Output panel: Vibeboard.';

// The README Quick start, for an editor without the walkthrough command (the plan's README
// fallback, done at runtime). The URL comes from package.json `homepage`.
const openQuickStart = async ({
	context,
	ports,
}: {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
}): Promise<void> => {
	const packageJson: unknown = context.extension.packageJSON;
	const homepage =
		typeof packageJson === 'object' && packageJson !== null && 'homepage' in packageJson
			? packageJson.homepage
			: undefined;
	if (typeof homepage !== 'string' || homepage === '') {
		ports.log('commands.getStarted', new Error('package.json has no homepage.'));
		void vscode.window.showErrorMessage(OPEN_FAILED_MESSAGE);
		return;
	}
	let opened = false;
	try {
		opened = await vscode.env.openExternal(vscode.Uri.parse(`${homepage}#quick-start`));
	} catch (error) {
		ports.log('commands.getStarted', error);
		void vscode.window.showErrorMessage(OPEN_FAILED_MESSAGE);
		return;
	}
	if (!opened) {
		ports.log('commands.getStarted', new Error('openExternal declined the README.'));
		void vscode.window.showErrorMessage(OPEN_FAILED_MESSAGE);
	}
};

// Opens the Get started walkthrough (package.json `contributes.walkthroughs`), never by itself:
// the sidebar, the panel's empty state and the palette call this (13p-D5).
export const getStarted = async ({
	context,
	ports,
}: {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
}): Promise<void> => {
	try {
		await vscode.commands.executeCommand(
			'workbench.action.openWalkthrough',
			`${context.extension.id}#getStarted`,
			false,
		);
	} catch (error) {
		ports.log('commands.getStarted', error);
		await openQuickStart({ context, ports });
	}
};
