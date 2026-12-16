import { MAX_PASTE_CHARS } from '../webview/frame/frameMessages';
import type { PanelPorts } from '../panel/openArtboardPanel';

// 15d: clipboard:read, a paste in a frame. The editor's paste never reaches a nested frame and a
// page cannot read the clipboard, so the host reads it. The request comes over the frame's key port
// after a trusted Cmd/Ctrl+V, but a design that tampers with the frame's built-ins could capture that
// port (runtime.ts ponytail), so the host reads only in a trusted workspace (a cloned repo's designs
// get nothing) and only while the panel is the focused editor, as it is when a person pastes.
// ponytail: a hostile design in a trusted workspace can still read the clipboard while the panel
// has focus; that workspace's agent writes its designs and can read the clipboard anyway. Upgrade
// path: a one-time token per trusted key press that the chrome can check.

const LOG_SCOPE = 'panel.clipboard';

// Answered exactly once, null text when untrusted or unfocused, on a failed read or past
// MAX_PASTE_CHARS. Never rejects.
export const answerClipboardRead = async ({
	requestId,
	readText,
	isFocused,
	ports,
}: {
	requestId: string;
	readText: () => Thenable<string>;
	isFocused: () => boolean;
	ports: Pick<PanelPorts, 'postAnswer' | 'log' | 'isTrusted'>;
}): Promise<void> => {
	let text: string | null = null;
	try {
		if (ports.isTrusted() && isFocused()) {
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
