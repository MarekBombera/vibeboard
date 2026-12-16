// 13m element-delete rules (pure): what the chrome refuses before sending, the element's short
// label, the toast text and when an undo's re-pick pans. EditState does the I/O.

import {
	FRAME_DROP_MESSAGE,
	FRAME_PASTE_REQUEST_MESSAGE,
	FRAME_PICK_MESSAGE,
	PAN_CAPTURE_MESSAGE,
	FRAME_KEY_MESSAGE,
	FRAME_TEXT_COMMIT_MESSAGE,
	type FrameMessage,
	type FrameRect,
} from './frame/frameMessages';
import { PORT_ONLY_KEYS } from './frame/forwardKeys';

// element-delete, element-move-earlier, element-move-later, a drag's cd:drop (13n2), an in-place
// text edit's cd:text-commit, a middle press's cd:pan-capture, a paste's cd:paste-request (15d) and
// every cd:pick (F-415) are accepted
// only over the frame's key port, never as a window message (a design's script can post those). A
// window cd:pick only releases its port twin (hostBridge.svelte.ts).
// runtime.ts sends them on its key channel; hostBridge.svelte.ts routes both.
export const isPortOnlyMessage = (message: FrameMessage): boolean =>
	message.type === PAN_CAPTURE_MESSAGE ||
	message.type === FRAME_PICK_MESSAGE ||
	message.type === FRAME_DROP_MESSAGE ||
	message.type === FRAME_TEXT_COMMIT_MESSAGE ||
	message.type === FRAME_PASTE_REQUEST_MESSAGE ||
	(message.type === FRAME_KEY_MESSAGE && PORT_ONLY_KEYS.has(message.key));

// The host's not-removable copy (EDIT_REFUSED_MESSAGES), pinned equal by the test.
const NOT_REMOVABLE_COPY = 'This element cannot be deleted here. Ask the Agent to remove it.';

const PAGE_PICK_COPY = 'The whole frame cannot be deleted here. Use Delete Frame on its title.';

// undefined: the pick can be sent as a delete.
export const deleteRefusal = (pick: {
	isPage: boolean;
	edit?: { sourceNumber: number | null; sharedNumber: boolean } | undefined;
}): string | undefined => {
	if (pick.isPage) {
		return PAGE_PICK_COPY;
	}
	return pick.edit === undefined || pick.edit.sourceNumber === null || pick.edit.sharedNumber
		? NOT_REMOVABLE_COPY
		: undefined;
};

const COMBINATOR = new Set([' ', '>', '+', '~', '\t', '\n']);

// The selector's last compound step: split at unescaped combinators outside brackets and parens.
const lastStep = (selector: string): string => {
	let start = 0;
	let depth = 0;
	for (let index = 0; index < selector.length; index += 1) {
		const character = selector.charAt(index);
		if (character === '\\') {
			index += 1;
		} else if (character === '[' || character === '(') {
			depth += 1;
		} else if (character === ']' || character === ')') {
			depth -= 1;
		} else if (depth === 0 && COMBINATOR.has(character)) {
			start = index + 1;
		}
	}
	return selector.slice(start);
};

// The first `#id` or `.class` of a step, its escapes removed (`.md\:flex` is `.md:flex`).
const firstName = (step: string): string | undefined => {
	let depth = 0;
	for (let index = 0; index < step.length; index += 1) {
		const character = step.charAt(index);
		if (character === '\\') {
			index += 1;
		} else if (character === '[' || character === '(') {
			depth += 1;
		} else if (character === ']' || character === ')') {
			depth -= 1;
		} else if (depth === 0 && (character === '#' || character === '.')) {
			let end = index + 1;
			while (end < step.length && !'.#:[('.includes(step.charAt(end))) {
				end += step.charAt(end) === '\\' ? 2 : 1;
			}
			const name = step.slice(index + 1, end).replaceAll(/\\(.)/gu, '$1');
			return name === '' ? undefined : `${character}${name}`;
		}
	}
	return undefined;
};

// `section.hero`, `button#buy`, else the tag.
export const elementLabel = ({
	tagName,
	selector,
}: {
	tagName: string;
	selector: string | null;
}): string => `${tagName}${selector === null ? '' : (firstName(lastStep(selector)) ?? '')}`;

export const deleteToastText = ({
	label,
	lostComments,
}: {
	label: string;
	lostComments: number | undefined;
}): string => {
	if (lostComments === undefined || lostComments <= 0) {
		return `Deleted ${label}`;
	}
	const lost =
		lostComments === 1 ? '1 comment lost its target' : `${lostComments} comments lost their target`;
	return `Deleted ${label} · ${lost}`;
};

export type PendingPan = { frameId: string; sourceNumber: number };

// After cd:pick-source: the frame's next cd:pick ends the wait; it is the restored element's answer
// (pan to its box) only for that source number, not a re-post, with a non-empty box. A frame with
// no match answers nothing, so the user's next pick of another element must not pan.
export const repickPanRect = (
	pending: PendingPan,
	message: {
		rect: FrameRect | null;
		repost: boolean;
		edit?: { sourceNumber: number | null } | undefined;
	},
): FrameRect | undefined => {
	const { rect } = message;
	return message.edit?.sourceNumber === pending.sourceNumber &&
		!message.repost &&
		rect !== null &&
		rect.width > 0 &&
		rect.height > 0
		? rect
		: undefined;
};
