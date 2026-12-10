import type { Rgba } from './colorMath';

// Reads any CSS colour the browser can paint (oklch(), color(), names) as sRGB channels.
// ponytail: wide-gamut colours clip to sRGB, and canvas storage is premultiplied 8-bit, so a very
// low alpha quantizes the channels and alpha 0 loses them. Upgrade: a display-p3 canvas and a CSS
// Color 4 parser once disk takes non-hex colours.
let context: CanvasRenderingContext2D | null | undefined;

export const readCssColor = (css: string): Rgba | undefined => {
	if (context === undefined) {
		const canvas = document.createElement('canvas');
		canvas.width = 1;
		canvas.height = 1;
		context = canvas.getContext('2d', { willReadFrequently: true });
	}
	if (context === null || css === '') {
		return undefined;
	}
	// An invalid colour leaves fillStyle as it was: two different starts tell it apart.
	context.fillStyle = '#000000';
	context.fillStyle = css;
	const fromBlack = context.fillStyle;
	context.fillStyle = '#ffffff';
	context.fillStyle = css;
	if (context.fillStyle !== fromBlack) {
		return undefined;
	}
	context.clearRect(0, 0, 1, 1);
	context.fillRect(0, 0, 1, 1);
	const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
	return { red, green, blue, alpha: alpha / 255 };
};
