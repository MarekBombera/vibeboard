import { MAX_PASTE_CHARS } from '../webview/frame/frameMessages';
import type { PanelPorts } from '../panel/openArtboardPanel';

// 15d: clipboard:read, a paste in a frame. The editor's paste never reaches a nested frame and a
// page cannot read the clipboard, so the host reads it. The request comes over the frame's key port
// after a trusted Cmd/Ctrl+V, but a design that tampers with the frame's built-ins could capture that
// port (runtime.ts ponytail), so the host reads only in a trusted workspace (a cloned repo's designs
// get nothing) and only while the panel is the focused editor, as it is when a person pastes.
// ponytail: a hostile design in a trusted workspace can still read the clipboard while the panel
// has focus; that workspace's agent writes its designs and can read the clipboard anyway. So the
// first read in a workspace asks with a native modal (createPasteConsent): a read nobody started
// shows up as a prompt nobody expected. There is no reset: an Allow lasts until VS Code's workspace
// state is cleared, a Cancel until the window reloads. Upgrade paths: a one-time token per trusted
// key press that the chrome can check; a palette command that clears PASTE_ALLOWED_KEY.

const LOG_SCOPE = 'panel.clipboard';

// VS Code workspaceState key: true once Bombic chose Allow Paste in this workspace.
/** @internal */
export const PASTE_ALLOWED_KEY = 'vibeboard.pasteAllowed';

const PASTE_PROMPT = {
	message: 'Let frames paste from your clipboard?',
	detail:
		'A frame in this workspace asked to paste. Allow only if you just pressed Cmd/Ctrl+V in a frame, then press it again. Once allowed, frames in this workspace can read the clipboard while the Vibeboard panel has focus.',
	action: 'Allow Paste',
};

// Structural, so this module needs no vscode import: context.workspaceState fits.
type PasteMemento = {
	get: (key: string) => unknown;
	update: (key: string, value: unknown) => Thenable<void>;
};

// Sync: the request that starts the prompt pastes nothing (the chrome waits only 5 s, and focus
// moves to the modal); after Allow the next Cmd/Ctrl+V reads. One prompt at a time, and a Cancel
// holds for the session, so a polling design cannot stack or repeat modals.
export const createPasteConsent = ({
	memento,
	confirm,
	log,
}: {
	memento: PasteMemento;
	confirm: PanelPorts['confirmModal'];
	log: PanelPorts['log'];
}): (() => boolean) => {
	let allowed = false;
	let refused = false;
	let asking = false;
	const ask = async (): Promise<void> => {
		let answer = false;
		try {
			answer = await confirm(PASTE_PROMPT);
		} catch (error: unknown) {
			log(LOG_SCOPE, error);
		}
		asking = false;
		if (!answer) {
			refused = true;
			return;
		}
		allowed = true;
		try {
			await memento.update(PASTE_ALLOWED_KEY, true);
		} catch (error: unknown) {
			log(LOG_SCOPE, error);
		}
	};
	return () => {
		if (allowed) {
			return true;
		}
		if (refused) {
			return false;
		}
		if (memento.get(PASTE_ALLOWED_KEY) === true) {
			allowed = true;
			return true;
		}
		if (!asking) {
			asking = true;
			void ask();
		}
		return false;
	};
};

// Answered exactly once, null text when untrusted, unfocused or not allowed, on a failed read or
// past MAX_PASTE_CHARS. Never rejects.
export const answerClipboardRead = async ({
	requestId,
	readText,
	isFocused,
	isPasteAllowed,
	ports,
}: {
	requestId: string;
	readText: () => Thenable<string>;
	isFocused: () => boolean;
	isPasteAllowed: () => boolean;
	ports: Pick<PanelPorts, 'postAnswer' | 'log' | 'isTrusted'>;
}): Promise<void> => {
	let text: string | null = null;
	try {
		if (ports.isTrusted() && isFocused() && isPasteAllowed()) {
			const read = await readText();
			text = read.length <= MAX_PASTE_CHARS ? read : null;
		}
	} catch (error: unknown) {
		ports.log(LOG_SCOPE, error);
	}
	try {
		ports.postAnswer({ type: 'clipboard:text', requestId, text });
	} catch (error: unknown) {
		ports.log(LOG_SCOPE, error);
	}
};
