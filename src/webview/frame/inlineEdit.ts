import {
	checkTextRuns,
	NO_BREAK_SPACE,
	runsText,
	sameRuns,
	type TextRun,
} from '../../disk/textRuns';
import { inlineRunsOf, inPlaceRuns, isInlineTag, typingIn, uniqueSourceNumber } from './editTarget';
import { FRAME_TEXT_COMMIT_MESSAGE, type FrameMessage, type FramePoint } from './frameMessages';

// Part of the frame runtime: typing text in place in Edit mode (double-click, or the Inspector's
// Edit text). The element is made `contenteditable="plaintext-only"` on the panel's copy only, so
// paste and drop insert plain text and no shortcut makes markup. A commit goes to the chrome over
// the key port, never window postMessage, which a design's script can forge.

// Inside the element being typed in these reach the editing default action, never the design's own
// listeners.
const SILENCED = [
	'keydown',
	'keyup',
	'keypress',
	'beforeinput',
	'input',
	'pointerdown',
	'pointerup',
	'mousedown',
	'mouseup',
	'click',
	'dblclick',
	'auxclick',
	'contextmenu',
	'paste',
	'cut',
	'copy',
	'drop',
	'dragstart',
	'compositionstart',
	'compositionupdate',
	'compositionend',
];

export const canEditInPlace = (element: Element): boolean => inPlaceRuns(element) !== undefined;

// A double-click on a link's words edits the whole sentence: up from the hit element while it is an
// inline element whose parent can be typed in place.
export const inPlaceTarget = (hit: Element): Element => {
	let element = hit;
	while (
		isInlineTag(element) &&
		element.parentElement !== null &&
		canEditInPlace(element.parentElement)
	) {
		element = element.parentElement;
	}
	return element;
};

// Children that are not numbered inline elements (Chromium's own <br> in an emptied field, a style
// <span> it makes when joining) become their text, a <br> a space, so the panel's copy holds what
// the file will. Comments go.
const flattenStrays = (element: Element): void => {
	for (const child of Array.from(element.childNodes)) {
		if (child instanceof Text) {
			continue;
		}
		if (child instanceof Element && isInlineTag(child) && uniqueSourceNumber(child) !== undefined) {
			flattenStrays(child);
			continue;
		}
		const text =
			child instanceof Element ? (child.localName === 'br' ? ' ' : (child.textContent ?? '')) : '';
		child.replaceWith(element.ownerDocument.createTextNode(text));
	}
};

// typedRuns' rule on the live DOM: with no no-break space as editing began, each typed one is a
// space (Chromium types them at text edges).
const plainTypedSpaces = (element: Element, live: readonly TextRun[]): void => {
	if (runsText(live).includes(NO_BREAK_SPACE)) {
		return;
	}
	const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		if (node instanceof Text && node.data.includes(NO_BREAK_SPACE)) {
			node.data = node.data.replaceAll(NO_BREAK_SPACE, ' ');
		}
	}
};

type Editing = {
	element: HTMLElement;
	sourceNumber: number;
	live: TextRun[];
	children: Node[];
};

export type InlineEdit = {
	editing: () => Element | undefined;
	// Commits any other element first; nothing when the element cannot be typed in place.
	start: (element: Element, point: FramePoint | undefined) => void;
	commit: () => void;
};

// ponytail: Esc restores clones, which drop listeners the design's script bound to the children,
// and text a design script writes into the element while it is typed in is saved as if typed.
// Upgrade path: restore through the editing history; watch the element with a MutationObserver.
export const installInlineEdit = ({
	sendTrusted,
	onInput,
	onEnd,
}: {
	sendTrusted: (message: FrameMessage) => void;
	onInput: () => void;
	onEnd: () => void;
}): InlineEdit => {
	let current: Editing | undefined;

	const end = (): void => {
		const element = current?.element;
		current = undefined;
		if (element !== undefined) {
			typingIn.delete(element);
		}
		element?.removeAttribute('contenteditable');
		window.getSelection()?.removeAllRanges();
		onEnd();
	};

	const commit = (): void => {
		if (current === undefined) {
			return;
		}
		const { element, sourceNumber, live, children } = current;
		flattenStrays(element);
		plainTypedSpaces(element, live);
		const typed = inlineRunsOf(element);
		const runs = typed === undefined ? undefined : checkTextRuns(typed);
		if (runs === undefined) {
			// Text the save would refuse (a paste past MAX_EDIT_TEXT_CHARS) goes back, as on Esc: the
			// frame never shows words that were not saved.
			element.replaceChildren(...children);
			end();
			return;
		}
		end();
		if (!sameRuns(runs, live)) {
			sendTrusted({ type: FRAME_TEXT_COMMIT_MESSAGE, sourceNumber, runs, liveRuns: live });
		}
	};

	const cancel = (): void => {
		if (current !== undefined) {
			current.element.replaceChildren(...current.children);
			end();
		}
	};

	const start = (element: Element, point: FramePoint | undefined): void => {
		if (current?.element === element) {
			return;
		}
		commit();
		const sourceNumber = uniqueSourceNumber(element);
		const live = inPlaceRuns(element);
		if (!(element instanceof HTMLElement) || sourceNumber === undefined || live === undefined) {
			return;
		}
		current = {
			element,
			sourceNumber,
			live,
			children: [...element.childNodes].map((child) => child.cloneNode(true)),
		};
		typingIn.add(element);
		element.setAttribute('contenteditable', 'plaintext-only');
		element.focus({ preventScroll: true });
		const selection = window.getSelection();
		const range = point === undefined ? null : document.caretRangeFromPoint(point.x, point.y);
		if (range !== null && element.contains(range.startContainer)) {
			selection?.removeAllRanges();
			selection?.addRange(range);
		} else {
			// Edit text: the caret at the end. Typing over a selected link would delete the link.
			selection?.selectAllChildren(element);
			selection?.collapseToEnd();
		}
	};

	const inside = (event: Event): boolean =>
		current !== undefined && event.target instanceof Node && current.element.contains(event.target);

	const onKey = (event: KeyboardEvent): void => {
		if (!event.isTrusted || event.isComposing) {
			return;
		}
		if (event.key === 'Enter') {
			// Shift+Enter would be a line break: markup the source did not have.
			event.preventDefault();
			if (!event.shiftKey) {
				commit();
				window.focus();
			}
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancel();
		}
	};

	for (const type of SILENCED) {
		window.addEventListener(
			type,
			(event) => {
				if (!inside(event)) {
					// A press elsewhere ends the typing first, then picks as usual.
					if (type === 'pointerdown' && event.isTrusted) {
						commit();
					}
					return;
				}
				if (event instanceof KeyboardEvent && type === 'keydown') {
					onKey(event);
				} else if (type === 'click' || type === 'auxclick') {
					// Neither a link inside nor one around the element navigates; the caret moves on
					// mousedown.
					event.preventDefault();
				} else if (type === 'input') {
					onInput();
				}
				event.stopImmediatePropagation();
			},
			{ capture: true },
		);
	}
	// Focus leaving the element or the frame commits, as the Content box's blur saves. Only a real
	// one: a design script's dispatched blur must never start a save.
	// ponytail: focus leaving the frame (Alt-Tab) commits, as the Content box's blur does. Upgrade
	// path: keep typing open across a window switch.
	window.addEventListener(
		'focusout',
		(event) => {
			if (event.isTrusted && current !== undefined && event.target === current.element) {
				commit();
			}
		},
		{ capture: true },
	);
	window.addEventListener('blur', (event) => {
		if (event.isTrusted) {
			commit();
		}
	});

	return { editing: () => current?.element, start, commit };
};
