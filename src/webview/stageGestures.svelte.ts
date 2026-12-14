import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

import {
	arrowNudge,
	type FrameGestureKind,
	type StageFrameGesture,
	type StageWheel,
} from './frameGesture';

type GestureTarget = { id: string; kind: FrameGestureKind };

// Stage's gesture glue: frame move / resize by pointer and keyboard, drag pan (button 0 on the
// empty stage, the middle button anywhere on the stage), wheel.
export class StageGestures {
	readonly #viewport: () => HTMLDivElement | undefined;
	// True when the gesture posted a frame:place.
	readonly #onFrameGesture: (gesture: StageFrameGesture) => boolean;
	readonly #onActivate: (id: string) => void;
	readonly #onDragPan: (deltaX: number, deltaY: number) => void;
	readonly #onFramePanRelease: (screenX: number, screenY: number) => void;
	readonly #onWheel: (wheel: StageWheel) => void;

	#dragging = $state(false);
	#dragButton: 0 | 1 = 0;
	// The drag's own pointer: another pointer's move or release (a touch) never pans or ends it.
	#dragPointerId = 0;
	#middleDefaultBlocked = false;
	#lastPointerX = 0;
	#lastPointerY = 0;
	// Cleared before 'end' / 'cancel' is reported, so the lostpointercapture after pointerup
	// reports nothing. Only Escape reverts: a release outside the panel (capture lost) or a
	// pointercancel commits the last preview.
	// ctrlKey: a macOS Ctrl+click is a context-menu press with button 0; it never activates (13f2).
	#captured:
		| (GestureTarget & { pointerId: number; element: Element; ctrlKey: boolean })
		| undefined = $state.raw();
	// Plain fields on purpose: only the key handlers read them, so they need no reactivity.
	readonly #heldArrows = new Set<string>();
	#heldKind: FrameGestureKind | undefined;
	// The frame of the hold, from its first keydown: a removed width handle cancels only its own.
	#heldId: string | undefined;

	constructor({
		viewport,
		onFrameGesture,
		onActivate,
		onDragPan,
		onFramePanRelease,
		onWheel,
	}: {
		viewport: () => HTMLDivElement | undefined;
		onFrameGesture: (gesture: StageFrameGesture) => boolean;
		// 13f2: a title click (a primary press that moved nothing).
		onActivate: (id: string) => void;
		onDragPan: (deltaX: number, deltaY: number) => void;
		// A middle release the chrome is not dragging: maybe a frame's drag misrouted here (F-429).
		onFramePanRelease: (screenX: number, screenY: number) => void;
		onWheel: (wheel: StageWheel) => void;
	}) {
		this.#viewport = viewport;
		this.#onFrameGesture = onFrameGesture;
		this.#onActivate = onActivate;
		this.#onDragPan = onDragPan;
		this.#onFramePanRelease = onFramePanRelease;
		this.#onWheel = onWheel;
	}

	get captured(): GestureTarget | undefined {
		return this.#captured;
	}

	get dragging(): boolean {
		return this.#dragging;
	}

	#viewportPoint = (event: PointerEvent): { screenX: number; screenY: number } => {
		const rect = this.#viewport()?.getBoundingClientRect();
		return {
			screenX: event.clientX - (rect?.left ?? 0),
			screenY: event.clientY - (rect?.top ?? 0),
		};
	};

	#isCaptured = (event: PointerEvent, target: GestureTarget): boolean =>
		this.#captured !== undefined &&
		this.#captured.id === target.id &&
		this.#captured.kind === target.kind &&
		this.#captured.pointerId === event.pointerId;

	startFrameGesture = (
		event: PointerEvent & { currentTarget: Element },
		target: GestureTarget,
	): void => {
		if (event.button !== 0 || this.#captured !== undefined) {
			return;
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		this.#captured = {
			...target,
			pointerId: event.pointerId,
			element: event.currentTarget,
			ctrlKey: event.ctrlKey,
		};
		this.#onFrameGesture({
			...target,
			source: 'pointer',
			phase: 'start',
			...this.#viewportPoint(event),
		});
	};

	moveFrameGesture = (event: PointerEvent, target: GestureTarget): void => {
		if (!this.#isCaptured(event, target)) {
			return;
		}
		this.#onFrameGesture({
			...target,
			source: 'pointer',
			phase: 'move',
			...this.#viewportPoint(event),
		});
	};

	endFrameGesture = (event: PointerEvent, target: GestureTarget): void => {
		if (!this.#isCaptured(event, target)) {
			return;
		}
		const ctrlPress = this.#captured?.ctrlKey === true;
		this.#captured = undefined;
		const placed = this.#onFrameGesture({
			...target,
			source: 'pointer',
			phase: 'end',
			...this.#viewportPoint(event),
		});
		// 13f2: a title press (only button 0 starts one) released without a move is a click. A
		// resize handle, a pointercancel, a lost capture or a Ctrl press never activates.
		if (!placed && !ctrlPress && target.kind === 'move' && event.type === 'pointerup') {
			this.#onActivate(target.id);
		}
	};

	// A label or handle removed mid-gesture (its frame was deleted) never gets lostpointercapture,
	// so teardown drops the capture, or every later drag returns early until Escape.
	// CanvasState's settleFrameGesture already dropped the gesture.
	releaseOnRemove: Attachment<Element> = (element) => () => {
		if (this.#captured?.element === element) {
			this.#captured = undefined;
		}
	};

	// 15c: a width handle exists only in Edit, so its removal (a mode change, or its frame deleted)
	// reverts that frame's width change like Escape. A class field, not a per-frame factory, so a
	// drag preview never re-runs it. It never reads the mode: teardown sees the value from before.
	cancelResizeOnRemove: Attachment<HTMLElement> = (element) => () => {
		const id = element.dataset['cdFrameResize'];
		const current = this.#captured;
		if (current?.element === element) {
			this.#captured = undefined;
			this.#onFrameGesture({
				id: current.id,
				kind: current.kind,
				source: 'pointer',
				phase: 'cancel',
				screenX: 0,
				screenY: 0,
			});
		}
		if (id !== undefined && this.#heldKind === 'resize' && this.#heldId === id) {
			this.#endHold();
			this.#onFrameGesture({ id, kind: 'resize', source: 'keyboard', phase: 'cancel' });
		}
	};

	// Escape cancels a pointer gesture: window capture phase, so the key dispatcher's Escape ladder
	// (bubble) sees it prevented and does nothing more. Any other Escape passes on.
	handleWindowKeydown = (event: KeyboardEvent): void => {
		const current = this.#captured;
		if (current === undefined || event.key !== 'Escape') {
			return;
		}
		event.preventDefault();
		this.#captured = undefined;
		if (current.element.hasPointerCapture(current.pointerId)) {
			current.element.releasePointerCapture(current.pointerId);
		}
		this.#onFrameGesture({
			id: current.id,
			kind: current.kind,
			source: 'pointer',
			phase: 'cancel',
			screenX: 0,
			screenY: 0,
		});
	};

	// A matched frame-nudge (move) or frame-width (resize) key on a frame stop. The first keydown of
	// a hold fixes its kind for every later keydown, keyup, blur and Escape of that hold, so
	// releasing Alt mid-hold never switches a resize into a move.
	handleFrameKeydown = (event: KeyboardEvent, id: string, kind: FrameGestureKind): void => {
		const held = this.#heldKind ?? kind;
		const step = arrowNudge({
			key: event.key,
			shiftKey: event.shiftKey,
			hasModifier: event.ctrlKey || event.metaKey,
			kind: held,
		});
		if (step === undefined) {
			return;
		}
		event.preventDefault();
		if (this.#heldKind === undefined) {
			this.#heldId = id;
		}
		this.#heldKind = held;
		this.#heldArrows.add(event.key);
		this.#onFrameGesture({
			id,
			kind: held,
			source: 'keyboard',
			phase: 'nudge',
			...step,
			repeat: event.repeat,
		});
	};

	// Escape on a frame stop: true when a held keyboard gesture was running and is now cancelled.
	cancelFrameKeys = (id: string): boolean => {
		const kind = this.#heldKind;
		this.#endHold();
		if (kind === undefined) {
			return false;
		}
		this.#onFrameGesture({ id, kind, source: 'keyboard', phase: 'cancel' });
		return true;
	};

	#endHold = (): void => {
		this.#heldArrows.clear();
		this.#heldKind = undefined;
		this.#heldId = undefined;
	};

	// Commits once no arrow is held, so holding two arrows and releasing one keeps nudging.
	handleFrameKeyup = (event: KeyboardEvent, id: string): void => {
		const kind = this.#heldKind;
		if (kind !== undefined && this.#heldArrows.delete(event.key) && this.#heldArrows.size === 0) {
			this.#endHold();
			this.#onFrameGesture({ id, kind, source: 'keyboard', phase: 'end' });
		}
	};

	handleFrameBlur = (id: string): void => {
		const kind = this.#heldKind;
		this.#endHold();
		if (kind !== undefined) {
			this.#onFrameGesture({ id, kind, source: 'keyboard', phase: 'end' });
		}
	};

	// Wheel inside an iframe never bubbles here, so this and cd:frame-wheel cannot double-zoom.
	// A listener, not onwheel: Svelte makes onwheel passive, and preventDefault needs non-passive.
	attachWheel: Attachment<HTMLDivElement> = (element) => {
		const handleWheel = (event: WheelEvent): void => {
			event.preventDefault();
			const rect = element.getBoundingClientRect();
			this.#onWheel({
				deltaX: event.deltaX,
				deltaY: event.deltaY,
				zoom: event.ctrlKey || event.metaKey,
				screenX: event.clientX - rect.left,
				screenY: event.clientY - rect.top,
			});
		};
		return on(element, 'wheel', handleWheel, { passive: false });
	};

	// button 0 pans from the empty stage, the middle button from anything whose pointerdown reaches
	// the viewport (13j-D1). No preventDefault here: that would suppress the compat mousedown /
	// mouseup, whose defaults blockMiddleDefault handles.
	startDrag = (event: PointerEvent & { currentTarget: HTMLDivElement }): void => {
		// A second press during a drag keeps that drag's middle defaults blocked.
		if (this.#dragging) {
			return;
		}
		if (event.button !== 0 && event.button !== 1) {
			return;
		}
		// Empty stage: the viewport or any direct child of it (Pins wraps its buttons for this).
		const onEmptyStage =
			event.target === event.currentTarget ||
			(event.target instanceof Element && event.target.parentElement === event.currentTarget);
		if (event.button === 0 && !onEmptyStage) {
			return;
		}
		this.#dragging = true;
		this.#dragButton = event.button;
		this.#dragPointerId = event.pointerId;
		this.#middleDefaultBlocked = event.button === 1;
		event.currentTarget.setPointerCapture(event.pointerId);
		this.#lastPointerX = event.clientX;
		this.#lastPointerY = event.clientY;
	};

	// Capture phase, so it runs for a press that never reaches startDrag (rename field, composer)
	// too: a drag that ended without its auxclick (pointercancel, lost capture) never leaves that
	// press's defaults blocked.
	resetMiddleDefault = (): void => {
		if (!this.#dragging) {
			this.#middleDefaultBlocked = false;
		}
	};

	#otherPointer = (event: PointerEvent): boolean =>
		this.#dragging && event.pointerId !== this.#dragPointerId;

	moveDrag = (event: PointerEvent): void => {
		if (!this.#dragging || this.#otherPointer(event)) {
			return;
		}
		// A lost release (the button bit gone) ends the drag instead of panning.
		if ((event.buttons & (this.#dragButton === 1 ? 4 : 1)) === 0) {
			this.#dragging = false;
			return;
		}
		this.#onDragPan(this.#lastPointerX - event.clientX, this.#lastPointerY - event.clientY);
		this.#lastPointerX = event.clientX;
		this.#lastPointerY = event.clientY;
	};

	endDrag = (event: PointerEvent): void => {
		if (this.#otherPointer(event)) {
			return;
		}
		if (event.type !== 'pointerup') {
			this.#dragging = false;
			return;
		}
		if (this.#dragging && event.button === this.#dragButton) {
			// The release point: a coalesced last move arrives only here.
			this.#onDragPan(this.#lastPointerX - event.clientX, this.#lastPointerY - event.clientY);
			this.#dragging = false;
		} else if (event.button === 1) {
			// A frame pans its own middle drag, but under load the browser can deliver its release to
			// the chrome (over that iframe or wherever the pointer is); the frame then never sees the
			// last move. A frame with no drag running ignores the relay.
			this.#onFramePanRelease(event.screenX, event.screenY);
		}
	};

	// Autoscroll (mousedown) and Linux paste (mouseup, auxclick) of a middle press that started a
	// stage drag. A press that never reached startDrag (rename field, composer) keeps its default.
	blockMiddleDefault = (event: MouseEvent): void => {
		if (event.button !== 1 || !this.#middleDefaultBlocked) {
			return;
		}
		event.preventDefault();
		if (event.type === 'auxclick') {
			this.#middleDefaultBlocked = false;
		}
	};
}
