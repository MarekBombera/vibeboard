export type FindReplaceEdit = { find: string; replace: string };

export type FindReplaceResult =
	| { ok: true; html: string }
	| { ok: false; refusal: 'not-found'; index: number }
	| { ok: false; refusal: 'ambiguous'; index: number; offsets: [number, number] };

/**
 * edit_artboard's splice rule: each find must occur exactly once (overlaps count) in the document
 * as the edits before it left it; replace lands literally (never String.prototype.replace, which
 * expands `$&`).
 */
export const applyFindReplaceEdits = (
	html: string,
	edits: readonly FindReplaceEdit[],
): FindReplaceResult => {
	let current = html;
	for (const [index, { find, replace }] of edits.entries()) {
		const first = current.indexOf(find);
		if (first === -1) {
			return { ok: false, refusal: 'not-found', index };
		}
		const second = current.indexOf(find, first + 1);
		if (second !== -1) {
			return { ok: false, refusal: 'ambiguous', index, offsets: [first, second] };
		}
		current = current.slice(0, first) + replace + current.slice(first + find.length);
	}
	return { ok: true, html: current };
};
