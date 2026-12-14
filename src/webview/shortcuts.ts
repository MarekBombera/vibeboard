// The one key table (13g): the chrome's key handler, tooltips, aria-keyshortcuts, the `?` sheet
// and the Edit hint all read it. The frame forward list is its runtime-safe half (forwardKeys.ts).
// Later items add rows here; they never pick keys alone.

import {
	FORWARD_ROWS,
	type ForwardRow,
	type FrameForwardId,
	type KeyInput,
	type KeyMatcher,
	matchRow,
} from './frame/forwardKeys';
import type { FrameMode } from './frame/frameMessages';
import type { WidthStep } from './panelWidths';

export type Platform = 'mac' | 'other';

// anywhere: chrome focus outside text entry and overlays (DesignPage). frame-stop: only on a
// frame's stop, its stage label (Stage). in-frame: only inside the frame (the runtime's picking
// blocker); listed for the sheet and the hint. handle: only on a focused side-panel resize handle
// (matchHandleKey).
type Scope = 'anywhere' | 'frame-stop' | 'in-frame' | 'handle';

type Group = 'General' | 'View' | 'Frames' | 'Selection';

type ChromeOnlyId =
	| 'frame-enter'
	| 'frame-rename'
	| 'frame-delete'
	| 'frame-nudge'
	| 'frame-width'
	| 'pick-parent'
	| 'pick-child'
	| 'pick-prev'
	| 'pick-next'
	| 'panel-resize'
	| 'panel-resize-ends';

export type ShortcutId = FrameForwardId | ChromeOnlyId;

type Shortcut = Omit<ForwardRow, 'id'> & {
	id: ShortcutId;
	scope: Scope;
	phase: 'capture' | 'bubble';
	label: string;
	group: Group;
	hint?: string;
};

type Meta = Pick<Shortcut, 'scope' | 'phase' | 'label' | 'group'>;

const anywhere = (label: string, group: Group): Meta => ({
	scope: 'anywhere',
	phase: 'bubble',
	label,
	group,
});

const FORWARD_META: Record<FrameForwardId, Meta & { hint?: string }> = {
	'mode-interact': anywhere('Interact mode', 'General'),
	'mode-edit': anywhere('Edit mode', 'General'),
	'mode-comment': anywhere('Comment mode', 'General'),
	'comments-panel': anywhere('Comments panel', 'General'),
	'fit-all': anywhere('Fit all', 'View'),
	'zoom-selection': anywhere('Zoom to selection', 'View'),
	'zoom-100': anywhere('Zoom to 100%', 'View'),
	'zoom-in': anywhere('Zoom in', 'View'),
	'zoom-out': anywhere('Zoom out', 'View'),
	'next-frame': anywhere('Next frame', 'View'),
	'prev-frame': anywhere('Previous frame', 'View'),
	shortcuts: anywhere('Keyboard shortcuts', 'General'),
	// Capture: a Cmd/Ctrl+Z taken stops before VS Code's own webview keydown routing on the window.
	undo: { scope: 'anywhere', phase: 'capture', label: 'Undo', group: 'General' },
	redo: { scope: 'anywhere', phase: 'capture', label: 'Redo', group: 'General' },
	escape: { ...anywhere('Step back (deselect, leave mode)', 'General'), hint: 'Esc deselect' },
	'go-to': anywhere('Go to page or frame', 'General'),
	// Forwarded by an Edit frame and matched on a frame stop; never from a chrome control (D1).
	'element-delete': {
		scope: 'frame-stop',
		phase: 'bubble',
		label: 'Delete the selected element (Edit)',
		group: 'Selection',
		hint: '⌫ delete',
	},
	// 13n1: as element-delete. The hint names the pair once, spelled out: one string per platform.
	'element-move-earlier': {
		scope: 'frame-stop',
		phase: 'bubble',
		label: 'Move the selected element earlier (Edit)',
		group: 'Selection',
		hint: 'Alt+↑↓ move',
	},
	'element-move-later': {
		scope: 'frame-stop',
		phase: 'bubble',
		label: 'Move the selected element later (Edit)',
		group: 'Selection',
	},
};

const arrow = (key: string, alt = false): KeyMatcher => ({ kind: 'named', key, alt });

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const;

const plainArrow = (key: string): KeyMatcher => ({ kind: 'named', key, shift: false });

const chromeOnly = (
	row: Omit<Shortcut, 'phase' | 'repeat' | 'forwardedIn'> & { repeat?: boolean },
): Shortcut => ({ phase: 'bubble', forwardedIn: [], ...row, repeat: row.repeat ?? false });

export const SHORTCUTS: readonly Shortcut[] = [
	// forwardOnly matchers stay in the frame: the chrome's matcher, sheet and tooltips never see them.
	...FORWARD_ROWS.map((row) => ({
		...row,
		keys: row.keys.filter((matcher) => !('forwardOnly' in matcher)),
		...FORWARD_META[row.id],
	})),
	chromeOnly({
		id: 'frame-enter',
		keys: [{ kind: 'named', key: 'Enter', shift: false }],
		scope: 'frame-stop',
		label: 'Enter the frame (Edit, Comment: pick its first element)',
		group: 'Frames',
	}),
	chromeOnly({
		id: 'frame-nudge',
		keys: ARROWS.map((key) => arrow(key)),
		repeat: true,
		scope: 'frame-stop',
		label: 'Move the frame 8 px (Shift: 64 px)',
		group: 'Frames',
	}),
	chromeOnly({
		id: 'frame-width',
		keys: [arrow('ArrowLeft', true), arrow('ArrowRight', true)],
		repeat: true,
		scope: 'frame-stop',
		label: 'Frame width 8 px (Shift: 64 px) (Edit)',
		group: 'Frames',
	}),
	// 13l
	chromeOnly({
		id: 'frame-rename',
		keys: [{ kind: 'named', key: 'F2' }],
		scope: 'frame-stop',
		label: 'Rename the frame',
		group: 'Frames',
	}),
	chromeOnly({
		id: 'frame-delete',
		keys: [
			{ kind: 'named', key: 'Backspace' },
			{ kind: 'named', key: 'Delete' },
		],
		scope: 'frame-stop',
		label: 'Delete the frame (Undo in the toast)',
		group: 'Frames',
	}),
	chromeOnly({
		id: 'pick-parent',
		keys: [plainArrow('ArrowUp')],
		scope: 'in-frame',
		repeat: true,
		label: 'Select the parent',
		group: 'Selection',
		hint: '↑↓ parent / child',
	}),
	chromeOnly({
		id: 'pick-child',
		keys: [plainArrow('ArrowDown')],
		scope: 'in-frame',
		repeat: true,
		label: 'Select the child',
		group: 'Selection',
	}),
	chromeOnly({
		id: 'pick-prev',
		keys: [plainArrow('ArrowLeft')],
		scope: 'in-frame',
		repeat: true,
		label: 'Select the previous sibling (Edit)',
		group: 'Selection',
		hint: '←→ sibling',
	}),
	chromeOnly({
		id: 'pick-next',
		keys: [plainArrow('ArrowRight')],
		scope: 'in-frame',
		repeat: true,
		label: 'Select the next sibling (Edit)',
		group: 'Selection',
	}),
	// 13k
	chromeOnly({
		id: 'panel-resize',
		keys: [arrow('ArrowLeft'), arrow('ArrowRight')],
		repeat: true,
		scope: 'handle',
		label: 'Resize the side panel 8 px (Shift: 64 px)',
		group: 'View',
	}),
	chromeOnly({
		id: 'panel-resize-ends',
		keys: [
			{ kind: 'named', key: 'Home' },
			{ kind: 'named', key: 'End' },
		],
		scope: 'handle',
		label: 'Side panel to its narrowest / widest',
		group: 'View',
	}),
];

// overlay: text entry or an open menu, thread, popover or the sheet (no row fires).
export type Zone = 'overlay' | 'chrome' | 'frame-stop';

export type MatchContext = {
	zone: Zone;
	phase: 'capture' | 'bubble';
	hasFrames: boolean;
	hasLiveFrames: boolean;
	hasStop: boolean;
	popoverOpen: boolean;
	mode: FrameMode;
	// Edit mode with a pick: Backspace / Delete belong to the element (13m), never the frame.
	hasEditPick: boolean;
};

const MODE_IDS: readonly ShortcutId[] = ['mode-interact', 'mode-edit', 'mode-comment'];
const FRAME_IDS: readonly ShortcutId[] = [
	'fit-all',
	'zoom-100',
	'zoom-in',
	'zoom-out',
	'next-frame',
	'prev-frame',
];

// "A frame exists" is the toolbar buttons' own disabled rule; the mode keys keep the shipped
// live-frame rule, and do nothing while the add-comment popover is open.
export const shortcutApplies = (id: ShortcutId, input: MatchContext): boolean => {
	if (MODE_IDS.includes(id)) {
		return input.hasLiveFrames && !input.popoverOpen;
	}
	if (FRAME_IDS.includes(id)) {
		return input.hasFrames;
	}
	// 15c: width changes by hand only in Edit; elsewhere Alt+←/→ passes on to the editor.
	if (id === 'frame-width') {
		return input.mode === 'edit';
	}
	if (id === 'frame-delete') {
		return !input.hasEditPick;
	}
	if (id === 'element-delete' || id === 'element-move-earlier' || id === 'element-move-later') {
		return input.hasEditPick;
	}
	return id === 'zoom-selection' ? input.hasStop : true;
};

// The row this key fires in this zone and listener phase, if any. Rows whose rule does not apply
// are skipped before the first match, so a key two rows share (Backspace: element-delete with an
// Edit pick, frame-delete without) fires the one that applies. Undo / redo's "can step" is the
// dispatcher's (historyKeyStep).
export const matchShortcut = (key: KeyInput, input: MatchContext): ShortcutId | undefined => {
	if (input.zone === 'overlay') {
		return undefined;
	}
	const scope: Scope = input.zone === 'frame-stop' ? 'frame-stop' : 'anywhere';
	return matchRow(
		SHORTCUTS.filter(
			(candidate) =>
				candidate.scope === scope &&
				candidate.phase === input.phase &&
				shortcutApplies(candidate.id, input),
		),
		key,
	)?.id;
};

const HISTORY_ROWS = SHORTCUTS.filter((row) => row.id === 'undo' || row.id === 'redo');

// Undo or redo for a key, whatever zone or mode (both rows always apply): the colour picker's own
// revert needs only these, never the page's whole match context.
export const historyShortcut = (key: KeyInput): 'undo' | 'redo' | undefined => {
	const id = matchRow(HISTORY_ROWS, key)?.id;
	return id === 'undo' || id === 'redo' ? id : undefined;
};

const HANDLE_STEPS: Record<string, [WidthStep, WidthStep]> = {
	ArrowLeft: ['grow', 'grow-large'],
	ArrowRight: ['shrink', 'shrink-large'],
	Home: ['min', 'min'],
	End: ['max', 'max'],
};

// The width step a key on a focused resize handle takes (the handle rows only); left grows, since
// the handle sits on the panel's left edge.
export const matchHandleKey = (key: KeyInput): WidthStep | undefined => {
	const row = matchRow(
		SHORTCUTS.filter((candidate) => candidate.scope === 'handle'),
		key,
	);
	return row === undefined ? undefined : HANDLE_STEPS[key.key]?.[key.shiftKey ? 1 : 0];
};

export type EscapeResult = 'cancel-draft' | 'deselect' | 'leave-mode' | 'to-stop' | undefined;

// Rungs 4-6 of the Escape ladder, plus the popover's cancel (rung 1 after focus left it). The
// earlier rungs' owners prevent the key, and the dispatcher ignores a prevented key. A forwarded
// Escape reaches here only from the frame that holds focus.
export const escapeStep = ({
	mode,
	hasEditPick,
	popoverOpen,
	forwarded,
}: {
	mode: FrameMode;
	hasEditPick: boolean;
	popoverOpen: boolean;
	forwarded: boolean;
}): EscapeResult => {
	if (popoverOpen) {
		return forwarded ? undefined : 'cancel-draft';
	}
	if (hasEditPick) {
		return 'deselect';
	}
	if (mode !== 'interact') {
		return 'leave-mode';
	}
	return forwarded ? 'to-stop' : undefined;
};

const ARROW_TEXT: Record<string, string> = {
	ArrowLeft: '←',
	ArrowRight: '→',
	ArrowUp: '↑',
	ArrowDown: '↓',
};

const NAMED_TEXT: Record<string, string> = { ...ARROW_TEXT, Escape: 'Esc', Enter: 'Enter' };

const CHAR_TEXT: Record<string, string> = { '-': '−' };

const ARIA_CHAR: Record<string, string> = { '+': 'Plus', '-': 'Minus' };

const DIGIT_CODE = /^Digit(\d)$/;

// The base key of a matcher as shown and as aria-keyshortcuts names it.
const baseKey = (matcher: KeyMatcher): { text: string; aria: string } => {
	switch (matcher.kind) {
		case 'letter':
			return { text: matcher.letter.toUpperCase(), aria: matcher.letter.toUpperCase() };
		case 'code': {
			const digit = DIGIT_CODE.exec(matcher.code)?.[1] ?? matcher.code;
			return { text: digit, aria: digit };
		}
		case 'char': {
			const [first = ''] = matcher.chars;
			return { text: CHAR_TEXT[first] ?? first, aria: ARIA_CHAR[first] ?? first };
		}
		case 'named':
			return { text: NAMED_TEXT[matcher.key] ?? matcher.key, aria: matcher.key };
	}
};

const modifiersOf = (matcher: KeyMatcher): { shift: boolean; alt: boolean; mod: boolean } => ({
	shift: (matcher.kind === 'letter' || matcher.kind === 'code') && matcher.shift,
	alt: matcher.kind === 'named' && matcher.alt === true,
	mod: matcher.kind === 'letter' && matcher.mod === true,
});

// macOS symbols in Apple's order (⌥ ⇧ ⌘), words elsewhere: `⇧1`, `⇧⌘Z`, `Shift+1`, `Ctrl+Shift+Z`.
const keyText = (matcher: KeyMatcher, platform: Platform): string => {
	const { shift, alt, mod } = modifiersOf(matcher);
	const { text } = baseKey(matcher);
	if (platform === 'mac') {
		return `${alt ? '⌥' : ''}${shift ? '⇧' : ''}${mod ? '⌘' : ''}${text}`;
	}
	return [mod ? 'Ctrl' : '', alt ? 'Alt' : '', shift ? 'Shift' : '', text]
		.filter((part) => part !== '')
		.join('+');
};

const ariaKey = (matcher: KeyMatcher, platform: Platform): string => {
	const { shift, alt, mod } = modifiersOf(matcher);
	const modName = platform === 'mac' ? 'Meta' : 'Control';
	return [mod ? modName : '', alt ? 'Alt' : '', shift ? 'Shift' : '', baseKey(matcher).aria]
		.filter((part) => part !== '')
		.join('+');
};

const rowOf = (id: ShortcutId): Shortcut => {
	const row = SHORTCUTS.find((candidate) => candidate.id === id);
	if (row === undefined) {
		throw new Error(`No shortcut row ${id}`);
	}
	return row;
};

const keysOf = (ids: ShortcutId | readonly ShortcutId[]): readonly KeyMatcher[] =>
	(typeof ids === 'string' ? [ids] : ids).flatMap((id) => rowOf(id).keys);

// A control's tooltip: "Edit (E)", "Fit all (⇧1)", "Zoom (+ / − / ⇧0)".
export const shortcutTitle = (
	name: string,
	ids: ShortcutId | readonly ShortcutId[],
	platform: Platform,
): string =>
	`${name} (${keysOf(ids)
		.map((matcher) => keyText(matcher, platform))
		.join(' / ')})`;

// The aria-keyshortcuts value: "Shift+1", "Meta+Z", "Plus Minus Shift+0".
export const ariaKeyshortcuts = (
	ids: ShortcutId | readonly ShortcutId[],
	platform: Platform,
): string =>
	keysOf(ids)
		.map((matcher) => ariaKey(matcher, platform))
		.join(' ');

const GROUPS: readonly Group[] = ['General', 'View', 'Frames', 'Selection'];

// The `?` sheet: every keyed row once, by group.
export const sheetGroups = (
	platform: Platform,
): { group: Group; rows: { id: ShortcutId; keys: string[]; label: string }[] }[] =>
	GROUPS.map((group) => ({
		group,
		rows: SHORTCUTS.filter((row) => row.group === group && row.keys.length > 0).map((row) => ({
			id: row.id,
			keys: row.keys.map((matcher) => keyText(matcher, platform)),
			label: row.label,
		})),
	}));

// The stage hint with an Edit pick, from the table's hint rows (in-frame rows first, then Esc);
// '' when the shipped hint applies.
export const hintRows = ({ mode, hasPick }: { mode: FrameMode; hasPick: boolean }): string =>
	mode === 'edit' && hasPick
		? [
				...SHORTCUTS.filter((row) => row.scope === 'in-frame'),
				...SHORTCUTS.filter((row) => row.scope !== 'in-frame'),
			]
				.flatMap((row) => (row.hint === undefined ? [] : [row.hint]))
				.join(' · ')
		: '';
