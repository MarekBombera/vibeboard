// Part of the frame runtime (15d): Cmd/Ctrl+C copies the frame's selection and Cmd/Ctrl+V pastes
// into the focused field. The editor's own copy and paste never reach a nested frame. Gate (Cursor,
// macOS): the keys arrive here trusted, execCommand('copy') in the frame writes the system
// clipboard, and a page cannot read it, so a paste asks the host for the text over the key port.

import { type KeyInput, matchesKey } from './forwardKeys';
import {
	FRAME_PASTE_REQUEST_MESSAGE,
	type FrameMessage,
	PASTE_TEXT_MESSAGE,
	parseChromeFrameMessage,
} from './frameMessages';

const COPY_KEY = { kind: 'letter', letter: 'c', shift: false, mod: true } as const;
const PASTE_KEY = { kind: 'letter', letter: 'v', shift: false, mod: true } as const;

// Only a person's key: a design's synthetic keydown never copies.
/** @internal */
export const isCopyKey = (input: KeyInput & { isTrusted: boolean }): boolean =>
	input.isTrusted && !input.isComposing && matchesKey(COPY_KEY, input);

// Not on repeat: a held Cmd+V asks the host once.
/** @internal */
export const isPasteKey = (input: KeyInput & { isTrusted: boolean }): boolean =>
	input.isTrusted && !input.isComposing && !input.repeat && matchesKey(PASTE_KEY, input);

// Selected text, or a selected range in the focused field (getSelection() misses field text).
// ponytail: a field inside a design's shadow root is not seen (activeElement is the host). Upgrade
// path: walk shadowRoot.activeElement.
/** @internal */
export const hasSelection = (doc: Document): boolean => {
	if ((doc.getSelection()?.toString() ?? '') !== '') {
		return true;
	}
	const field = doc.activeElement;
	if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
		return false;
	}
	return field.selectionStart !== null && field.selectionStart !== field.selectionEnd;
};

// Input types that take typed text; a checkbox, button or range never asks for the clipboard.
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

// The key's target can take a paste: typing in place, a design's contenteditable, or a writable
// textarea or text input. composedPath, so a field inside a shadow root counts too.
/** @internal */
export const acceptsText = (event: Event): boolean => {
	const origin = event.composedPath()[0];
	if (!(origin instanceof HTMLElement)) {
		return false;
	}
	if (origin.isContentEditable) {
		return true;
	}
	const field =
		origin instanceof HTMLTextAreaElement ||
		(origin instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(origin.type))
			? origin
			: undefined;
	return field !== undefined && !field.readOnly && !field.disabled;
};

// One paste waiting for the host's text: the field focused at the key, and whether a native paste
// with text already happened (a plain browser, the handoff canvas), so the text never lands twice.
type PendingPaste = { focus: Element | null; native: boolean };

// Never prevents or stops a key or a paste: the design and any native copy or paste still see it.
// execCommand is looked up at call time, nothing is captured here. Installed before comment
// picking, whose typing in place (inlineEdit.ts) stops every key and paste inside its element.
// ponytail: where the editor drops the paste (Cursor), the design sees no paste event, only the
// insert's input event, and a design that cancels Cmd+V still gets the text (the request is sent in
// capture, before its own listener). Upgrade path: dispatch a synthetic paste first and skip the
// insert when the design cancels it.
export const installFrameClipboard = (
	port: MessagePort,
	sendTrusted: (message: FrameMessage) => void,
): void => {
	// In key order: each answer on the port belongs to the oldest paste still waiting.
	const pending: PendingPaste[] = [];
	window.addEventListener(
		'keydown',
		(event) => {
			if (isCopyKey(event) && hasSelection(document)) {
				document.execCommand('copy');
			} else if (isPasteKey(event) && acceptsText(event)) {
				pending.push({ focus: document.activeElement, native: false });
				sendTrusted({ type: FRAME_PASTE_REQUEST_MESSAGE });
			}
		},
		{ capture: true },
	);
	window.addEventListener(
		'paste',
		(event) => {
			const last = pending.at(-1);
			if (
				last !== undefined &&
				event.isTrusted &&
				(event.clipboardData?.getData('text/plain') ?? '') !== ''
			) {
				last.native = true;
			}
		},
		{ capture: true },
	);
	// addEventListener, not onmessage: middlePan.ts owns that slot. A listener does not start a port.
	port.addEventListener('message', (event) => {
		const message = event.isTrusted ? parseChromeFrameMessage(event.data) : undefined;
		if (message?.type !== PASTE_TEXT_MESSAGE) {
			return;
		}
		const paste = pending.shift();
		// Focus moved on, or the browser already pasted: the text goes nowhere.
		if (
			paste === undefined ||
			paste.native ||
			message.text === '' ||
			document.activeElement !== paste.focus
		) {
			return;
		}
		// insertText, as typing does: the field's input events and its undo see it.
		document.execCommand('insertText', false, message.text);
	});
	port.start();
};
