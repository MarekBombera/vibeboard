import {
	clampNumber,
	MAX_STAGE_ZOOM,
	MIN_STAGE_ZOOM,
	MIN_SCREEN_RATIO,
	MAX_SCREEN_RATIO,
} from '../stageGeometry';
import { FRAME_ZOOM_MESSAGE, type FramePoint, parseChromeFrameMessage } from './frameMessages';

type Pointer = Pick<MouseEvent, 'screenX' | 'screenY' | 'clientX' | 'clientY'>;
type Model = 'direct' | 'corrected';
let zoom = 1;
let ratio = 1;
let calibrated = false;
let epoch = 0;
let resolution = globalThis.devicePixelRatio;

export const scaleEpoch = (): number => {
	if (resolution !== globalThis.devicePixelRatio) {
		resolution = globalThis.devicePixelRatio;
		calibrated = false;
		epoch++;
	}
	return epoch;
};

export const installStageZoom = (host: Window): void => {
	window.addEventListener('message', (event) => {
		if (event.source !== host || !event.isTrusted) {
			return;
		}
		const message = parseChromeFrameMessage(event.data);
		if (message?.type !== FRAME_ZOOM_MESSAGE) {
			return;
		}
		scaleEpoch();
		const nextZoom = clampNumber({ value: message.zoom, min: MIN_STAGE_ZOOM, max: MAX_STAGE_ZOOM });
		const nextRatio = clampNumber({
			value: message.ratio,
			min: MIN_SCREEN_RATIO,
			max: MAX_SCREEN_RATIO,
		});
		if (zoom !== nextZoom || ratio !== nextRatio || calibrated !== message.calibrated) {
			zoom = nextZoom;
			ratio = nextRatio;
			calibrated = message.calibrated;
			epoch++;
		}
	});
};

export const scaledClient = (event: Pick<Pointer, 'clientX' | 'clientY'>): FramePoint => ({
	x: event.clientX * zoom,
	y: event.clientY * zoom,
});

// Cursor includes the CSS transform in screen coordinates. Some Chromium frames
// report origin + unscaled client instead. Both paths yield chrome CSS px plus a constant.
/** @internal */
export const screenPoint = (event: Pointer, model: Model, scale = ratio): FramePoint => ({
	x: event.screenX / scale + (model === 'direct' ? 0 : (zoom - 1) * event.clientX),
	y: event.screenY / scale + (model === 'direct' ? 0 : (zoom - 1) * event.clientY),
});

const difference = (from: FramePoint, to: FramePoint): FramePoint => ({
	x: from.x - to.x,
	y: from.y - to.y,
});

export class PanMotion {
	#epoch = scaleEpoch();
	#anchor: Pointer;
	#model: Model | undefined;
	#scale = ratio;
	// ponytail: after an editor zoom change the fallback estimates the scale from
	// a short sweep. Replace it with direct calibration if the host exposes the ratio.
	#sample: Pointer | undefined;
	#probe: { horizontal: boolean; slope: number; shift: FramePoint } | undefined;
	#crossing: FramePoint | undefined;
	constructor(event: Pointer, hover?: Pointer) {
		this.#anchor = event;
		if (
			hover &&
			hover.clientX === event.clientX &&
			hover.clientY === event.clientY &&
			Math.abs(hover.screenX - event.screenX) <= 1 &&
			Math.abs(hover.screenY - event.screenY) <= 1
		) {
			this.#sample = hover;
		}
	}

	#reset = (event: Pointer): void => {
		this.#epoch = epoch;
		this.#model = undefined;
		this.#sample = undefined;
		this.#probe = undefined;
		this.#crossing = undefined;
		this.#anchor = event;
		this.#scale = ratio;
	};

	move = (event: Pointer, release = false): FramePoint | undefined => {
		if (this.#epoch !== scaleEpoch()) {
			this.#reset(event);
			return undefined;
		}
		this.#crossing = undefined;
		const start = this.#anchor;
		if (this.#model !== undefined) {
			this.#anchor = event;
			return difference(
				screenPoint(start, this.#model, this.#scale),
				screenPoint(event, this.#model, this.#scale),
			);
		}
		const shift = difference(scaledClient(start), scaledClient(event));
		// Press coordinates can be rounded even when moves have subpixel precision.
		// Estimate a slope only between two moves in the stationary frame.
		const sample = this.#sample ?? start;
		const dx = sample.clientX - event.clientX;
		const dy = sample.clientY - event.clientY;
		const horizontal = this.#probe?.horizontal ?? Math.abs(dx) >= Math.abs(dy);
		const client = horizontal ? dx : dy;
		const screen = horizontal ? sample.screenX - event.screenX : sample.screenY - event.screenY;
		if (this.#probe) {
			// Before the first pan, slope = r*k with k = zoom or 1. After it,
			// Δscreen/slope − Δclient isolates the applied iframe displacement / k.
			const probe = this.#probe;
			const applied = screen / probe.slope - client;
			const expected = horizontal ? probe.shift.x : probe.shift.y;
			const direct = Math.abs(applied * zoom - expected);
			const corrected = Math.abs(applied - expected);
			const unseen = Math.abs(applied) * Math.min(zoom, 1);
			if (unseen <= Math.min(direct, corrected)) {
				return release ? difference(shift, probe.shift) : undefined;
			}
			this.#model = direct < corrected ? 'direct' : 'corrected';
			this.#scale = clampNumber({
				value: probe.slope / (this.#model === 'direct' ? zoom : 1),
				min: MIN_SCREEN_RATIO,
				max: MAX_SCREEN_RATIO,
			});
			this.#anchor = event;
			return shift;
		}
		if (release) {
			return shift;
		}
		if (zoom === 1) {
			this.#model = 'direct';
		} else {
			const matches = (prediction: number): boolean =>
				Math.abs(screen / ratio - prediction) <= 1 / ratio + 0.01 * Math.abs(prediction);
			const direct = matches(client * zoom);
			const corrected = matches(client);
			if (calibrated && direct !== corrected) {
				this.#model = direct ? 'direct' : 'corrected';
			} else {
				const travel = horizontal ? shift.x : shift.y;
				if (
					!this.#sample ||
					Math.abs(client * zoom) < 2 ||
					Math.abs(travel) < 4 ||
					!(screen / client > 0)
				) {
					this.#sample ??= event;
					return undefined;
				}
				this.#probe = { horizontal, slope: screen / client, shift };
				return shift;
			}
		}
		this.#anchor = event;
		return shift;
	};

	// Outside the iframe Chromium can deliver only a chrome move, even during capture.
	// Keep the grabbed local point fixed as the iframe catches up to the hand.
	cross = (event: FramePoint & Pick<Pointer, 'screenX' | 'screenY'>): FramePoint | undefined => {
		if (this.#epoch !== scaleEpoch()) {
			this.#reset({
				screenX: event.screenX,
				screenY: event.screenY,
				clientX: event.x / zoom,
				clientY: event.y / zoom,
			});
			this.#crossing = { x: event.screenX / ratio, y: event.screenY / ratio };
			return undefined;
		}
		const point = { x: event.screenX / this.#scale, y: event.screenY / this.#scale };
		const delta = this.#crossing
			? difference(this.#crossing, point)
			: (this.release(event) ?? difference(scaledClient(this.#anchor), event));
		this.#crossing = point;
		this.#anchor = {
			clientX: this.#anchor.clientX,
			clientY: this.#anchor.clientY,
			screenX: this.#anchor.screenX - delta.x * this.#scale,
			screenY: this.#anchor.screenY - delta.y * this.#scale,
		};
		this.#probe = undefined;
		this.#sample = undefined;
		return delta;
	};

	release = (event: Pick<Pointer, 'screenX' | 'screenY'>): FramePoint | undefined => {
		if (this.#epoch === scaleEpoch() && this.#crossing) {
			return difference(this.#crossing, {
				x: event.screenX / this.#scale,
				y: event.screenY / this.#scale,
			});
		}
		// Pinch zoom can scale only the outer document. A release in a different
		// screen space cannot be subtracted from the last frame point.
		if (
			this.#epoch !== scaleEpoch() ||
			!this.#model ||
			(this.#model === 'corrected' && (!calibrated || this.#scale !== ratio))
		) {
			return undefined;
		}
		return difference(screenPoint(this.#anchor, this.#model, this.#scale), {
			x: event.screenX / this.#scale,
			y: event.screenY / this.#scale,
		});
	};
}
