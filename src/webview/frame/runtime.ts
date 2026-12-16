import { MAX_FRAME_HEIGHT } from '../../disk/layout';
import { installCommentPicking, isEditableOrigin } from './commentPicking';
import { installFrameClipboard } from './frameClipboard';
import {
	FRAME_HEIGHT_MESSAGE,
	FRAME_KEY_MESSAGE,
	FRAME_MODE_ATTRIBUTE,
	FRAME_READY_MESSAGE,
	FRAME_WHEEL_MESSAGE,
	type FrameMessage,
	isFrameMode,
	postToChrome,
} from './frameMessages';
import { frameForwardId, PORT_ONLY_KEYS } from './forwardKeys';
import { installMiddlePan } from './middlePan';
import { installPinAnchors } from './pinAnchors';
import { installStageZoom } from './stageZoom';

// Runs in each artboard iframe ahead of every artboard script: `parent` is a replaceable global, so
// it is captured first.
const host = window.parent;
// The last posted pair: a width change at the same height still posts, so the chrome re-labels
// the saved height with the width it now belongs to.
let lastSent = '';
let heightTimer: ReturnType<typeof setTimeout> | undefined;

const measureHeight = (): number => {
	const htmlHeight = document.documentElement.getBoundingClientRect().height;
	const bodyHeight = document.body ? document.body.scrollHeight : 0;
	return Math.ceil(Math.max(htmlHeight, bodyHeight));
};

const postHeight = (): void => {
	heightTimer = undefined;
	const measured = measureHeight();
	const height = measured > MAX_FRAME_HEIGHT ? MAX_FRAME_HEIGHT : measured;
	// The width this height was measured at, read in the same layout: the chrome saves the pair, and
	// its own drawn width may already have moved on (a resize drag ending inside this debounce).
	const width = document.documentElement.clientWidth;
	const sent = `${String(height)}x${String(width)}`;
	// Width 0: not laid out yet (a frame is at least 120 px wide), so the pair means nothing (F-398).
	if (width === 0 || sent === lastSent) {
		return;
	}
	lastSent = sent;
	postToChrome(host, { type: FRAME_HEIGHT_MESSAGE, height, width });
};

const scheduleHeight = (): void => {
	if (heightTimer !== undefined) {
		clearTimeout(heightTimer);
	}
	heightTimer = setTimeout(postHeight, 100);
};

const heightObserver = new ResizeObserver(scheduleHeight);
heightObserver.observe(document.documentElement);
const observeBody = (): void => {
	if (document.body) {
		heightObserver.observe(document.body);
	}
};
if (document.body) {
	observeBody();
} else {
	window.addEventListener('DOMContentLoaded', observeBody);
}
window.addEventListener('load', scheduleHeight);

const overflowCanScroll = (value: string): boolean =>
	value === 'auto' || value === 'scroll' || value === 'overlay';

const canTakeWheel = (element: Element, event: WheelEvent, useY: boolean): boolean => {
	const style = window.getComputedStyle(element);
	if (useY) {
		if (!overflowCanScroll(style.overflowY)) {
			return false;
		}
		if (event.deltaY > 0) {
			return element.scrollHeight - 1 > element.scrollTop + element.clientHeight;
		}
		if (0 > event.deltaY) {
			return element.scrollTop > 0;
		}
		return false;
	}
	if (!overflowCanScroll(style.overflowX)) {
		return false;
	}
	if (event.deltaX > 0) {
		return element.scrollWidth - 1 > element.scrollLeft + element.clientWidth;
	}
	if (0 > event.deltaX) {
		return element.scrollLeft > 0;
	}
	return false;
};

const postWheel = (event: WheelEvent, ctrlKey: boolean): void => {
	postToChrome(host, {
		type: FRAME_WHEEL_MESSAGE,
		deltaX: event.deltaX,
		deltaY: event.deltaY,
		ctrlKey,
		x: event.clientX,
		y: event.clientY,
	});
};

window.addEventListener(
	'wheel',
	(event) => {
		if (event.ctrlKey || event.metaKey) {
			event.preventDefault();
			postWheel(event, true);
			return;
		}
		const useY = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
		let node: Element | null =
			event.target instanceof Element
				? event.target
				: event.target instanceof Node
					? event.target.parentElement
					: null;
		while (node && node !== document.body && node !== document.documentElement) {
			if (canTakeWheel(node, event, useY)) {
				return;
			}
			node = node.parentElement;
		}
		event.preventDefault();
		postWheel(event, false);
	},
	{ passive: false, capture: true },
);

// Before comment picking: its capture listeners stop presses in Edit and Comment.
installStageZoom(host);

// 13m: the keys only a person may send (PORT_ONLY_KEYS), a trusted drag's cd:drop (13n2), a
// typed-in-place cd:text-commit, a middle press's cd:pan-capture and a paste's cd:paste-request (15d,
// answered with cd:paste-text on it) go over this channel, not window
// postMessage, which a design's script can forge; each cd:pick goes over both, and the chrome acts
// only on this copy (F-415). port2 travels with
// this load's cd:ready, posted before any design script runs, with this document's URL; port1 stays
// in this closure, behind sendTrusted. The chrome takes the port only from the cd:ready whose URL is
// the blob it just loaded (F-447).
// ponytail: a design that rewrites the frame's own built-ins (Event, MessageEvent or KeyboardEvent
// prototypes) can still recast a real key, or capture port1 through an incoming message's getters
// and post picks or paste requests (the host's clipboard read is gated on trust, panel focus and the
// workspace's one-time paste consent, panelClipboard.ts). The send is bound at start. Upgrade path:
// capture the other primitives too.
const keyChannel = new MessageChannel();

// Bound now, before any design script: a design that later replaces MessagePort.prototype.postMessage
// never sees port1 through a send (15d: a captured port1 could ask for the clipboard).
const postOnKeyPort = MessagePort.prototype.postMessage.bind(keyChannel.port1);

const sendTrusted = (message: FrameMessage): void => {
	postOnKeyPort(message);
};

installMiddlePan(host, keyChannel.port1, sendTrusted);

// 15d: before comment picking, because typing in place (inlineEdit.ts) stops every keydown and
// paste inside the element being typed in, and copy and paste must still reach these listeners.
installFrameClipboard(keyChannel.port1, sendTrusted);

// A new document starts in the mode the panel stamped, not Interact until chrome's cd:mode answers
// cd:ready (F-383); a design script cannot change it, it runs after this one.
const stampedMode = document.currentScript?.getAttribute(FRAME_MODE_ATTRIBUTE);
const frameMode = installCommentPicking(
	host,
	isFrameMode(stampedMode) ? stampedMode : 'interact',
	sendTrusted,
);

// A key table row pressed with focus in the frame reaches the chrome as cd:key (its row id), only
// the rows the frame's current mode forwards; the chrome decides. In Interact nothing is prevented
// (the design still sees the key); in Edit and Comment the design is blocked from it, as from
// clicks, except undo / redo, which never were.
// ponytail: in Interact a design with its own bare `c` or Escape also toggles Comment mode or
// sends focus to the frame stop; upgrade: skip keys the design prevented (bubble phase).
window.addEventListener(
	'keydown',
	(event) => {
		const mode = frameMode();
		const id = frameForwardId(event, mode);
		if (id === undefined || isEditableOrigin(event)) {
			return;
		}
		if (mode !== 'interact' && id !== 'undo' && id !== 'redo') {
			event.preventDefault();
			event.stopImmediatePropagation();
		}
		// 13m, 13n1: a delete or move only from a real key, only over the key channel.
		if (PORT_ONLY_KEYS.has(id)) {
			if (event.isTrusted) {
				sendTrusted({ type: FRAME_KEY_MESSAGE, key: id });
			}
			return;
		}
		postToChrome(host, { type: FRAME_KEY_MESSAGE, key: id });
	},
	{ capture: true },
);

installPinAnchors(host);

// Last, after every listener exists: chrome answers with the current cd:mode.
// It carries the key channel's port (13m), so it posts directly, not through postToChrome.
const ready: FrameMessage = { type: FRAME_READY_MESSAGE, url: location.href };
host.postMessage(ready, '*', [keyChannel.port2]);
