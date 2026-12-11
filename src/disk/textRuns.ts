import { MAX_EDIT_TEXT_CHARS, MAX_INLINE_DEPTH, MAX_INLINE_ELEMENTS } from './layout';

// In-place text edit rules shared by the frame runtime, the chrome and the edit core. Tiny and
// import-free past layout.ts: the runtime every artboard copy and exported canvas.html embeds
// bundles this file.

const LONE_SURROGATE = /\p{Cs}/u;

export const hasLoneSurrogate = (text: string): boolean => LONE_SURROGATE.test(text);

export const hasRefusedControl = (text: string): boolean => {
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index);
		if ((code < 0x20 && code !== 0x09) || code === 0x7f) {
			return true;
		}
	}
	return false;
};

// An in-place text edit's content (frame, chrome and host share these rules): text, and numbered
// inline elements (`src`: the element's data-cd-src) with their own runs. Canonical: no empty string
// and no two strings side by side.
export type TextRun = string | { src: number; runs: TextRun[] };

export const NO_BREAK_SPACE = String.fromCodePoint(0xa0);

// Any character HTML does not treat as whitespace.
export const NOT_ASCII_WHITESPACE = /[^\t\n\f\r ]/;

export const canonicalRuns = (runs: readonly TextRun[]): TextRun[] => {
	const out: TextRun[] = [];
	for (const run of runs) {
		const last = out.at(-1);
		if (typeof run !== 'string') {
			out.push({ src: run.src, runs: canonicalRuns(run.runs) });
		} else if (typeof last === 'string') {
			out[out.length - 1] = `${last}${run}`;
		} else if (run !== '') {
			out.push(run);
		}
	}
	return out;
};

export const runsText = (runs: readonly TextRun[]): string =>
	runs.map((run) => (typeof run === 'string' ? run : runsText(run.runs))).join('');

// The runs show some text: an in-place edit needs it, and an element emptied of it is removed.
export const holdsText = (runs: readonly TextRun[]): boolean =>
	NOT_ASCII_WHITESPACE.test(runsText(runs));

export const sameRuns = (left: readonly TextRun[], right: readonly TextRun[]): boolean =>
	JSON.stringify(left) === JSON.stringify(right);

const isRunElement = (value: unknown): value is { src: number; runs: unknown } => {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return false;
	}
	const keys = Object.keys(value);
	const { src } = value as { src?: unknown };
	return (
		keys.length === 2 &&
		keys.includes('src') &&
		keys.includes('runs') &&
		typeof src === 'number' &&
		Number.isSafeInteger(src) &&
		src >= 0
	);
};

// Tab and newline pass (pasted lines, the source's own indentation); other controls do not.
const hasRefusedRunControl = (text: string): boolean =>
	text.split('\n').some((line) => hasRefusedControl(line));

const textsOk = (runs: readonly TextRun[]): boolean =>
	runs.every((run) =>
		typeof run === 'string'
			? !hasLoneSurrogate(run) && !hasRefusedRunControl(run)
			: textsOk(run.runs),
	);

// Untrusted input to a canonical run tree, or undefined: a bad shape, an element deeper than
// MAX_INLINE_DEPTH (the target's own children are depth 1) or past MAX_INLINE_ELEMENTS, more than
// MAX_EDIT_TEXT_CHARS of text, a lone surrogate or a refused control character.
export const checkTextRuns = (value: unknown): TextRun[] | undefined => {
	let elements = 0;
	const walk = (list: unknown, depth: number): TextRun[] | undefined => {
		if (!Array.isArray(list)) {
			return undefined;
		}
		const out: TextRun[] = [];
		// Array.from fills holes with undefined, which fails below.
		for (const item of Array.from(list as unknown[])) {
			if (typeof item === 'string') {
				out.push(item);
				continue;
			}
			elements += 1;
			if (!isRunElement(item) || depth > MAX_INLINE_DEPTH || elements > MAX_INLINE_ELEMENTS) {
				return undefined;
			}
			const runs = walk(item.runs, depth + 1);
			if (runs === undefined) {
				return undefined;
			}
			out.push({ src: item.src, runs });
		}
		return out;
	};
	const runs = walk(value, 1);
	if (runs === undefined) {
		return undefined;
	}
	const canonical = canonicalRuns(runs);
	return runsText(canonical).length <= MAX_EDIT_TEXT_CHARS && textsOk(canonical)
		? canonical
		: undefined;
};

// Chromium types U+00A0 for a space at a text edge. When the text held none as editing began,
// each one typed becomes a plain space, in the frame's copy and on disk alike.
// ponytail: per sentence, not per gap or character; a deliberately typed no-break space in a
// sentence that held none is lost. Upgrade path: a per-character diff against the live text.
export const typedRuns = ({
	live,
	typed,
}: {
	live: readonly TextRun[];
	typed: readonly TextRun[];
}): TextRun[] => {
	if (runsText(live).includes(NO_BREAK_SPACE)) {
		return canonicalRuns(typed);
	}
	const plain = (runs: readonly TextRun[]): TextRun[] =>
		runs.map((run) =>
			typeof run === 'string'
				? run.replaceAll(NO_BREAK_SPACE, ' ')
				: { src: run.src, runs: plain(run.runs) },
		);
	return canonicalRuns(plain(typed));
};
