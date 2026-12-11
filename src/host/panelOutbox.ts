import type {
	ArtboardEditedMessage,
	CommentAddedMessage,
	CommentSavedMessage,
	CanvasUpdatedMessage,
	CommentsUpdatedMessage,
	CopiedMessage,
	FrameActionMessage,
	FrameSavedMessage,
	HostMessage,
	PanelCommandMessage,
	PanelAgentStatus,
	PageSavedMessage,
	RevealFrameMessage,
	UiErrorMessage,
	UiStatusMessage,
} from '../webview/hostMessages';
import type { CanvasViewFrame } from '../disk/canvasView';
import { type CanvasSnapshot, postedFrameFromSnapshot } from './canvasSnapshot';
import type * as editHistory from './editHistory';

// The nonce, the assets base and the history flags are added at send time.
type CanvasHostView = {
	updated: Omit<CanvasUpdatedMessage, 'type' | 'cspNonce' | 'assetsBase' | 'frames' | 'reload'> & {
		frames: CanvasViewFrame[];
	};
	errorMessage?: string;
	reload?: true;
};

type UiStatusPartial = Partial<Omit<UiStatusMessage, 'type'>>;

// Every answer to one chrome request: posted only while ready, never held or replayed. 13l's
// frame:action is not an answer but rides this path: a right-click needs a mounted chrome. 13g2's
// panel:command neither: a palette command acts on the chrome that is up now.
export type PanelAnswer =
	| CommentAddedMessage
	| CommentSavedMessage
	| CopiedMessage
	| ArtboardEditedMessage
	| PageSavedMessage
	| FrameSavedMessage
	| FrameActionMessage
	| PanelCommandMessage
	| UiErrorMessage;

type PanelOutbox = {
	postSnapshot: (snapshot: CanvasSnapshot, options?: { reload?: true }) => void;
	postUiStatus: (partial: UiStatusPartial) => void;
	postComments: (comments: Omit<CommentsUpdatedMessage, 'type'>) => void;
	postAnswer: (answer: PanelAnswer) => void;
	postRevealFrame: (message: RevealFrameMessage) => void;
	markReady: () => void;
	markHidden: () => void;
	reset: () => void;
};

// Nothing before artboard:ready, then the latest view, status, comments and reveal. Answers are never
// held: a chrome that reloaded has no request. Every new snapshot goes through
// keepUnchangedHistories whatever its caller, and each canvas:updated reads the history flags when
// sent, so a replay after a webview reload is never stale.
export const createPanelOutbox = ({
	post,
	readCspNonce,
	readAssetsBase,
	readHistoryFlags,
	keepUnchangedHistories,
}: {
	post: (message: HostMessage) => void;
	readCspNonce: () => string;
	// The webview URI of .vibeboard/assets/ with a trailing slash; null with no folder open.
	readAssetsBase: () => string | null;
	// Injected so the outbox stays testable without editHistory's module store.
	readHistoryFlags: typeof editHistory.historyFlags;
	keepUnchangedHistories: typeof editHistory.keepUnchangedHistories;
}): PanelOutbox => {
	let chromeReady = false;
	let pendingView: CanvasHostView | undefined;
	let pendingUiStatus: {
		mcpAvailable?: boolean;
		handoffStale: boolean;
		agentStatus: PanelAgentStatus;
	} = { handoffStale: false, agentStatus: null };
	let pendingComments: CommentsUpdatedMessage | undefined;
	// 13g2: Go to's latest frame jump, sent once after the view it lands on, then cleared.
	let pendingReveal: RevealFrameMessage | undefined;

	const flushView = (): void => {
		if (!chromeReady || pendingView === undefined) {
			return;
		}
		const { updated, reload } = pendingView;
		post({
			type: 'canvas:updated',
			...updated,
			// Only on a reload refresh's view, so every other post is as before.
			...(reload === true ? { reload } : {}),
			// The posted page's flags only: the same frame id on another page is another history.
			frames: updated.frames.map((frame) => ({
				...frame,
				...readHistoryFlags({ pageId: updated.pageId, frameId: frame.id }),
			})),
			cspNonce: readCspNonce(),
			assetsBase: readAssetsBase(),
		});
		if (pendingView.errorMessage !== undefined) {
			post({ type: 'artboard:error', message: pendingView.errorMessage });
		}
	};

	const flushUiStatus = (): void => {
		if (!chromeReady || pendingUiStatus.mcpAvailable === undefined) {
			return;
		}
		post({
			type: 'ui:status',
			mcpAvailable: pendingUiStatus.mcpAvailable,
			handoffStale: pendingUiStatus.handoffStale,
			agentStatus: pendingUiStatus.agentStatus,
		});
	};

	const flushComments = (): void => {
		if (chromeReady && pendingComments !== undefined) {
			post(pendingComments);
		}
	};

	const flushReveal = (): void => {
		if (chromeReady && pendingReveal !== undefined) {
			post(pendingReveal);
			pendingReveal = undefined;
		}
	};

	const postUiStatus = (partial: UiStatusPartial): void => {
		if (partial.mcpAvailable !== undefined) {
			pendingUiStatus.mcpAvailable = partial.mcpAvailable;
		}
		if (partial.handoffStale !== undefined) {
			pendingUiStatus.handoffStale = partial.handoffStale;
		}
		// `null` is a value to store; only an absent key keeps the last one.
		if (partial.agentStatus !== undefined) {
			pendingUiStatus.agentStatus = partial.agentStatus;
		}
		flushUiStatus();
	};

	return {
		postSnapshot: (snapshot, options) => {
			keepUnchangedHistories({ pageId: snapshot.pageId, frames: snapshot.frames });
			pendingView = {
				updated: {
					pageId: snapshot.pageId,
					activeArtboardId: snapshot.activeArtboardId,
					generation: snapshot.generation,
					frames: snapshot.frames.map(postedFrameFromSnapshot),
					pages: snapshot.pages,
				},
				errorMessage: snapshot.errorMessage,
				...(options?.reload === true ? { reload: true } : {}),
			};
			postUiStatus({ handoffStale: snapshot.handoffStale });
			flushView();
		},
		postUiStatus,
		postComments: (comments) => {
			pendingComments = { type: 'comments:updated', ...comments };
			flushComments();
		},
		postAnswer: (answer) => {
			if (chromeReady) {
				post(answer);
			}
		},
		postRevealFrame: (message) => {
			pendingReveal = message;
			flushReveal();
		},
		// A second artboard:ready (webview reload) re-sends the cached view, status and comments.
		markReady: () => {
			chromeReady = true;
			flushView();
			flushUiStatus();
			flushComments();
			flushReveal();
		},
		// A hidden webview (no retainContextWhenHidden) loses posts and reloads on show, then posts
		// artboard:ready again: hold everything until then.
		markHidden: () => {
			chromeReady = false;
		},
		// Panel disposed: drop the view, comments and stale flag; mcpAvailable and agentStatus are
		// process state and survive (the status store re-publishes only on a refresh).
		reset: () => {
			chromeReady = false;
			pendingView = undefined;
			pendingComments = undefined;
			pendingReveal = undefined;
			pendingUiStatus = {
				mcpAvailable: pendingUiStatus.mcpAvailable,
				handoffStale: false,
				agentStatus: pendingUiStatus.agentStatus,
			};
		},
	};
};
