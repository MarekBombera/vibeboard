import {
	FRAME_PAN_MESSAGE,
	PAN_RELEASE_MESSAGE,
	parseChromeFrameMessage,
	postToChrome,
} from './frameMessages';

// The frame owns the middle button (13j-D2): a trusted middle drag pans the stage through cd:pan,
// and the design never sees a trusted middle-button event. Installed before comment picking, whose
// capture listeners stop presses in Edit and Comment.
// ponytail: deltas are in screen px; if the editor's zoom level makes screen px differ from the
// chrome's CSS px the pan runs at that ratio. Upgrade: the chrome scales by the ratio it measures.
export const installMiddlePan = (host: Window): void => {
	let panning: { lastScreenX: number; lastScreenY: number } | undefined;
	const options = { capture: true };

	// Screen coordinates: the iframe moves under the pointer as the stage pans. Drag-pan sign.
	const panTo = (event: { screenX: number; screenY: number }): void => {
		if (panning === undefined) {
			return;
		}
		const deltaX = panning.lastScreenX - event.screenX;
		const deltaY = panning.lastScreenY - event.screenY;
		panning = { lastScreenX: event.screenX, lastScreenY: event.screenY };
		if (deltaX !== 0 || deltaY !== 0) {
			postToChrome(host, { type: FRAME_PAN_MESSAGE, deltaX, deltaY });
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
			panning = { lastScreenX: event.screenX, lastScreenY: event.screenY };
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
				// A lost release can never leave a stuck pan.
				panning = undefined;
				return;
			}
			event.stopImmediatePropagation();
			panTo(event);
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
				panTo(event);
				panning = undefined;
			}
			blockMiddle(event);
		},
		options,
	);
	// mousedown carries the autoscroll default, mouseup / auxclick the Linux middle-click paste.
	for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) {
		window.addEventListener(type, blockMiddle, options);
	}
	const endPan = (): void => {
		panning = undefined;
	};
	// Under load the browser can deliver the release to the chrome, over the iframe element, so
	// the frame never sees it or the last move coalesced into it; the chrome sends it here (F-429).
	window.addEventListener('message', (event) => {
		if (event.source !== host) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message?.type === PAN_RELEASE_MESSAGE) {
			panTo(message);
			panning = undefined;
		}
	});
	window.addEventListener('pointercancel', endPan, options);
	window.addEventListener('lostpointercapture', endPan, options);
};
