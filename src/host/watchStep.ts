import { basename } from 'node:path';

import { FRAME_HEIGHTS_FILE } from '../disk/layout';
import { isLockOrTempPath } from '../disk/workspaceLock';

type WatchState = { readonly markerPending: boolean };

export type WatchEvent =
	// A watcher create or change event is `write`; a delete event is `delete`.
	| { type: 'disk'; change: 'write' | 'delete'; path: string; markerPath: string }
	// The 200 ms debounce fired and the serial run chain reached this run.
	| { type: 'settled'; sameFolder: boolean; trusted: boolean }
	// The shell's marker stat finished; a stat error counts as `exists: false` (the shell logs it first).
	// `panelExists`: a panel, visible or hidden, exists now.
	| { type: 'markerChecked'; exists: boolean; panelExists: boolean }
	// The shell opened the panel (or found one), refreshed and deleted the marker.
	| { type: 'opened' };

type WatchEffect = 'ignore' | 'debounce' | 'refresh' | 'checkMarker' | 'openPanel' | 'clearMarker';

export const IDLE_WATCH_STATE: WatchState = { markerPending: false };

// The disk watcher's one decision: the next state and the effect the vscode shell runs.
export const stepWatch = (
	state: WatchState,
	event: WatchEvent,
): { state: WatchState; effect: WatchEffect } => {
	if (event.type === 'disk') {
		// 13f1: the height hint is the panel's own write; a refresh would re-measure and could loop.
		if (isLockOrTempPath(event.path) || basename(event.path) === FRAME_HEIGHTS_FILE) {
			return { state, effect: 'ignore' };
		}
		const isMarker = event.path === event.markerPath;
		if (event.change === 'delete') {
			return isMarker
				? { state: { markerPending: false }, effect: 'ignore' }
				: { state, effect: 'debounce' };
		}
		return { state: isMarker ? { markerPending: true } : state, effect: 'debounce' };
	}
	if (event.type === 'settled') {
		if (!event.sameFolder) {
			return { state: { markerPending: false }, effect: 'ignore' };
		}
		if (state.markerPending && !event.trusted) {
			return { state: { markerPending: false }, effect: 'ignore' };
		}
		return state.markerPending
			? { state: { markerPending: true }, effect: 'checkMarker' }
			: { state: { markerPending: false }, effect: 'refresh' };
	}
	if (event.type === 'markerChecked') {
		if (!event.exists) {
			return { state: { markerPending: false }, effect: 'ignore' };
		}
		// D15: an Agent write never brings an existing panel's tab forward; it only refreshes it.
		return { state, effect: event.panelExists ? 'clearMarker' : 'openPanel' };
	}
	// The last event left; a new WatchEvent fails the build here.
	event.type satisfies 'opened';
	return { state: { markerPending: false }, effect: 'ignore' };
};
