import { initAndLoadArtboard, readActiveArtboardFromDisk } from './artboardDisk';
import { emptyArtboardSnapshot, UNTRUSTED_WORKSPACE_MESSAGE } from './canvasSnapshot';
import { postPanelComments } from './panelComments';
import type { PanelPorts } from '../panel/openArtboardPanel';

// Last started wins: a refresh posts only when no newer one started during its read. A frame-place
// error is held from the refresh's start until the next post, whichever refresh makes it: a failed
// place writes nothing, so only artboard:error ends the chrome's committing drag (failFrameGesture).
// A reload (Reload from Disk, a PICK_OUTDATED answer) is held the same way, so a newer refresh that
// supersedes it still posts `reload`; a failed read of the latest refresh drops it (the user can
// press Reload again), never one a newer refresh still holds.
// ponytail: two ceilings, each corrected by the next refresh (the watcher echo):
// 1. the latest refresh can still straddle a write that starts no refresh of its own (an
//    artboard:edited answer, an MCP write inside the 200 ms debounce) and post the pre-write
//    frames; history survives (the pre-edit hash is held in undo); a reload post shows them too
//    (it skips the chrome's pre-write hold) until that echo;
// 2. a non-initializing refresh that starts during Open's initialize read can read disk before
//    the default artboard and project.json are written, and win.
// Upgrade path: a disk-side generation the read can compare.
let refreshGeneration = 0;
let pendingErrorMessage: string | undefined;
let pendingReload = false;

// Never rejects: reads a fresh snapshot, then posts it and the comment list unless superseded.
export const refreshPanel = async ({
	ports,
	initialize = false,
	errorMessage,
	reload = false,
}: {
	ports: PanelPorts;
	initialize?: boolean; // Vibeboard: Open only: initAndLoadArtboard (createIfFresh)
	errorMessage?: string; // shown when the snapshot carries none (frame place copy)
	reload?: boolean; // the chrome reloads every frame, even an unchanged one
}): Promise<void> => {
	const token = ++refreshGeneration;
	pendingErrorMessage = errorMessage ?? pendingErrorMessage;
	pendingReload = reload || pendingReload;
	try {
		const workspaceRoot = ports.workspaceRoot();
		const snapshot =
			workspaceRoot === undefined
				? emptyArtboardSnapshot(ports.isTrusted() ? undefined : UNTRUSTED_WORKSPACE_MESSAGE)
				: await (initialize ? initAndLoadArtboard : readActiveArtboardFromDisk)({
						workspaceRoot,
						ports,
					});
		if (token !== refreshGeneration) {
			return;
		}
		const shownError = snapshot.errorMessage ?? pendingErrorMessage;
		pendingErrorMessage = undefined;
		const shown = { ...snapshot, errorMessage: shownError };
		if (pendingReload) {
			pendingReload = false;
			ports.postSnapshot(shown, { reload: true });
		} else {
			ports.postSnapshot(shown);
		}
		void postPanelComments({ ports });
	} catch (error) {
		if (token === refreshGeneration) {
			pendingReload = false;
		}
		ports.log('refreshPanel', error);
	}
};
