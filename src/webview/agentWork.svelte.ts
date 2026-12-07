import { untrack } from 'svelte';

import {
	agentChip,
	frameChanges,
	type FrameWork,
	markFramesSeen,
	type PageWork,
} from './agentWork';
import type { CanvasState } from './canvasState.svelte';
import type { FrameRecord } from './canvasFrames';
import { frameLabel } from './commentsPanel';
import { readSavedAgentWork, saveAgentWork } from './hostBridge.svelte';
import { framesOnScreen } from './stageGeometry';

const NO_UNSEEN: ReadonlyMap<string, FrameWork> = new Map();

// One page's Agent work (13b): frames changed outside this panel that the user has not seen yet,
// and the stage chip. Created once by DesignPage, after CanvasState. Nothing here moves the view
// or focus (D18): only the caller of `show` does.
// ponytail: a page first staged after its changes happened has no frame baseline, so its frames
// get no dots, and a closed-then-reopened panel has lost both saved maps, so the chrome shows no
// page dots while the sidebar rows still say `updated`; a user edit whose answer was lost to a
// webview reload, or that was committed by the blur of a page switch and answered after its page
// unmounted, shows as `updated` on return and gives that page a page dot (an answer is never
// replayed to an unmounted page); both saved maps (agentWork, seenPages) are keyed by page id
// only, so after a workspace folder change a page id the old folder also had starts from its
// known hashes (its frames that differ read as Agent work) and the new folder's pages can show
// page dots. Upgrade path: the host
// posts per-page frame hashes and its seen map.
export class AgentWork {
	#work: PageWork | undefined = $state.raw();
	// The panel document has focus (focus inside a frame's iframe included).
	#focused = $state(document.hasFocus());
	#applied = false;
	// Changes only when a record's hash does (an adopted own save between canvas:updated posts), so
	// the saved `known` follows it at once and a reload before the echo never flags the user's edit.
	readonly #recordHashes = $derived.by(() =>
		this.#canvas.frames.map((frame) => `${frame.id}\n${frame.hash}`).join('\n'),
	);

	readonly #pageId: string;
	readonly #canvas: CanvasState;
	readonly #pageIds: () => readonly string[];

	readonly unseen: ReadonlyMap<string, FrameWork> = $derived(this.#work?.unseen ?? NO_UNSEEN);
	readonly onScreen = $derived.by(() =>
		framesOnScreen({
			frames: this.#canvas.displayFrames,
			view: this.#canvas.committedView,
			viewportWidth: this.#canvas.viewportWidth,
			viewportHeight: this.#canvas.viewportHeight,
		}),
	);
	readonly chip = $derived.by(() =>
		this.#canvas.committedView === undefined
			? undefined
			: agentChip({
					work: this.#work,
					onScreenIds: this.onScreen,
					labelOf: (id) => frameLabel(this.#canvas.frames, id),
				}),
	);

	constructor({
		pageId,
		canvas,
		pageIds,
	}: {
		pageId: string;
		canvas: CanvasState;
		pageIds: () => readonly string[];
	}) {
		this.#pageId = pageId;
		this.#canvas = canvas;
		this.#pageIds = pageIds;

		// Focus moving into a frame's iframe blurs the window while hasFocus() stays true, so a blur
		// re-reads a task later.
		$effect(() => {
			let timer: ReturnType<typeof setTimeout> | undefined;
			const onFocus = (): void => {
				this.#focused = document.hasFocus();
			};
			const onBlur = (): void => {
				this.#focused = document.hasFocus();
				clearTimeout(timer);
				timer = setTimeout(onFocus, 0);
			};
			window.addEventListener('focus', onFocus);
			window.addEventListener('blur', onBlur);
			return () => {
				window.removeEventListener('focus', onFocus);
				window.removeEventListener('blur', onBlur);
				clearTimeout(timer);
			};
		});

		// 13b-D1: an unseen frame on screen while the panel has focus is seen.
		$effect(() => {
			if (!this.#focused || this.#work === undefined || this.#canvas.committedView === undefined) {
				return;
			}
			const ids = [...this.onScreen].filter((id) => this.unseen.has(id));
			if (ids.length > 0) {
				this.#work = markFramesSeen({ work: this.#work, ids });
			}
		});

		$effect(() => {
			const work = this.#work;
			// Read for its changes only; the records themselves are read untracked below.
			void this.#recordHashes;
			if (work === undefined || this.#pageId === '') {
				return;
			}
			const known = new Map(work.known);
			for (const { id, hash } of untrack(() => this.#canvas.frames)) {
				if (hash !== '') {
					known.set(id, hash);
				}
			}
			saveAgentWork({
				pageId: this.#pageId,
				work: { ...work, known },
				pageIds: untrack(this.#pageIds),
			});
		});
	}

	// After each canvas:updated is applied; `before` is canvas.frames before it. The first apply of
	// the mount starts from the saved work (none saved: a baseline, nothing flagged).
	noteCanvas = (before: readonly FrameRecord[]): void => {
		if (this.#pageId === '') {
			return;
		}
		const frames = this.#canvas.frames;
		if (!this.#applied) {
			this.#applied = true;
			this.#work = frameChanges({ work: readSavedAgentWork(this.#pageId), frames });
			return;
		}
		this.#work = frameChanges({ work: this.#work, frames, adopted: before });
	};

	// The chip's Show: the target is seen (the caller's reveal puts it on screen).
	show = (): string | undefined => {
		const targetId = this.chip?.targetId;
		if (targetId === undefined || this.#work === undefined) {
			return undefined;
		}
		this.#work = markFramesSeen({ work: this.#work, ids: [targetId] });
		return targetId;
	};

	// 13b-D4: hides the chip until the next change; the dots stay until seen.
	dismiss = (): void => {
		if (this.#work !== undefined) {
			this.#work = { ...this.#work, dismissed: this.#work.sequence };
		}
	};
}
