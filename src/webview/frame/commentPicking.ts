import { MAX_FRAME_COORDINATE, SOURCE_TAG_ATTRIBUTE } from '../../disk/layout';
import {
	EDIT_APPLY_MESSAGE,
	EDIT_TEXT_MESSAGE,
	type EditApplyMessage,
	FRAME_HOVER_MESSAGE,
	FRAME_MODE_MESSAGE,
	FRAME_PICK_MESSAGE,
	type FrameMessage,
	type FrameMode,
	type FramePickMessage,
	type FramePoint,
	type FrameRect,
	PICK_CHILD_MESSAGE,
	PICK_FIRST_MESSAGE,
	PICK_PARENT_MESSAGE,
	PICK_REFRESH_MESSAGE,
	PICK_SOURCE_MESSAGE,
	parseChromeFrameMessage,
	postToChrome,
} from './frameMessages';
import { installDragMove, uniqueNumber } from './dragMove';
import { describeEditTarget, hasOtherContent } from './editTarget';
import { frameForwardId } from './forwardKeys';
import { canEditInPlace, inPlaceTarget, installInlineEdit } from './inlineEdit';
import { stepToChild, stepToParent, stepToSibling } from './pickPath';
import {
	clipRect,
	isUnchangedPick,
	paintsFromStyle,
	pickTarget,
	pointInTarget,
	sameRect,
} from './pickTarget';
import { describeContent, describeElement, type PickDescription } from './selector';

type Described = PickDescription & Pick<FramePickMessage, 'edit'>;

// A key typed into a design's own field: never forwarded. composedPath, so an input inside a
// shadow root counts as editable too.
export const isEditableOrigin = (event: Event): boolean => {
	const origin = event.composedPath()[0];
	return (
		origin instanceof HTMLElement &&
		(origin.isContentEditable || origin.matches('input, textarea, select'))
	);
};

const isRoot = (element: Element): boolean =>
	element.localName === 'html' || element.localName === 'body';

const toFrameRect = (box: DOMRect): FrameRect => ({
	x: box.x,
	y: box.y,
	width: box.width,
	height: box.height,
});

// Frame-local client px, clipped by every ancestor whose overflow is not visible, then the
// viewport. html and body are not clip boxes: their overflow applies to the viewport.
export const visibleRect = (element: Element): FrameRect | null => {
	if (!element.isConnected) {
		return null;
	}
	const viewport = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
	if (isRoot(element)) {
		return clipRect(toFrameRect(document.documentElement.getBoundingClientRect()), [viewport]);
	}
	const clips: FrameRect[] = [];
	for (
		let ancestor = element.parentElement;
		ancestor !== null && !isRoot(ancestor);
		ancestor = ancestor.parentElement
	) {
		const style = window.getComputedStyle(ancestor);
		if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
			clips.push(toFrameRect(ancestor.getBoundingClientRect()));
		}
	}
	clips.push(viewport);
	return clipRect(toFrameRect(element.getBoundingClientRect()), clips);
};

// A pause between pointer moves this long ends a held gesture's run here (F-488).
const REENTRY_GAP_MS = 100;

const UNRENDERED_TAGS = new Set(['script', 'style', 'template', 'noscript']);

// What the keyboard can pick: drawn, with a box (not both sides 0), or a box-less container
// (`display: contents`, a 0-height wrapper of absolute children) holding a drawn element, so
// ↓ can still reach its children.
// ponytail: a box-less container walks its subtree on every check; fine for design-sized DOMs.
const isRenderedElement = (element: Element): boolean => {
	if (UNRENDERED_TAGS.has(element.localName)) {
		return false;
	}
	const box = element.getBoundingClientRect();
	return box.width > 0 || box.height > 0 || Array.from(element.children).some(isRenderedElement);
};

const firstRenderedChild = (element: Element): Element | null =>
	Array.from(element.children).find(isRenderedElement) ?? null;

// Outside Interact mode the runtime blocks the user's input to the design and reports what a click
// picks.
// It writes the design DOM only through cd:edit-apply, in Edit mode. Returns the frame's current
// mode (the stamped one, then the last cd:mode) for the runtime's key forwarding.
// ponytail: a pick made before the cd:mode answering cd:ready lands is forgotten by that cd:mode
// while chrome keeps it (steps and scroll re-posts then do nothing until the next pick), and a hover
// outline stays until the next pointer move; the window is one round trip after a document's script
// runs. Upgrade: skip the reset for that first answer.
export const installCommentPicking = (
	host: Window,
	initialMode: FrameMode,
	sendTrusted: (message: FrameMessage) => void,
): (() => FrameMode) => {
	let mode = initialMode;
	// Empty means no pick.
	let path: readonly Element[] = [];
	// The click inside path[0]'s unclipped box, so the pick point follows the element.
	let anchorOffset = { x: 0, y: 0 };
	// describe() per element of the current path, cleared on each click and cd:mode. Finder
	// can take its full timeout, so ↑/↓ over the same path never runs it twice.
	let descriptions = new Map<Element, Described>();
	// Path elements already described again after the design removed them (once each).
	let removed = new WeakSet<Element>();
	// Last posted hover; undefined means none posted since the last reset.
	let hover: { element: Element | undefined; rect: FrameRect | null } | undefined;
	let lastPointer: (FramePoint & { altKey: boolean }) | undefined;
	// The primary button was down at this frame's last pointer event. A pointer that left with it
	// down sends nothing more here, so this stays true while it is elsewhere (F-489).
	let held = false;
	let lastMoveAt = Number.NEGATIVE_INFINITY;
	let pendingHover: number | undefined;
	// The last cd:pick sent; a scroll or resize re-post that would repeat it is skipped.
	let lastPosted:
		| {
				element: Element;
				described: Described;
				rect: FrameRect | null;
				point: FramePoint;
		  }
		| undefined;
	let pendingRepost: number | undefined;

	const resolve = (element: Element): Element => {
		let current = element;
		while (current instanceof SVGElement && current.ownerSVGElement !== null) {
			current = current.ownerSVGElement;
		}
		return current;
	};

	const contains = (ancestor: Element, element: Element): boolean => ancestor.contains(element);

	const hasOwnText = (element: Element): boolean =>
		Array.from(element.childNodes).some(
			(child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').trim() !== '',
		);

	const paints = (element: Element): boolean => {
		const box = element.getBoundingClientRect();
		return paintsFromStyle({
			localName: element.localName,
			width: box.width,
			height: box.height,
			hasOwnText: hasOwnText(element),
			style: window.getComputedStyle(element),
		});
	};

	const parentOf = (element: Element): Element | null =>
		element.parentElement === null ? null : resolve(element.parentElement);

	const stepUp = (current: readonly Element[]): readonly Element[] =>
		stepToParent({ path: current, parentOf, isRoot });

	// The path a click at this point starts; Alt+click starts one step up, so ↓ returns.
	const pathAt = (point: FramePoint & { altKey: boolean }): readonly Element[] => {
		const picked = pickTarget({
			stack: document.elementsFromPoint(point.x, point.y),
			resolve,
			isRoot,
			paints,
			contains,
		});
		const start = [picked ?? document.body ?? document.documentElement];
		return point.altKey ? stepUp(start) : start;
	};

	// Edit mode adds what the edit core needs; a page pick edits body, the element its styles read.
	// ponytail: finder still runs on every Edit-mode pick (up to its 200 ms timeout) because the
	// description is shared with Comment mode; upgrade: skip buildSelector when the mode is edit.
	const editTargetOf = (element: Element): Element =>
		isRoot(element) ? (element.ownerDocument.body ?? element) : element;

	const describe = (element: Element): Described => {
		const described = describeElement(element, isRoot(element));
		return mode === 'edit'
			? { ...described, edit: describeEditTarget(editTargetOf(element)) }
			: described;
	};

	// Reuses the cached selector: a text or inline-style change cannot move the element, and finder
	// is slow.
	const refreshCurrent = (): void => {
		const current = path.at(-1);
		const cached = current === undefined ? undefined : descriptions.get(current);
		if (current === undefined || cached === undefined) {
			return;
		}
		descriptions.set(current, {
			...cached,
			...describeContent(current, isRoot(current)),
			edit: describeEditTarget(editTargetOf(current)),
		});
	};

	// A throw leaves no entry, so postPick sends nothing rather than another element's data.
	const describeCurrent = (): void => {
		const current = path.at(-1);
		if (current !== undefined && !descriptions.has(current)) {
			descriptions.set(current, describe(current));
		}
	};

	// A page pick is relative to the documentElement box, the same box as its rect.
	const pickPoint = (anchor: Element, target: Element): FramePoint =>
		anchor.isConnected && target.isConnected
			? pointInTarget({
					anchorBox: anchor.getBoundingClientRect(),
					offset: anchorOffset,
					targetBox: (isRoot(target) ? document.documentElement : target).getBoundingClientRect(),
				})
			: { x: 0, y: 0 };

	// Every post recomputes rect and point; the descriptions are kept, so scrolls skip finder.
	// `force` skips the unchanged check; `repost` is the flag the chrome reads (a re-post never
	// starts a new pick there).
	const postPick = ({ force, repost }: { force: boolean; repost: boolean }): void => {
		const anchor = path[0];
		const current = path.at(-1);
		const cached = current === undefined ? undefined : descriptions.get(current);
		// A target the design removed since it was described has no selector, text or styles now.
		// Described once (a page pick or a target finder never resolved included): later re-posts
		// carry the same description object and compare equal.
		if (
			current !== undefined &&
			cached !== undefined &&
			!current.isConnected &&
			!removed.has(current)
		) {
			descriptions.set(current, describe(current));
			removed.add(current);
		}
		const described = current === undefined ? undefined : descriptions.get(current);
		if (anchor === undefined || current === undefined || described === undefined) {
			return;
		}
		const next = {
			element: current,
			described,
			rect: visibleRect(current),
			point: pickPoint(anchor, current),
		};
		if (!force && lastPosted !== undefined && isUnchangedPick({ last: lastPosted, next })) {
			return;
		}
		// The unclipped border box `point` is relative to (pickPoint's box for a page pick), capped
		// like `point` so a pick never fails its own guard.
		// ponytail: past the cap (a 100000 px element) the pin fraction is off; upgrade is scaling
		// point and box together.
		const box = (isRoot(current) ? document.documentElement : current).getBoundingClientRect();
		const pick: FrameMessage = {
			type: FRAME_PICK_MESSAGE,
			...described,
			rect: next.rect,
			point: next.point,
			box: {
				width: Math.min(box.width, MAX_FRAME_COORDINATE),
				height: Math.min(box.height, MAX_FRAME_COORDINATE),
			},
			isPage: isRoot(current),
			repost,
		};
		// F-415: the chrome acts only on the key channel's copy. The window copy is its twin: it
		// reaches the chrome after this click's focus change, which the port has no order with.
		postToChrome(host, pick);
		sendTrusted(pick);
		lastPosted = next;
	};

	const postHover = (element: Element | undefined): void => {
		const rect = element === undefined ? null : visibleRect(element);
		if (hover !== undefined && hover.element === element && sameRect(hover.rect, rect)) {
			return;
		}
		hover = { element, rect };
		postToChrome(host, { type: FRAME_HOVER_MESSAGE, rect });
	};

	const cancelPendingHover = (): void => {
		if (pendingHover !== undefined) {
			cancelAnimationFrame(pendingHover);
			pendingHover = undefined;
		}
	};

	// Chrome relies on this: every cd:mode, even a repeat, forgets the pick and the hover.
	const setMode = (next: FrameMode): void => {
		drag.cancel();
		mode = next;
		path = [];
		anchorOffset = { x: 0, y: 0 };
		descriptions = new Map();
		removed = new WeakSet();
		hover = undefined;
		lastPointer = undefined;
		cancelPendingHover();
		if (pendingRepost !== undefined) {
			cancelAnimationFrame(pendingRepost);
			pendingRepost = undefined;
		}
	};

	// The pick point of a keyboard pick or step: the element's box centre.
	const centreOf = (element: Element): FramePoint => {
		const box = element.getBoundingClientRect();
		return { x: box.width / 2, y: box.height / 2 };
	};

	// SVG parts resolve to their svg, so an svg has no child to step into.
	const firstChildOf = (element: Element): Element | null =>
		element instanceof SVGElement ? null : firstRenderedChild(element);

	const siblingOf = (element: Element, forward: boolean): Element | null => {
		if (isRoot(element)) {
			return null;
		}
		let next = forward ? element.nextElementSibling : element.previousElementSibling;
		while (next !== null && !isRenderedElement(next)) {
			next = forward ? next.nextElementSibling : next.previousElementSibling;
		}
		return next;
	};

	// A step always posts, even when the path did not change. A step that starts a new path (a
	// sibling, or a descend with no trail) puts the pick point at the new element's centre.
	const step = (next: readonly Element[]): void => {
		if (path.length === 0) {
			return;
		}
		const [anchor] = next;
		if (anchor !== undefined && anchor !== path[0]) {
			anchorOffset = centreOf(anchor);
		}
		path = next;
		describeCurrent();
		postPick({ force: true, repost: false });
	};

	const stepPick = (toParent: boolean): void => {
		step(toParent ? stepUp(path) : stepToChild({ path, firstChildOf }));
	};

	// Enter on a frame stop: a new pick, as a click starts one, of the first rendered element, else
	// the page.
	// ponytail: Enter before cd:ready loses it (no answer; focus sits in the frame); Enter again works.
	const pickFirst = (): void => {
		const body = document.body ?? document.documentElement;
		const first = firstRenderedChild(body);
		pickNew(first === null ? body : resolve(first));
	};

	// A new pick of one element, as a click starts one: the path resets.
	const pickNew = (element: Element): void => {
		path = [element];
		descriptions = new Map();
		removed = new WeakSet();
		anchorOffset = centreOf(element);
		describeCurrent();
		postPick({ force: true, repost: false });
	};

	// Before the drag and the blocking listeners: typing in place keeps its own presses and keys, and
	// a press elsewhere ends it before anything picks. Its end re-posts the pick, so the chrome's
	// copy of the text is current.
	const inline = installInlineEdit({
		sendTrusted,
		onInput: () => {
			repostRects();
		},
		onEnd: () => {
			refreshCurrent();
			postPick({ force: true, repost: true });
		},
	});

	// Typing in place in the element under a double-click (its sentence when it is a link or bold),
	// picked first.
	const startInPlace = (element: Element, point: FramePoint | undefined): void => {
		if (mode !== 'edit' || !canEditInPlace(element)) {
			return;
		}
		if (path.at(-1) !== element) {
			pickNew(element);
		}
		inline.start(element, point);
	};

	// 13n2: before the blocking listeners below, which stop presses, releases, clicks and keys.
	const drag = installDragMove({
		host,
		sendTrusted,
		// The Edit pick's element and its unique number; none for a page pick.
		dragged: () => {
			const current = path.at(-1);
			// A drag inside the text being typed selects it.
			if (
				mode !== 'edit' ||
				current === undefined ||
				isRoot(current) ||
				inline.editing() !== undefined
			) {
				return undefined;
			}
			const element = editTargetOf(current);
			const sourceNumber = uniqueNumber(element);
			return sourceNumber === undefined ? undefined : { element, sourceNumber };
		},
		isRendered: isRenderedElement,
		visibleRect,
		onDragStart: () => {
			cancelPendingHover();
			postHover(undefined);
		},
		onDragEnd: () => {
			hover = undefined;
			lastPointer = undefined;
		},
	});

	const BLOCKED_KEYS = new Set(['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

	// One capture listener for every blocked event, so picking can never race a second listener.
	// It blocks before picking, so a throw while describing still leaves the event blocked.
	// A design's own scripted events (an init `tab.click()`) pass: blocking them protects nothing, and
	// a document now starts in Comment or Edit mode (F-383), where its load-time setup would break.
	const blockWhilePicking = (event: Event): void => {
		if (mode === 'interact' || !event.isTrusted) {
			return;
		}
		if (event instanceof KeyboardEvent && !BLOCKED_KEYS.has(event.key)) {
			return;
		}
		// 13n1: Alt+↑ / Alt+↓ in Edit pass on to the runtime's forward listener, which blocks them
		// itself. A held one or one typed in a design field stays blocked here.
		if (event instanceof KeyboardEvent && mode === 'edit' && !isEditableOrigin(event)) {
			const id = frameForwardId(event, 'edit');
			if (id === 'element-move-earlier' || id === 'element-move-later') {
				return;
			}
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event instanceof KeyboardEvent) {
			const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
			if (plain && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
				stepPick(event.key === 'ArrowUp');
			} else if (plain && mode === 'edit' && event.key.startsWith('Arrow')) {
				// ← / →: siblings, Edit only.
				step(stepToSibling({ path, siblingOf, forward: event.key === 'ArrowRight' }));
			}
		} else if (event.type === 'click' && event instanceof MouseEvent && event.button === 0) {
			// detail 0 is a keyboard or scripted click, which has no real pointer position.
			if (event.detail > 0) {
				path = pathAt({ x: event.clientX, y: event.clientY, altKey: event.altKey });
				descriptions = new Map();
				removed = new WeakSet();
				const clicked = path[0];
				if (clicked !== undefined) {
					const box = clicked.getBoundingClientRect();
					anchorOffset = { x: event.clientX - box.x, y: event.clientY - box.y };
				}
				describeCurrent();
				postPick({ force: true, repost: false });
				// The blocked mousedown never moves focus, so ↑/↓ would stay in whatever had it
				// (Cursor chat). Focus this frame's window; the design DOM is untouched.
				window.focus();
			}
		} else if (event.type === 'dblclick' && event instanceof MouseEvent && event.detail > 0) {
			const hit = document.elementFromPoint(event.clientX, event.clientY);
			if (hit !== null) {
				startInPlace(inPlaceTarget(resolve(hit)), { x: event.clientX, y: event.clientY });
			}
		}
	};

	// F-481, F-487: a press here may end another frame's drag (the pointer left it with the button
	// down, which that frame cannot see). Post the hover at the press, not on rAF and even when
	// unchanged, so the chrome's cd:drop-release leaves a whole gesture ahead of that frame's
	// pointerup. Registered before blockWhilePicking, which stops the press and the release.
	window.addEventListener(
		'pointerdown',
		(event) => {
			if (mode === 'interact' || !event.isTrusted || event.button !== 0) {
				return;
			}
			held = true;
			lastPointer = { x: event.clientX, y: event.clientY, altKey: event.altKey };
			cancelPendingHover();
			hover = undefined;
			postHover(pathAt(lastPointer).at(-1));
		},
		{ capture: true },
	);
	window.addEventListener(
		'pointerup',
		(event) => {
			if (event.button === 0) {
				held = false;
			}
		},
		{ capture: true },
	);

	for (const type of [
		'pointerdown',
		'pointerup',
		'mousedown',
		'mouseup',
		'click',
		'dblclick',
		'auxclick',
		'contextmenu',
		'submit',
		'keydown',
	]) {
		window.addEventListener(type, blockWhilePicking, { capture: true });
	}

	const updateHover = (): void => {
		pendingHover = undefined;
		if (mode === 'interact' || lastPointer === undefined) {
			return;
		}
		postHover(pathAt(lastPointer).at(-1));
	};

	// ponytail: hover follows pointer moves only; a wheel-pan under a still cursor keeps the old
	// hover until the next move. Upgrade: re-hit-test on scroll too.
	window.addEventListener(
		'pointermove',
		(event) => {
			if (mode === 'interact') {
				return;
			}
			lastPointer = { x: event.clientX, y: event.clientY, altKey: event.altKey };
			held = (event.buttons & 1) !== 0;
			// F-481, F-488: a button-down move after a pause may be another frame's drag arriving. A
			// pointer that left with the button down got no mouseout (nor, back with one step, a
			// mouseover), so the memo may still hold this element: forget it once, so this frame posts
			// and the chrome ends that drag. Moves of one gesture here come far faster than the gap.
			// ponytail: time heuristic; a return within REENTRY_GAP_MS keeps the stale memo.
			if (held && event.timeStamp - lastMoveAt > REENTRY_GAP_MS) {
				hover = undefined;
			}
			lastMoveAt = event.timeStamp;
			if (pendingHover === undefined) {
				pendingHover = requestAnimationFrame(updateHover);
			}
		},
		{ capture: true },
	);

	window.addEventListener(
		'mouseout',
		(event) => {
			if (mode === 'interact' || event.relatedTarget !== null) {
				return;
			}
			lastPointer = undefined;
			cancelPendingHover();
			postHover(undefined);
		},
		{ capture: true },
	);

	// A scroll or resize fires before that frame's rAF callbacks, so batching adds no lag.
	const repostFrame = (): void => {
		pendingRepost = undefined;
		if (mode === 'interact') {
			return;
		}
		// F-489: not while held. The pointer may have left with the button down; then this hover is
		// stale, and its re-post would make the chrome end a drag in another frame.
		if (hover?.element !== undefined && !held) {
			postHover(hover.element);
		}
		if (path.length > 0) {
			postPick({ force: false, repost: true });
		}
	};

	const repostRects = (): void => {
		if (mode !== 'interact' && pendingRepost === undefined) {
			pendingRepost = requestAnimationFrame(repostFrame);
		}
	};
	// The live preview. Text only where the element holds plain text, as the edit core requires.
	// The chrome never sends text for void or raw-text elements, and script / style / title /
	// textarea carry no number, so the tag sets stay out of the runtime's size budget.
	const applyEdit = (message: EditApplyMessage): void => {
		const matches = document.querySelectorAll(
			`[${SOURCE_TAG_ATTRIBUTE}="${message.sourceNumber}"]`,
		);
		const [target] = matches;
		if (matches.length !== 1 || target === undefined) {
			return;
		}
		if ('text' in message) {
			if (hasOtherContent(target)) {
				return;
			}
			target.textContent = message.text;
		} else {
			// Destructured: the runtime guard bans `.style` reads anywhere in the runtime string.
			const { style: styleText } = message;
			target.setAttribute('style', styleText);
		}
		const current = path.at(-1);
		if (current !== undefined && editTargetOf(current) === target) {
			refreshCurrent();
			repostRects();
		}
	};

	window.addEventListener('scroll', repostRects, { capture: true });
	window.addEventListener('resize', repostRects);

	// ponytail: a nested <iframe> in the design is its own document. Its interior is never hovered,
	// picked or blocked, and the iframe element cannot be clicked into. Upgrade: inject this
	// runtime into nested frames.
	window.addEventListener('message', (event) => {
		// A design's own dispatchEvent can fake the source, never isTrusted (F-471, F-501): a forged
		// cd:edit-text must never start typing that a forged blur then saves.
		if (event.source !== host || !event.isTrusted) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message === undefined) {
			return;
		}
		// A mode change or a pick from the chrome ends typing in place with a save.
		if (
			message.type === FRAME_MODE_MESSAGE ||
			message.type === PICK_PARENT_MESSAGE ||
			message.type === PICK_CHILD_MESSAGE ||
			message.type === PICK_FIRST_MESSAGE ||
			message.type === PICK_SOURCE_MESSAGE
		) {
			inline.commit();
		}
		if (message.type === FRAME_MODE_MESSAGE) {
			setMode(message.mode);
			return;
		}
		// Explicit types: any other chrome message (cd:anchors) must never step an open pick.
		if (message.type === PICK_PARENT_MESSAGE || message.type === PICK_CHILD_MESSAGE) {
			stepPick(message.type === PICK_PARENT_MESSAGE);
			return;
		}
		if (message.type === PICK_FIRST_MESSAGE) {
			if (mode !== 'interact') {
				pickFirst();
			}
			return;
		}
		if (mode !== 'edit') {
			return;
		}
		if (message.type === PICK_REFRESH_MESSAGE && path.length > 0) {
			refreshCurrent();
			postPick({ force: true, repost: true });
		} else if (message.type === EDIT_APPLY_MESSAGE) {
			applyEdit(message);
		} else if (message.type === EDIT_TEXT_MESSAGE) {
			// The Inspector's Edit text: every word selected, ready to type over.
			const matches = document.querySelectorAll(
				`[${SOURCE_TAG_ATTRIBUTE}="${message.sourceNumber}"]`,
			);
			const [target] = matches;
			if (matches.length === 1 && target !== undefined) {
				startInPlace(target, undefined);
			}
		} else if (message.type === PICK_SOURCE_MESSAGE) {
			// 13m: the element an undo of a delete restored; none or several: nothing.
			const matches = document.querySelectorAll(
				`[${SOURCE_TAG_ATTRIBUTE}="${message.sourceNumber}"]`,
			);
			const [target] = matches;
			if (matches.length === 1 && target !== undefined) {
				pickNew(resolve(target));
			}
		}
	});

	return () => mode;
};
