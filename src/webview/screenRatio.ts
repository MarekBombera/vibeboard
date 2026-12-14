import { MIN_SCREEN_RATIO, MAX_SCREEN_RATIO } from './stageGeometry';

const RATIO_SAMPLE_PX = 128;
const RATIO_AGREEMENT = 0.02;
export type RatioPoint = Pick<MouseEvent, 'screenX' | 'screenY' | 'clientX' | 'clientY'>;
export type RatioState = {
	anchor: RatioPoint | undefined;
	lastSample: number | undefined;
	ratio: number | undefined;
};

export const validRatio = (value: unknown): value is number =>
	typeof value === 'number' && value >= MIN_SCREEN_RATIO && value <= MAX_SCREEN_RATIO;

export const resetRatioAnchor = (state: RatioState): RatioState => ({
	anchor: undefined,
	lastSample: undefined,
	ratio: state.ratio,
});

export const nextScreenRatio = (state: RatioState, point: RatioPoint): RatioState => {
	const { anchor, lastSample, ratio } = state;
	if (!anchor) {
		return { ...state, anchor: point };
	}
	const horizontal = point.clientX - anchor.clientX;
	const vertical = point.clientY - anchor.clientY;
	const useX = Math.abs(horizontal) >= Math.abs(vertical);
	const distance = useX ? horizontal : vertical;
	if (Math.abs(distance) < RATIO_SAMPLE_PX) {
		return state;
	}
	const sample =
		(useX ? point.screenX - anchor.screenX : point.screenY - anchor.screenY) / distance;
	if (!validRatio(sample)) {
		return { anchor: point, lastSample: undefined, ratio };
	}
	const agree =
		lastSample !== undefined && Math.abs(sample - lastSample) / lastSample <= RATIO_AGREEMENT;
	return { anchor: point, lastSample: sample, ratio: agree ? (sample + lastSample) / 2 : ratio };
};

export const shouldPublishRatio = (sample: number, sent: number): boolean =>
	Math.abs(sample - sent) / sent > 0.001;
