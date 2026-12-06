import * as vscode from 'vscode';

import type { PanelPorts } from '../panel/openArtboardPanel';
import { STARTER_PROMPT } from '../webview/firstRun';

const COPIED_PROMPT_MESSAGE = "Vibeboard prompt copied. Paste it into your agent's chat.";
const COPY_PROMPT_FAILED_MESSAGE =
	'Vibeboard could not copy the prompt. Check the Output panel: Vibeboard.';

// No trust or folder check: nothing here touches disk.
export const copyStarterPrompt = async (ports: PanelPorts): Promise<void> => {
	try {
		await ports.writeClipboard(STARTER_PROMPT);
	} catch (error) {
		ports.log('commands.copyStarterPrompt', error);
		void vscode.window.showErrorMessage(COPY_PROMPT_FAILED_MESSAGE);
		return;
	}
	void vscode.window.showInformationMessage(COPIED_PROMPT_MESSAGE);
};
