// The key rows a frame forwards to the chrome as cd:key. The only part of the key table the frame
// runtime imports, so it stays tiny, DOM-free and zod-free (no labels: shortcuts.ts adds them).

import type { FrameMode } from './frameMessages';

export type KeyInput = {
	key: string;
	code: string;
	shiftKey: boolean;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	repeat: boolean;
	isComposing: boolean;
};

// `letter`: event.key lowercased (Caps Lock N is N), exact Shift. `code`: event.code, exact Shift,
// so Shift+1 works on any layout. `char`: event.key, Shift ignored (`+` is shifted on US); the
// first char is the one shown. `named`: event.key; Shift ignored unless given. `mod` is Ctrl or
// Meta. A modifier a matcher does not name must be up. `forwardOnly`: the frame forwards it; the
// chrome's table drops it (in the chrome the editor's keybinding takes the key).
export type KeyMatcher =
	| { kind: 'letter'; letter: string; shift: boolean; mod?: boolean; forwardOnly?: true }
	| { kind: 'code'; code: string; shift: boolean }
	| { kind: 'char'; chars: readonly string[] }
	| { kind: 'named'; key: string; shift?: boolean; alt?: boolean };

export type ForwardRow = {
	id: string;
	keys: readonly KeyMatcher[];
	repeat: boolean;
	forwardedIn: readonly FrameMode[];
};

const EDIT_COMMENT = ['edit', 'comment'] as const;
const EVERY_MODE = ['interact', 'edit', 'comment'] as const;

const letter = (value: string, shift = false): KeyMatcher => ({
	kind: 'letter',
	letter: value,
	shift,
});

const shiftCode = (code: string): KeyMatcher => ({ kind: 'code', code, shift: true });

export const FORWARD_ROWS = [
	{ id: 'mode-interact', keys: [letter('v')], repeat: false, forwardedIn: EDIT_COMMENT },
	{ id: 'mode-edit', keys: [letter('e')], repeat: false, forwardedIn: EDIT_COMMENT },
	{ id: 'mode-comment', keys: [letter('c')], repeat: false, forwardedIn: EVERY_MODE },
	{ id: 'comments-panel', keys: [letter('c', true)], repeat: false, forwardedIn: EDIT_COMMENT },
	{ id: 'fit-all', keys: [shiftCode('Digit1')], repeat: false, forwardedIn: EDIT_COMMENT },
	{ id: 'zoom-selection', keys: [shiftCode('Digit2')], repeat: false, forwardedIn: EDIT_COMMENT },
	{ id: 'zoom-100', keys: [shiftCode('Digit0')], repeat: false, forwardedIn: EDIT_COMMENT },
	{
		id: 'zoom-in',
		keys: [{ kind: 'char', chars: ['+', '='] }],
		repeat: true,
		forwardedIn: EDIT_COMMENT,
	},
	{
		id: 'zoom-out',
		keys: [{ kind: 'char', chars: ['-'] }],
		repeat: true,
		forwardedIn: EDIT_COMMENT,
	},
	{ id: 'next-frame', keys: [letter('n')], repeat: true, forwardedIn: EDIT_COMMENT },
	{ id: 'prev-frame', keys: [letter('n', true)], repeat: true, forwardedIn: EDIT_COMMENT },
	{
		id: 'shortcuts',
		keys: [{ kind: 'char', chars: ['?'] }],
		repeat: false,
		forwardedIn: EDIT_COMMENT,
	},
	{
		id: 'undo',
		keys: [{ kind: 'letter', letter: 'z', shift: false, mod: true }],
		repeat: false,
		forwardedIn: EDIT_COMMENT,
	},
	{
		id: 'redo',
		keys: [{ kind: 'letter', letter: 'z', shift: true, mod: true }],
		repeat: false,
		forwardedIn: EDIT_COMMENT,
	},
	{
		id: 'escape',
		keys: [{ kind: 'named', key: 'Escape' }],
		repeat: false,
		forwardedIn: EVERY_MODE,
	},
	// 13g2: Go to. A frame's keydown never reaches the editor, so the frame forwards the
	// vibeboard.goTo chord too.
	// ponytail: the forwarded chord ignores a user rebind of vibeboard.goTo, and on macOS
	// Ctrl+Shift+O forwards too (`mod` is Ctrl or Meta). Upgrade path: a platform-specific mod
	// matcher.
	{
		id: 'go-to',
		keys: [letter('g'), { kind: 'letter', letter: 'o', shift: true, mod: true, forwardOnly: true }],
		repeat: false,
		forwardedIn: EDIT_COMMENT,
	},
	// 13m: delete the Edit pick. Edit only: in Interact the design keeps its own Backspace.
	{
		id: 'element-delete',
		keys: [
			{ kind: 'named', key: 'Backspace' },
			{ kind: 'named', key: 'Delete' },
		],
		repeat: false,
		forwardedIn: ['edit'],
	},
	// 13n1: move the Edit pick past its adjacent element sibling.
	{
		id: 'element-move-earlier',
		keys: [{ kind: 'named', key: 'ArrowUp', shift: false, alt: true }],
		repeat: false,
		forwardedIn: ['edit'],
	},
	{
		id: 'element-move-later',
		keys: [{ kind: 'named', key: 'ArrowDown', shift: false, alt: true }],
		repeat: false,
		forwardedIn: ['edit'],
	},
] as const satisfies readonly ForwardRow[];

export type FrameForwardId = (typeof FORWARD_ROWS)[number]['id'];

export const FRAME_FORWARD_IDS = FORWARD_ROWS.map((row) => row.id) as [
	FrameForwardId,
	...FrameForwardId[],
];

// The keys only a person may send: the frame posts them only over its key port, for a trusted
// keydown, and the chrome drops them from a window message (a design's script can post those).
export const PORT_ONLY_KEYS: ReadonlySet<FrameForwardId> = new Set<FrameForwardId>([
	'element-delete',
	'element-move-earlier',
	'element-move-later',
]);

export const matchesKey = (matcher: KeyMatcher, input: KeyInput): boolean => {
	const mod = input.ctrlKey || input.metaKey;
	switch (matcher.kind) {
		case 'letter':
			return (
				input.key.toLowerCase() === matcher.letter &&
				input.shiftKey === matcher.shift &&
				mod === (matcher.mod ?? false) &&
				!input.altKey
			);
		case 'code':
			return (
				input.code === matcher.code && input.shiftKey === matcher.shift && !mod && !input.altKey
			);
		case 'char':
			return matcher.chars.includes(input.key) && !mod && !input.altKey;
		case 'named':
			return (
				input.key === matcher.key &&
				(matcher.shift === undefined || input.shiftKey === matcher.shift) &&
				input.altKey === (matcher.alt ?? false) &&
				!mod
			);
	}
};

// Code matchers first (de-DE Shift+0 types `=`, which must stay 100%, not zoom in), then the
// rest in table order; the first match wins. Composing and forbidden repeats never match.
export const matchRow = <Row extends ForwardRow>(
	rows: readonly Row[],
	input: KeyInput,
): Row | undefined => {
	if (input.isComposing) {
		return undefined;
	}
	const byCode = rows.find((row) =>
		row.keys.some((matcher) => matcher.kind === 'code' && matchesKey(matcher, input)),
	);
	const row =
		byCode ??
		rows.find((candidate) =>
			candidate.keys.some((matcher) => matcher.kind !== 'code' && matchesKey(matcher, input)),
		);
	return row === undefined || (input.repeat && !row.repeat) ? undefined : row;
};

// The row a frame in `mode` forwards for this key, if any. A KeyboardEvent is a KeyInput.
export const frameForwardId = (input: KeyInput, mode: FrameMode): FrameForwardId | undefined => {
	const row = matchRow(FORWARD_ROWS, input);
	return row !== undefined && (row.forwardedIn as readonly FrameMode[]).includes(mode)
		? row.id
		: undefined;
};
