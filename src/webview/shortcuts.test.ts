import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { type KeyInput, type KeyMatcher, matchRow } from './frame/forwardKeys';
import {
	ariaKeyshortcuts,
	escapeStep,
	hintRows,
	historyShortcut,
	type MatchContext,
	shortcutApplies,
	matchHandleKey,
	matchShortcut,
	SHORTCUTS,
	sheetGroups,
	shortcutTitle,
} from './shortcuts';

type MatchInput = KeyInput & MatchContext;

const input = (overrides: Partial<MatchInput> & Pick<KeyInput, 'key'>): MatchInput => ({
	code: '',
	shiftKey: false,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	repeat: false,
	isComposing: false,
	zone: 'chrome',
	phase: 'bubble',
	hasFrames: true,
	hasLiveFrames: true,
	hasStop: true,
	popoverOpen: false,
	mode: 'edit',
	hasEditPick: false,
	...overrides,
});

// One object carries both halves: the key and its context.
const match = (overrides: Partial<MatchInput> & Pick<KeyInput, 'key'>) => {
	const all = input(overrides);
	return matchShortcut(all, all);
};

test('anywhere rows match by phase; undo / redo only in capture', () => {
	assert.equal(match({ key: 'e' }), 'mode-edit');
	assert.equal(match({ key: 'z', metaKey: true }), undefined);
	assert.equal(match({ key: 'z', metaKey: true, phase: 'capture' }), 'undo');
	assert.equal(match({ key: 'Z', ctrlKey: true, shiftKey: true, phase: 'capture' }), 'redo');
	assert.equal(match({ key: 'e', phase: 'capture' }), undefined);
});

test('zones: overlay matches nothing, frame-stop only stop rows, chrome never stop rows', () => {
	assert.equal(match({ key: 'e', zone: 'overlay' }), undefined);
	assert.equal(match({ key: 'Escape', zone: 'overlay' }), undefined);
	assert.equal(match({ key: 'Enter', zone: 'frame-stop' }), 'frame-enter');
	assert.equal(match({ key: 'ArrowUp', zone: 'frame-stop' }), 'frame-nudge');
	assert.equal(
		match({ key: 'ArrowLeft', shiftKey: true, zone: 'frame-stop', repeat: true }),
		'frame-nudge',
	);
	assert.equal(match({ key: 'ArrowRight', altKey: true, zone: 'frame-stop' }), 'frame-width');
	assert.equal(
		match({ key: 'ArrowRight', altKey: true, shiftKey: true, zone: 'frame-stop' }),
		'frame-width',
	);
	assert.equal(match({ key: 'ArrowUp', altKey: true, zone: 'frame-stop' }), undefined);
	assert.equal(match({ key: 'e', zone: 'frame-stop' }), undefined);
	assert.equal(match({ key: 'Enter' }), undefined);
	assert.equal(match({ key: 'ArrowUp' }), undefined);
	assert.equal(match({ key: 'ArrowRight', altKey: true }), undefined);
});

test('15c: frame-width only in Edit; frame-nudge in every mode', () => {
	const width = { key: 'ArrowRight', altKey: true, zone: 'frame-stop' } as const;
	assert.equal(match({ ...width, mode: 'edit' }), 'frame-width');
	assert.equal(match({ ...width, mode: 'edit', hasEditPick: true }), 'frame-width');
	assert.equal(match({ ...width, mode: 'interact' }), undefined);
	assert.equal(match({ ...width, mode: 'comment' }), undefined);
	for (const mode of ['interact', 'edit', 'comment'] as const) {
		assert.equal(match({ key: 'ArrowRight', zone: 'frame-stop', mode }), 'frame-nudge');
	}
});

test('13l: F2 renames and Backspace / Delete delete on a stop, never with an Edit pick or held', () => {
	assert.equal(match({ key: 'F2', zone: 'frame-stop' }), 'frame-rename');
	assert.equal(match({ key: 'Backspace', zone: 'frame-stop' }), 'frame-delete');
	assert.equal(match({ key: 'Delete', zone: 'frame-stop' }), 'frame-delete');
	assert.equal(match({ key: 'Delete', zone: 'frame-stop', hasEditPick: true }), 'element-delete');
	assert.equal(match({ key: 'Delete', zone: 'frame-stop', repeat: true }), undefined);
	assert.equal(match({ key: 'Delete' }), undefined);
	assert.equal(match({ key: 'F2' }), undefined);
});

test('applies-when: frames, live frames, a stop and the open popover', () => {
	const noFrames = { hasFrames: false, hasLiveFrames: false, hasStop: false };
	assert.equal(match({ key: '!', code: 'Digit1', shiftKey: true, ...noFrames }), undefined);
	assert.equal(match({ key: 'n', ...noFrames }), undefined);
	assert.equal(match({ key: 'e', ...noFrames }), undefined);
	assert.equal(match({ key: '?', ...noFrames }), 'shortcuts');
	assert.equal(match({ key: 'C', shiftKey: true, ...noFrames }), 'comments-panel');
	assert.equal(match({ key: 'Escape', ...noFrames }), 'escape');
	// A tile-only page: frames exist, mode keys do nothing (shipped live-frame rule).
	assert.equal(match({ key: 'v', hasLiveFrames: false }), undefined);
	assert.equal(match({ key: 'n', hasLiveFrames: false }), 'next-frame');
	assert.equal(match({ key: '@', code: 'Digit2', shiftKey: true, hasStop: false }), undefined);
	// The popover owns the mode keys; Escape and the rest still match.
	assert.equal(match({ key: 'v', popoverOpen: true }), undefined);
	assert.equal(match({ key: 'c', popoverOpen: true }), undefined);
	assert.equal(match({ key: 'Escape', popoverOpen: true }), 'escape');
	assert.equal(match({ key: 'n', popoverOpen: true }), 'next-frame');
});

test('a code row wins over a character row on the same key', () => {
	// de-DE Shift+0 types =: zoom-100 by code, not zoom-in by character.
	assert.equal(match({ key: '=', code: 'Digit0', shiftKey: true }), 'zoom-100');
});

test('escapeStep returns the first rung that applies', () => {
	const base = { mode: 'edit' as const, hasEditPick: true, popoverOpen: false, forwarded: false };
	assert.equal(escapeStep({ ...base, mode: 'comment', popoverOpen: true }), 'cancel-draft');
	assert.equal(
		escapeStep({ ...base, mode: 'comment', popoverOpen: true, forwarded: true }),
		undefined,
	);
	assert.equal(escapeStep(base), 'deselect');
	assert.equal(escapeStep({ ...base, forwarded: true }), 'deselect');
	assert.equal(escapeStep({ ...base, hasEditPick: false }), 'leave-mode');
	assert.equal(escapeStep({ ...base, mode: 'comment', hasEditPick: false }), 'leave-mode');
	assert.equal(escapeStep({ ...base, mode: 'interact', hasEditPick: false }), undefined);
	assert.equal(
		escapeStep({ ...base, mode: 'interact', hasEditPick: false, forwarded: true }),
		'to-stop',
	);
});

test('titles and aria-keyshortcuts per platform', () => {
	assert.equal(shortcutTitle('Edit', 'mode-edit', 'mac'), 'Edit (E)');
	assert.equal(shortcutTitle('Fit all', 'fit-all', 'mac'), 'Fit all (⇧1)');
	assert.equal(shortcutTitle('Fit all', 'fit-all', 'other'), 'Fit all (Shift+1)');
	assert.equal(
		shortcutTitle('Zoom', ['zoom-in', 'zoom-out', 'zoom-100'], 'mac'),
		'Zoom (+ / − / ⇧0)',
	);
	assert.equal(shortcutTitle('Undo', 'undo', 'mac'), 'Undo (⌘Z)');
	assert.equal(shortcutTitle('Redo', 'redo', 'mac'), 'Redo (⇧⌘Z)');
	assert.equal(shortcutTitle('Undo', 'undo', 'other'), 'Undo (Ctrl+Z)');
	assert.equal(shortcutTitle('Redo', 'redo', 'other'), 'Redo (Ctrl+Shift+Z)');
	assert.equal(shortcutTitle('Width', 'frame-width', 'mac'), 'Width (⌥← / ⌥→)');
	assert.equal(shortcutTitle('Width', 'frame-width', 'other'), 'Width (Alt+← / Alt+→)');

	assert.equal(ariaKeyshortcuts('mode-interact', 'mac'), 'V');
	assert.equal(ariaKeyshortcuts('fit-all', 'mac'), 'Shift+1');
	assert.equal(ariaKeyshortcuts('shortcuts', 'mac'), '?');
	assert.equal(ariaKeyshortcuts(['zoom-in', 'zoom-out', 'zoom-100'], 'mac'), 'Plus Minus Shift+0');
	assert.equal(ariaKeyshortcuts('undo', 'mac'), 'Meta+Z');
	assert.equal(ariaKeyshortcuts('undo', 'other'), 'Control+Z');
	assert.equal(ariaKeyshortcuts('redo', 'other'), 'Control+Shift+Z');
	assert.equal(
		ariaKeyshortcuts(['frame-enter', 'frame-nudge', 'frame-width'], 'mac'),
		'Enter ArrowLeft ArrowRight ArrowUp ArrowDown Alt+ArrowLeft Alt+ArrowRight',
	);
});

test('the sheet lists every keyed row exactly once', () => {
	const listed = sheetGroups('mac').flatMap((group) => group.rows.map((row) => row.id));
	assert.deepEqual(
		[...listed].sort(),
		SHORTCUTS.filter((row) => row.keys.length > 0)
			.map((row) => row.id)
			.sort(),
	);
	assert.equal(new Set(listed).size, listed.length);
	const general = sheetGroups('other').find((group) => group.group === 'General');
	assert.deepEqual(general?.rows.find((row) => row.id === 'redo')?.keys, ['Ctrl+Shift+Z']);
});

test('hintRows: the Edit pick hint, else empty', () => {
	assert.equal(
		hintRows({ mode: 'edit', hasPick: true }),
		'↑↓ parent / child · ←→ sibling · Esc deselect · ⌫ delete · Alt+↑↓ move',
	);
	assert.equal(hintRows({ mode: 'edit', hasPick: false }), '');
	assert.equal(hintRows({ mode: 'comment', hasPick: true }), '');
});

test('13k: matchHandleKey maps handle keys to width steps; matchShortcut never returns them', () => {
	assert.equal(matchHandleKey(input({ key: 'ArrowLeft' })), 'grow');
	assert.equal(matchHandleKey(input({ key: 'ArrowRight', shiftKey: true })), 'shrink-large');
	assert.equal(
		matchHandleKey(input({ key: 'ArrowLeft', shiftKey: true, repeat: true })),
		'grow-large',
	);
	assert.equal(matchHandleKey(input({ key: 'Home' })), 'min');
	assert.equal(matchHandleKey(input({ key: 'End' })), 'max');
	assert.equal(matchHandleKey(input({ key: 'ArrowLeft', altKey: true })), undefined);
	assert.equal(matchHandleKey(input({ key: 'ArrowUp' })), undefined);
	assert.equal(matchHandleKey(input({ key: 'e' })), undefined);
	for (const zone of ['chrome', 'frame-stop'] as const) {
		for (const key of ['Home', 'End']) {
			assert.equal(match({ key, zone }), undefined);
		}
		assert.notEqual(match({ key: 'ArrowLeft', zone }), 'panel-resize');
	}
	const view = sheetGroups('mac').find((group) => group.group === 'View');
	assert.deepEqual(
		view?.rows.filter((row) => row.id.startsWith('panel-')).map((row) => row.keys),
		[
			['←', '→'],
			['Home', 'End'],
		],
	);
});

test('13g2: G matches go-to in the chrome; the forwarded chord never does', () => {
	assert.equal(match({ key: 'g' }), 'go-to');
	assert.equal(match({ key: 'O', shiftKey: true, metaKey: true }), undefined);
	assert.equal(match({ key: 'O', shiftKey: true, ctrlKey: true }), undefined);
	const general = sheetGroups('mac').find((group) => group.group === 'General');
	assert.deepEqual(
		general?.rows.find((row) => row.id === 'go-to'),
		{
			id: 'go-to',
			keys: ['G'],
			label: 'Go to page or frame',
		},
	);
});

test('13m: Backspace / Delete on a stop delete the element with an Edit pick, else the frame', () => {
	for (const key of ['Backspace', 'Delete']) {
		assert.equal(match({ key, zone: 'frame-stop', hasEditPick: true }), 'element-delete');
		assert.equal(match({ key, zone: 'frame-stop' }), 'frame-delete');
		assert.equal(match({ key, hasEditPick: true }), undefined);
		assert.equal(match({ key }), undefined);
		assert.equal(match({ key, zone: 'overlay', hasEditPick: true }), undefined);
		assert.equal(match({ key, zone: 'frame-stop', hasEditPick: true, repeat: true }), undefined);
	}
	const selection = sheetGroups('mac').find((group) => group.group === 'Selection');
	assert.deepEqual(selection?.rows.find((row) => row.id === 'element-delete')?.keys, [
		'Backspace',
		'Delete',
	]);
});

// A key event that a matcher matches.
const keyFor = (matcher: KeyMatcher): Partial<KeyInput> & Pick<KeyInput, 'key'> => {
	switch (matcher.kind) {
		case 'letter':
			return {
				key: matcher.shift ? matcher.letter.toUpperCase() : matcher.letter,
				shiftKey: matcher.shift,
				ctrlKey: matcher.mod === true,
			};
		case 'code':
			return { key: '', code: matcher.code, shiftKey: matcher.shift };
		case 'char':
			return { key: matcher.chars[0] ?? '' };
		case 'named':
			return { key: matcher.key, shiftKey: matcher.shift === true, altKey: matcher.alt === true };
	}
};

test('13m: skipping rows that do not apply changes no match but the Backspace / Delete pair', () => {
	const shared = new Set(['Backspace', 'Delete']);
	for (const row of SHORTCUTS) {
		for (const matcher of row.keys) {
			const key = keyFor(matcher);
			if (shared.has(key.key)) {
				continue;
			}
			for (const zone of ['overlay', 'chrome', 'frame-stop'] as const) {
				for (const phase of ['capture', 'bubble'] as const) {
					for (const flag of [true, false]) {
						const all = input({
							...key,
							zone,
							phase,
							hasFrames: flag,
							hasLiveFrames: flag,
							hasStop: flag,
							popoverOpen: flag,
							hasEditPick: flag,
						});
						const scope = zone === 'frame-stop' ? 'frame-stop' : 'anywhere';
						const old = matchRow(
							SHORTCUTS.filter(
								(candidate) => candidate.scope === scope && candidate.phase === phase,
							),
							all,
						);
						const expected =
							zone !== 'overlay' && old !== undefined && shortcutApplies(old.id, all)
								? old.id
								: undefined;
						assert.equal(matchShortcut(all, all), expected, `${row.id} ${zone} ${phase} ${flag}`);
					}
				}
			}
		}
	}
});

test('13n1: Alt+↑ / Alt+↓ on a stop move the element with an Edit pick, else nothing', () => {
	const rows = [
		['ArrowUp', 'element-move-earlier'],
		['ArrowDown', 'element-move-later'],
	] as const;
	for (const [key, id] of rows) {
		assert.equal(match({ key, altKey: true, zone: 'frame-stop', hasEditPick: true }), id);
		assert.equal(match({ key, altKey: true, zone: 'frame-stop' }), undefined);
		assert.equal(match({ key, altKey: true, hasEditPick: true }), undefined);
		assert.equal(match({ key, altKey: true, zone: 'overlay', hasEditPick: true }), undefined);
		assert.equal(
			match({ key, altKey: true, zone: 'frame-stop', hasEditPick: true, repeat: true }),
			undefined,
		);
		// The table-driven "only the shared pair changed" test above covers these rows too.
		assert.ok(SHORTCUTS.some((row) => row.id === id && row.keys.length === 1));
	}
	const selection = sheetGroups('other').find((group) => group.group === 'Selection');
	assert.deepEqual(
		selection?.rows.filter((row) => row.id.startsWith('element-move')),
		[
			{
				id: 'element-move-earlier',
				keys: ['Alt+↑'],
				label: 'Move the selected element earlier (Edit)',
			},
			{
				id: 'element-move-later',
				keys: ['Alt+↓'],
				label: 'Move the selected element later (Edit)',
			},
		],
	);
	assert.match(hintRows({ mode: 'edit', hasPick: true }), /Alt\+↑↓ move/u);
});

// F-488: the colour picker's revert matches only undo / redo, and the same keys the page does.
test('historyShortcut: undo and redo whatever the zone; every other key is undefined', () => {
	assert.equal(historyShortcut(input({ key: 'z', code: 'KeyZ', metaKey: true })), 'undo');
	assert.equal(historyShortcut(input({ key: 'z', code: 'KeyZ', ctrlKey: true })), 'undo');
	assert.equal(
		historyShortcut(input({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true })),
		'redo',
	);
	assert.equal(historyShortcut(input({ key: 'z', code: 'KeyZ' })), undefined);
	assert.equal(historyShortcut(input({ key: 'Escape', code: 'Escape' })), undefined);
});
