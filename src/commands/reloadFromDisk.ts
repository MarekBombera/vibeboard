import type * as vscode from 'vscode';

import { handleOpenArtboard } from '../host/handleOpenArtboard';
import { refreshPanel } from '../host/refreshPanel';
import { type PanelPorts, hasCurrentArtboardPanel } from '../panel/openArtboardPanel';

// Re-read the open page and reload every frame in place: no reveal, no focus change (a hidden panel
// gets the view on its next show). With no panel, Vibeboard: Open (which may create .vibeboard/).
export const reloadFromDisk = async ({
	context,
	ports,
}: {
	context: vscode.ExtensionContext;
	ports: PanelPorts;
}): Promise<void> => {
	if (hasCurrentArtboardPanel()) {
		await refreshPanel({ ports, reload: true });
		return;
	}
	await handleOpenArtboard({ context, ports });
};
