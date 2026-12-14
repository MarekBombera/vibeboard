import { dropAxis, dropSlot, orderDecoupled } from './dropTarget';
import { NOT_ASCII_WHITESPACE } from '../../disk/textRuns';
import { describeEditTarget } from './editTarget';
import {
	DROP_RELEASE_MESSAGE,
	FRAME_DROP_INDICATOR_MESSAGE,
	FRAME_DROP_MESSAGE,
	type FrameMessage,
	type FramePoint,
	type FrameRect,
	parseChromeFrameMessage,
	postToChrome,
} from './frameMessages';
import { sameRect } from './pickTarget';
import { scaledClient, scaleEpoch } from './stageZoom';

// The frame stays put while armed. Measure the threshold in chrome CSS px.
const START_DISTANCE = 4;

type Candidate = { element: Element; sourceNumber: number };

type Slot = NonNullable<ReturnType<typeof dropSlot>>;

type Drag = {
	pointerId: number;
	dragged: Candidate;
	candidates: readonly Candidate[];
	draggedIndex: number;
	axis: 'x' | 'y';
	// A dead drag (one candidate, or a refused CSS order) shows nothing and drops nothing.
	dead: boolean;
};

// The element's data-cd-src when exactly one element carries it, read as the edit target reads it.
export const uniqueNumber = (element: Element): number | undefined => {
	const { sourceNumber, sharedNumber } = describeEditTarget(element);
	return sourceNumber === null || sharedNumber ? undefined : sourceNumber;
};

// The frame's one element drag (13n2): a trusted primary-button drag of the current Edit pick
// among its siblings. Installed by comment picking before its blocking listeners; never stops
// pointerdown, so picking still blocks it and a short press still picks. Writes no design DOM:
// the drop line is the chrome's, the drop goes to the chrome over the key port.
export const installDragMove = ({
	host,
	sendTrusted,
	dragged,
	isRendered,
	visibleRect,
	onDragStart,
	onDragEnd,
}: {
	host: Window;
	sendTrusted: (message: FrameMessage) => void;
	dragged: () => Candidate | undefined;
	isRendered: (element: Element) => boolean;
	visibleRect: (element: Element) => FrameRect | null;
	onDragStart: () => void;
	onDragEnd: () => void;
}): { cancel: () => void } => {
	let armed: { pointerId: number; start: FramePoint; epoch: number } | undefined;
	let drag: Drag | undefined;
	let swallowClick = false;
	let pendingIndicator: number | undefined;
	let lastPoint: FramePoint | undefined;
	// The slot the last posted line showed; undefined: none shown.
	let shown: Slot | undefined;
	const options = { capture: true };

	const postIndicator = (rect: FrameRect | null, refused: boolean): void => {
		postToChrome(host, { type: FRAME_DROP_INDICATOR_MESSAGE, rect, refused });
	};

	// The siblings a drop may land next to, in source order: hidden numbered elements, comments and
	// whitespace are passed over; visible text or an element without a unique number ends the window.
	// ponytail: the frame cannot see source end tags, so a sibling the parser closed by an implied end
	// tag (`<p>b<p>c`) is offered and the host refuses the drop as not-movable, writing nothing.
	// Upgrade path: tag such elements in sourceTags.ts so uniqueNumber passes them over.
	// ponytail: candidates follow the live DOM order, the host moves by source order; a design that
	// reorders its own children (a carousel's appendChild) can make the write differ from the line
	// (F-494, inside the F-439 ceiling; Undo restores). Upgrade path: refuse when the numbers are not
	// ascending in DOM order.
	const candidateWindow = (target: Candidate): readonly Candidate[] => {
		const nodes = Array.from(target.element.parentNode?.childNodes ?? [target.element]);
		const index = nodes.indexOf(target.element);
		const walk = (step: 1 | -1): Candidate[] => {
			const found: Candidate[] = [];
			for (let at = index + step; at >= 0 && at < nodes.length; at += step) {
				const node = nodes[at];
				if (node?.nodeType === Node.COMMENT_NODE) {
					continue;
				}
				if (
					node?.nodeType === Node.TEXT_NODE &&
					!NOT_ASCII_WHITESPACE.test(node.textContent ?? '')
				) {
					continue;
				}
				const sourceNumber = node instanceof Element ? uniqueNumber(node) : undefined;
				if (!(node instanceof Element) || sourceNumber === undefined) {
					break;
				}
				if (isRendered(node)) {
					found.push({ element: node, sourceNumber });
				}
			}
			return found;
		};
		return [...walk(-1).reverse(), target, ...walk(1)];
	};

	const currentSlot = (current: Drag, point: FramePoint): Slot | undefined => {
		const candidates = current.candidates.map(({ element }) => ({
			box: element.getBoundingClientRect(),
			visible: visibleRect(element),
		}));
		const parent = current.dragged.element.parentElement;
		const parentBox = parent?.getBoundingClientRect();
		const left = Math.min(...candidates.map(({ box }) => box.x));
		const top = Math.min(...candidates.map(({ box }) => box.y));
		const zone =
			parentBox !== undefined && (parentBox.width > 0 || parentBox.height > 0)
				? parentBox
				: {
						x: left,
						y: top,
						width: Math.max(...candidates.map(({ box }) => box.x + box.width)) - left,
						height: Math.max(...candidates.map(({ box }) => box.y + box.height)) - top,
					};
		return dropSlot({
			candidates,
			draggedIndex: current.draggedIndex,
			axis: current.axis,
			point,
			zone,
		});
	};

	const updateIndicator = (): void => {
		pendingIndicator = undefined;
		if (drag === undefined || drag.dead || lastPoint === undefined) {
			return;
		}
		const next = currentSlot(drag, lastPoint);
		const unchanged =
			next === undefined || shown === undefined
				? next === shown
				: next.targetIndex === shown.targetIndex &&
					next.position === shown.position &&
					sameRect(next.line, shown.line);
		if (unchanged) {
			return;
		}
		shown = next;
		postIndicator(next?.line ?? null, false);
	};

	// Idempotent: the lostpointercapture after a release finds no drag.
	const end = (): void => {
		armed = undefined;
		const current = drag;
		if (current === undefined) {
			return;
		}
		drag = undefined;
		shown = undefined;
		lastPoint = undefined;
		if (pendingIndicator !== undefined) {
			cancelAnimationFrame(pendingIndicator);
			pendingIndicator = undefined;
		}
		postIndicator(null, false);
		try {
			document.documentElement.releasePointerCapture(current.pointerId);
		} catch {
			// Already released (the pointer is gone).
		}
		onDragEnd();
	};

	const start = (event: PointerEvent): void => {
		armed = undefined;
		const target = dragged();
		if (target === undefined) {
			return;
		}
		try {
			document.documentElement.setPointerCapture(event.pointerId);
		} catch {
			// No capture: a move without the button still ends the drag.
		}
		// As a click does, so Escape reaches the frame.
		window.focus();
		swallowClick = true;
		onDragStart();
		const candidates = candidateWindow(target);
		const draggedIndex = candidates.indexOf(target);
		const parent = target.element.parentElement;
		const next: Drag = {
			pointerId: event.pointerId,
			dragged: target,
			candidates,
			draggedIndex,
			axis: 'y',
			dead: candidates.length < 2 || parent === null,
		};
		drag = next;
		if (parent === null || next.dead) {
			return;
		}
		const parentComputed = window.getComputedStyle(parent);
		const siblingComputed = candidates.map(({ element }) => window.getComputedStyle(element));
		next.axis = dropAxis({
			parentDisplay: parentComputed.display,
			flexDirection: parentComputed.flexDirection,
			elementDisplay: siblingComputed[draggedIndex]?.display ?? '',
			boxes: candidates.map(({ element }) => element.getBoundingClientRect()),
		});
		next.dead = orderDecoupled({
			parent: {
				display: parentComputed.display,
				flexDirection: parentComputed.flexDirection,
				flexWrap: parentComputed.flexWrap,
				gridAutoFlow: parentComputed.gridAutoFlow,
				direction: parentComputed.direction,
			},
			siblings: siblingComputed.map((computed) => ({
				order: computed.order,
				position: computed.position,
				float: computed.getPropertyValue('float'),
				gridRowStart: computed.gridRowStart,
				gridRowEnd: computed.gridRowEnd,
				gridColumnStart: computed.gridColumnStart,
				gridColumnEnd: computed.gridColumnEnd,
			})),
			axis: next.axis,
		});
		if (next.dead) {
			postIndicator(null, true);
			return;
		}
		lastPoint = { x: event.clientX, y: event.clientY };
		pendingIndicator = requestAnimationFrame(updateIndicator);
	};

	window.addEventListener(
		'pointerdown',
		(event) => {
			swallowClick = false;
			armed = undefined;
			const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
			if (!event.isTrusted || event.button !== 0 || !plain || drag !== undefined) {
				return;
			}
			const target = dragged();
			if (
				target !== undefined &&
				document.elementsFromPoint(event.clientX, event.clientY).includes(target.element)
			) {
				armed = { pointerId: event.pointerId, start: scaledClient(event), epoch: scaleEpoch() };
			}
		},
		options,
	);

	// Installed before picking's hover listener: a drag stops every move, so no hover meanwhile.
	window.addEventListener(
		'pointermove',
		(event) => {
			if (!event.isTrusted) {
				return;
			}
			if ((event.buttons & 1) === 0) {
				armed = undefined;
				end();
				return;
			}
			if (drag !== undefined) {
				event.stopImmediatePropagation();
				if (event.pointerId === drag.pointerId && !drag.dead) {
					lastPoint = { x: event.clientX, y: event.clientY };
					pendingIndicator ??= requestAnimationFrame(updateIndicator);
				}
				return;
			}
			const point = scaledClient(event);
			if (armed?.pointerId === event.pointerId && armed.epoch !== scaleEpoch()) {
				armed = { pointerId: event.pointerId, start: point, epoch: scaleEpoch() };
				return;
			}
			if (
				armed !== undefined &&
				event.pointerId === armed.pointerId &&
				Math.hypot(point.x - armed.start.x, point.y - armed.start.y) > START_DISTANCE
			) {
				event.stopImmediatePropagation();
				start(event);
			}
		},
		options,
	);

	window.addEventListener(
		'pointerup',
		(event) => {
			armed = undefined;
			if (!event.isTrusted || drag === undefined || event.pointerId !== drag.pointerId) {
				return;
			}
			const slot = drag.dead
				? undefined
				: currentSlot(drag, { x: event.clientX, y: event.clientY });
			const target = slot === undefined ? undefined : drag.candidates[slot.targetIndex];
			if (slot !== undefined && target !== undefined) {
				sendTrusted({
					type: FRAME_DROP_MESSAGE,
					sourceNumber: drag.dragged.sourceNumber,
					targetNumber: target.sourceNumber,
					position: slot.position,
				});
			}
			end();
		},
		options,
	);

	// A drop never re-picks the element under the pointer. Only a pointer click (detail > 0): a drag
	// ended without one (Escape, a release outside the frame) must not eat a later keyboard click.
	window.addEventListener(
		'click',
		(event) => {
			if (!event.isTrusted || !swallowClick || event.detail === 0) {
				return;
			}
			swallowClick = false;
			event.preventDefault();
			event.stopImmediatePropagation();
		},
		options,
	);

	// Mid-drag no key steps the pick, moves the element or reaches the chrome; Escape cancels.
	window.addEventListener(
		'keydown',
		(event) => {
			if (!event.isTrusted || drag === undefined) {
				return;
			}
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.key === 'Escape') {
				end();
			}
		},
		options,
	);

	window.addEventListener('pointercancel', end, options);
	window.addEventListener('lostpointercapture', end, options);

	// A release over the chrome never reaches the frame, nor ends its capture (F-480): the chrome
	// sends cd:drop-release instead, and also when another frame reports a hover (F-481: the frame
	// gets no event when the pointer leaves it for a sibling frame). The pointer left, so nothing drops.
	window.addEventListener('message', (event) => {
		if (event.source !== host || !event.isTrusted) {
			return;
		}
		if (parseChromeFrameMessage(event.data)?.type === DROP_RELEASE_MESSAGE) {
			end();
		}
	});

	return {
		cancel: (): void => {
			swallowClick = false;
			end();
		},
	};
};
