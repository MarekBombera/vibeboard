import { readSavedPanelWidths, savePanelWidths } from './hostBridge.svelte';
import {
	dragWidth,
	fitMax,
	fitPanels,
	type HandleProps,
	PANEL_LIMITS,
	type PanelFit,
	type PanelId,
	type PanelWidths,
	stepWidth,
} from './panelWidths';
import { matchHandleKey } from './shortcuts';

type Drag = { panel: PanelId; startX: number; startWidth: number; width: number };

// The side panels' widths (13k), created once by App (they span pages): the saved widths, the
// measured workspace and a running drag. Yielding to a narrow window never writes, so a window
// that grows back restores the saved widths; a key step, a reset or a drag that moved writes.
export class PanelWidthsState {
	saved: PanelWidths = $state(readSavedPanelWidths());
	// The workspace's clientWidth; 0 until measured.
	workspace = $state(0);
	#drag: Drag | undefined = $state();

	// A running drag's width stands in for its saved width, so the other panel and the stage
	// follow the pointer.
	fitted = (commentsOpen: boolean, inspectorOpen: boolean): PanelFit => {
		const drag = this.#drag;
		return fitPanels({
			workspace: this.workspace,
			widths: drag === undefined ? this.saved : { ...this.saved, [drag.panel]: drag.width },
			commentsOpen,
			inspectorOpen,
		});
	};

	#write = (panel: PanelId, width: number): void => {
		this.saved[panel] = width;
		savePanelWidths(this.saved);
	};

	// A key no handle row takes falls through to the page dispatcher. A taken key is prevented,
	// so the dispatcher ignores it and nothing scrolls.
	// ponytail: a held arrow saves about 30 times a second (one small setState each); upgrade:
	// save on keyup / blur as the frame nudge does.
	handleKey = (panel: PanelId, event: KeyboardEvent, fit: PanelFit): void => {
		const step = matchHandleKey(event);
		if (step === undefined) {
			return;
		}
		event.preventDefault();
		this.#write(panel, stepWidth({ width: fit[panel], max: fitMax(fit, panel), panel, step }));
	};

	startDrag = (panel: PanelId, x: number, fit: PanelFit): void => {
		this.#drag = { panel, startX: x, startWidth: fit[panel], width: fit[panel] };
	};

	moveDrag = (x: number, fit: PanelFit): void => {
		const drag = this.#drag;
		if (drag !== undefined) {
			drag.width = dragWidth({ ...drag, x, max: fitMax(fit, drag.panel) });
		}
	};

	// A click, or either half of a double-click, moved nothing: nothing is written.
	endDrag = (): void => {
		const drag = this.#drag;
		this.#drag = undefined;
		if (drag !== undefined && drag.width !== drag.startWidth) {
			this.#write(drag.panel, drag.width);
		}
	};

	cancelDrag = (): void => {
		this.#drag = undefined;
	};

	reset = (panel: PanelId): void => {
		this.#write(panel, PANEL_LIMITS[panel].default);
	};

	// One panel's handle props: its fitted width and effective max, the callbacks bound to it.
	handle = (panel: PanelId, fit: PanelFit): HandleProps => ({
		value: fit[panel],
		min: PANEL_LIMITS[panel].min,
		max: fitMax(fit, panel),
		onkeydown: (event) => this.handleKey(panel, event, fit),
		onDragStart: (x) => this.startDrag(panel, x, fit),
		onDragMove: (x) => this.moveDrag(x, fit),
		onDragEnd: this.endDrag,
		onDragCancel: this.cancelDrag,
		ondblclick: () => this.reset(panel),
	});
}
