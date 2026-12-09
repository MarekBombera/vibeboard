import { clampNumber, MAX_STAGE_ZOOM, MIN_STAGE_ZOOM } from '../stageGeometry';
import { FRAME_ZOOM_MESSAGE, type FramePoint, parseChromeFrameMessage } from './frameMessages';

// The chrome's committed stage zoom (cd:zoom); 1 until the first one arrives.
let zoom = 1;

// The frame's copy of the stage zoom (13n2 Step 7). Installed once by the runtime.
export const installStageZoom = (host: Window): void => {
	window.addEventListener('message', (event) => {
		// A design's own dispatchEvent can fake the source, never isTrusted (F-471).
		if (event.source !== host || !event.isTrusted) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message?.type === FRAME_ZOOM_MESSAGE) {
			zoom = clampNumber({ value: message.zoom, min: MIN_STAGE_ZOOM, max: MAX_STAGE_ZOOM });
		}
	});
};

// The pointer in the chrome's screen px. Measured in Chromium (Step 7): inside the CSS-scaled iframe
// screenX is the iframe's screen origin (unscaled, it moves as the stage pans) plus clientX in frame
// px, so only the client part is scaled; exact even while a pan moves the iframe between events.
export const screenPoint = (event: {
	screenX: number;
	screenY: number;
	clientX: number;
	clientY: number;
}): FramePoint => ({
	x: event.screenX - event.clientX + event.clientX * zoom,
	y: event.screenY - event.clientY + event.clientY * zoom,
});
