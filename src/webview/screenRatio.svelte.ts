import { FRAME_ZOOM_MESSAGE, type ChromeFrameMessage } from './frame/frameMessages';
import { readScreenRatio, saveScreenRatio } from './hostBridge.svelte';
import {
	nextScreenRatio,
	resetRatioAnchor,
	type RatioState,
	shouldPublishRatio,
	validRatio,
} from './screenRatio';

const saved = readScreenRatio();
let resolution = window.devicePixelRatio;
let sentRatio = $state(validRatio(saved.ratio) ? saved.ratio : 1);
let calibrated = $state(validRatio(saved.ratio) && saved.dpr === resolution);

export const zoomMessage = (zoom: number): ChromeFrameMessage => ({
	type: FRAME_ZOOM_MESSAGE,
	zoom,
	ratio: sentRatio,
	calibrated,
});

export const installScreenRatio = (): (() => void) => {
	let state: RatioState = { anchor: undefined, lastSample: undefined, ratio: undefined };
	let query: MediaQueryList;
	const watch = (): void => {
		query = window.matchMedia(`(resolution: ${resolution}dppx)`);
		query.addEventListener('change', invalidate);
	};
	const invalidate = (): void => {
		query.removeEventListener('change', invalidate);
		resolution = window.devicePixelRatio;
		state = resetRatioAnchor({ ...state, ratio: undefined });
		calibrated = false;
		saveScreenRatio(sentRatio, undefined);
		watch();
	};
	const measure = (event: PointerEvent): void => {
		if (
			!event.isTrusted ||
			!event.isPrimary ||
			event.pointerType !== 'mouse' ||
			event.buttons !== 0
		) {
			return;
		}
		if (resolution !== window.devicePixelRatio) {
			invalidate();
		}
		const { screenX, screenY, clientX, clientY } = event;
		const previous = state.ratio;
		state = nextScreenRatio(state, { screenX, screenY, clientX, clientY });
		if (state.ratio === undefined || (state.ratio === previous && calibrated)) {
			return;
		}
		if (!calibrated || shouldPublishRatio(state.ratio, sentRatio)) {
			sentRatio = state.ratio;
			calibrated = true;
			saveScreenRatio(sentRatio, resolution);
		}
	};
	watch();
	window.addEventListener('pointermove', measure, true);
	return () => {
		window.removeEventListener('pointermove', measure, true);
		query.removeEventListener('change', invalidate);
	};
};
