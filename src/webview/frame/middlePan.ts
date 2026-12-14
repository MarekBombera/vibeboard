import {
	FRAME_PAN_MESSAGE,
	type FramePoint,
	type FrameMessage,
	PAN_CAPTURE_MESSAGE,
	PAN_MOVE_MESSAGE,
	PAN_RELEASE_MESSAGE,
	parseChromeFrameMessage,
	postToChrome,
} from './frameMessages';
import { PanMotion } from './stageZoom';

// The frame owns the middle button (13j-D2): a trusted middle drag pans the stage through cd:pan,
// and the design never sees a trusted middle-button event. Installed before comment picking, whose
// capture listeners stop presses in Edit and Comment.
// Drag-pan sign in chrome CSS px, including a final move coalesced into release.
export const installMiddlePan = (
	host: Window,
	port: MessagePort,
	sendTrusted: (message: FrameMessage) => void,
): void => {
	let panning: PanMotion | undefined;
	let lastTime = 0;
	let hover: PointerEvent | undefined;
	const endPan = (): void => {
		if (panning) {
			panning = undefined;
			sendTrusted({ type: PAN_CAPTURE_MESSAGE, active: false });
		}
	};
	const options = { capture: true };

	const postPan = (delta: FramePoint | undefined): void => {
		if (delta && (Math.abs(delta.x) >= 1e-6 || Math.abs(delta.y) >= 1e-6)) {
			postToChrome(host, { type: FRAME_PAN_MESSAGE, deltaX: delta.x, deltaY: delta.y });
		}
	};

	window.addEventListener(
		'pointerdown',
		(event) => {
			if (!event.isTrusted || event.button !== 1) {
				return;
			}
			// No preventDefault: cancelling pointerdown suppresses the compat mousedown / mouseup,
			// which carry the autoscroll and paste defaults blocked below.
			event.stopImmediatePropagation();
			try {
				document.documentElement.setPointerCapture(event.pointerId);
			} catch {
				// No capture: the buttons check below still ends the pan.
			}
			panning = new PanMotion(event, hover);
			hover = undefined;
			lastTime = performance.timeOrigin + event.timeStamp;
			sendTrusted({ type: PAN_CAPTURE_MESSAGE, active: true });
		},
		options,
	);

	window.addEventListener(
		'pointermove',
		(event) => {
			if (!event.isTrusted) {
				return;
			}
			if ((event.buttons & 4) === 0) {
				hover = event.buttons === 0 ? event : undefined;
				// A lost release can never leave a stuck pan.
				endPan();
				return;
			}
			event.stopImmediatePropagation();
			const time = performance.timeOrigin + event.timeStamp;
			if (time < lastTime) {
				return;
			}
			lastTime = time;
			postPan(panning?.move(event));
		},
		options,
	);

	// The held button rides on compat mouse moves, boundary events and raw updates too.
	const blockHeld = (event: Event): void => {
		if (!event.isTrusted || !(event instanceof MouseEvent) || (event.buttons & 4) === 0) {
			return;
		}
		event.stopImmediatePropagation();
	};
	for (const type of [
		'mousemove',
		'pointerover',
		'pointerout',
		'pointerenter',
		'pointerleave',
		'pointerrawupdate',
		'mouseover',
		'mouseout',
		'mouseenter',
		'mouseleave',
	] as const) {
		window.addEventListener(type, blockHeld, options);
	}

	const blockMiddle = (event: MouseEvent): void => {
		if (!event.isTrusted || event.button !== 1) {
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	window.addEventListener(
		'pointerup',
		(event) => {
			if (event.isTrusted && event.button === 1) {
				// The release point: a coalesced last move arrives only here.
				postPan(panning?.move(event, true));
				endPan();
			}
			blockMiddle(event);
		},
		options,
	);
	// mousedown carries the autoscroll default, mouseup / auxclick the Linux middle-click paste.
	for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) {
		window.addEventListener(type, blockMiddle, options);
	}
	port.onmessage = (event) => {
		if (!panning || !event.isTrusted) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message?.type === PAN_MOVE_MESSAGE && message.time > lastTime) {
			lastTime = message.time;
			postPan(panning.cross(message));
		}
	};
	// Under load the browser can deliver the release to the chrome, over the iframe element, so
	// the frame never sees it or the last move coalesced into it; the chrome sends it here (F-429).
	window.addEventListener('message', (event) => {
		if (event.source !== host || !event.isTrusted) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message?.type === PAN_RELEASE_MESSAGE) {
			// The chrome's own screen point: no zoom to undo.
			postPan(panning?.release(message));
			endPan();
		}
	});
	window.addEventListener('pointercancel', endPan, options);
	window.addEventListener('lostpointercapture', endPan, options);
};
