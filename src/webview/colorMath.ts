// The colour picker's math: hex in and out, HSV for the controls, slider key steps, recents.
// Pure: no DOM (the canvas read of any CSS colour is cssColor.ts).

// Channels 0-255 integers, alpha 0-1.
export type Rgba = { red: number; green: number; blue: number; alpha: number };

// Hue 0-360, the rest 0-1. The picker holds this as its state, so a grey keeps its hue.
export type Hsva = { hue: number; saturation: number; value: number; alpha: number };

export const MAX_RECENT_COLORS = 8;

export const rgbaToHsva = ({ red, green, blue, alpha }: Rgba): Hsva => {
	const [redShare, greenShare, blueShare] = [red / 255, green / 255, blue / 255];
	const max = Math.max(redShare, greenShare, blueShare);
	const delta = max - Math.min(redShare, greenShare, blueShare);
	let hue = 0;
	if (delta > 0) {
		if (max === redShare) {
			hue = ((greenShare - blueShare) / delta) % 6;
		} else if (max === greenShare) {
			hue = (blueShare - redShare) / delta + 2;
		} else {
			hue = (redShare - greenShare) / delta + 4;
		}
		hue = (hue * 60 + 360) % 360;
	}
	return { hue, saturation: max === 0 ? 0 : delta / max, value: max, alpha };
};

export const hsvaToRgba = ({ hue, saturation, value, alpha }: Hsva): Rgba => {
	// The standard HSV-to-RGB channel formula; offset 5, 3, 1 picks red, green, blue.
	const channel = (offset: number): number => {
		const sector = (offset + hue / 60) % 6;
		return Math.round(
			255 * (value - value * saturation * Math.max(0, Math.min(sector, 4 - sector, 1))),
		);
	};
	return { red: channel(5), green: channel(3), blue: channel(1), alpha };
};

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export const parseHex = (text: string): Rgba | undefined => {
	const digits = HEX.exec(text)?.[1];
	if (digits === undefined) {
		return undefined;
	}
	const full = digits.length <= 4 ? digits.replaceAll(/./g, '$&$&') : digits;
	const byte = (index: number): number => Number.parseInt(full.slice(index * 2, index * 2 + 2), 16);
	return {
		red: byte(0),
		green: byte(1),
		blue: byte(2),
		alpha: full.length === 8 ? byte(3) / 255 : 1,
	};
};

const hexByte = (byte: number): string => byte.toString(16).padStart(2, '0');

export const formatHex = ({ red, green, blue, alpha }: Rgba): string => {
	const alphaByte = Math.round(alpha * 255);
	const rgb = `#${hexByte(red)}${hexByte(green)}${hexByte(blue)}`;
	return alphaByte === 255 ? rgb : `${rgb}${hexByte(alphaByte)}`;
};

export const canonicalHex = (text: string): string | undefined => {
	const rgba = parseHex(text);
	return rgba === undefined ? undefined : formatHex(rgba);
};

// A slider key on an integer display unit; undefined for a key the slider does not use.
export const stepValue = ({
	value,
	key,
	shift,
	min,
	max,
}: {
	value: number;
	key: string;
	shift: boolean;
	min: number;
	max: number;
}): number | undefined => {
	const arrow = shift ? 10 : 1;
	const steps: Record<string, number> = {
		ArrowLeft: -arrow,
		ArrowDown: -arrow,
		ArrowRight: arrow,
		ArrowUp: arrow,
		PageDown: -10,
		PageUp: 10,
	};
	let next: number;
	if (key === 'Home') {
		next = min;
	} else if (key === 'End') {
		next = max;
	} else if (Object.hasOwn(steps, key)) {
		next = value + (steps[key] ?? 0);
	} else {
		return undefined;
	}
	return Math.min(max, Math.max(min, Math.round(next)));
};

// Newest first, no repeats, at most MAX_RECENT_COLORS. `hex` is already canonical.
export const pushRecent = (list: readonly string[], hex: string): string[] =>
	[hex, ...list.filter((entry) => entry !== hex)].slice(0, MAX_RECENT_COLORS);
