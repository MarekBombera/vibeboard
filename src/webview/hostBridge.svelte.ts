import type { PageWork, SeenPages } from './agentWork';
import {
	type ChromeFrameMessage,
	FRAME_PASTE_REQUEST_MESSAGE,
	FRAME_PICK_MESSAGE,
	FRAME_READY_MESSAGE,
	PAN_MOVE_MESSAGE,
	PASTE_TEXT_MESSAGE,
	type FrameMessage,
	isRecord,
} from './frame/frameMessages';
import { parseFrameMessage } from './frame/frameMessageSchema';
import {
	type ArtboardEditMessage,
	type ArtboardHistoryMessage,
	type ChromeMessage,
	type CommentRequestMessage,
	type FrameActivateMessage,
	type FrameHeightsMessage,
	type FramePlaceMessage,
	type FrameRequestMessage,
	type HostMessage,
	type PagePost,
	type PageRequestMessage,
	type StartAction,
} from './hostMessages';
import { isPortOnlyMessage } from './elementDelete';
import { parseHostMessage, routeMessage } from './hostMessageGuard';
import type { PanelWidths } from './panelWidths';
import {
	parseSavedAgentWork,
	parseSavedCommentUi,
	parseSavedFrameHeights,
	parseSavedPanelWidths,
	parseSavedRecentColors,
	parseSavedSeenPages,
	parseSavedStageView,
	type SavedCommentUi,
	type SavedFrameHeights,
	type SavedStageView,
} from './savedState';

type VsCodeApi = {
	postMessage: (message: ChromeMessage) => void;
	getState: () => unknown;
	setState: (state: unknown) => void;
};

declare const acquireVsCodeApi: () => VsCodeApi;

const vscodeApi = acquireVsCodeApi();

// Webview state is one record; each save keeps the other keys, so no save erases another's.
const savedRecord = (): Record<string, unknown> => {
	const state = vscodeApi.getState();
	return isRecord(state) ? { ...state } : {};
};

export const readScreenRatio = (): { ratio: unknown; dpr: unknown } => {
	const state = savedRecord();
	return { ratio: state.screenRatio, dpr: state.screenRatioDpr };
};

export const saveScreenRatio = (screenRatio: number, screenRatioDpr: number | undefined): void => {
	vscodeApi.setState({ ...savedRecord(), screenRatio, screenRatioDpr });
};

export const readSavedStageView = (): SavedStageView | undefined =>
	parseSavedStageView(savedRecord().stageView);

export const saveStageView = (stageView: SavedStageView): void => {
	vscodeApi.setState({ ...savedRecord(), stageView });
};

export const readSavedFrameHeights = (pageId: string): SavedFrameHeights =>
	parseSavedFrameHeights(vscodeApi.getState(), pageId);

// Replaces only this page's entry. Object.fromEntries defines own keys, so `__proto__` stays a key.
// ponytail: a deleted page's entry stays until the panel closes (a few numbers per page). Upgrade:
// prune keys not in the posted page list.
export const saveFrameHeights = (pageId: string, heights: SavedFrameHeights): void => {
	const record = savedRecord();
	const pages = isRecord(record.frameHeights) ? record.frameHeights : {};
	vscodeApi.setState({
		...record,
		frameHeights: Object.fromEntries([
			...Object.entries(pages).filter(([key]) => key !== pageId),
			[pageId, Object.fromEntries(heights)],
		]),
	});
};

export const readSavedAgentWork = (pageId: string): PageWork | undefined =>
	parseSavedAgentWork(vscodeApi.getState(), pageId);

// Writes this page's entry; with a non-empty `pageIds` it also drops entries of pages not in it,
// never this page's. Plain objects (structured clone, no $state proxy).
export const saveAgentWork = ({
	pageId,
	work,
	pageIds,
}: {
	pageId: string;
	work: PageWork;
	pageIds: readonly string[];
}): void => {
	const record = savedRecord();
	const pages = isRecord(record.agentWork) ? record.agentWork : {};
	const listed = new Set(pageIds);
	vscodeApi.setState({
		...record,
		agentWork: Object.fromEntries([
			...Object.entries(pages).filter(
				([key]) => key !== pageId && (listed.size === 0 || listed.has(key)),
			),
			[
				pageId,
				{
					known: Object.fromEntries(work.known),
					unseen: Object.fromEntries(
						[...work.unseen].map(([id, { kind, sequence }]) => [id, { kind, sequence }]),
					),
					sequence: work.sequence,
					dismissed: work.dismissed,
				},
			],
		]),
	});
};

export const readSavedSeenPages = (): SeenPages | undefined =>
	parseSavedSeenPages(vscodeApi.getState());

export const saveSeenPages = (seen: SeenPages): void => {
	vscodeApi.setState({ ...savedRecord(), seenPages: Object.fromEntries(seen) });
};

export const readSavedCommentsPanelOpen = (): boolean => savedRecord().commentsPanelOpen === true;

export const saveCommentsPanelOpen = (open: boolean): void => {
	vscodeApi.setState({ ...savedRecord(), commentsPanelOpen: open });
};

export const readSavedRecentColors = (): readonly string[] =>
	parseSavedRecentColors(vscodeApi.getState());

// A plain snapshot, never the $state proxy.
export const saveRecentColors = (recentColors: readonly string[]): void => {
	vscodeApi.setState({ ...savedRecord(), recentColors: [...recentColors] });
};

export const readSavedPanelWidths = (): PanelWidths => parseSavedPanelWidths(vscodeApi.getState());

// A plain integer snapshot, never the $state proxy (setState's structured clone throws on one).
export const savePanelWidths = (widths: PanelWidths): void => {
	vscodeApi.setState({
		...savedRecord(),
		panelWidths: { comments: widths.comments, inspector: widths.inspector },
	});
};

export const readSavedCommentUi = (): SavedCommentUi => parseSavedCommentUi(vscodeApi.getState());

// Snapshot: insurance, setState's structured clone throws on a $state proxy. A key at its default
// is left out; the previous record's `mode` (and the pre-9d `commentMode` key) is dropped first,
// so leaving a mode is saved too.
export const saveCommentUi = (ui: SavedCommentUi): void => {
	const {
		mode: _mode,
		commentMode: _commentMode,
		commentDraft: _commentDraft,
		openThreadId: _openThreadId,
		replyDrafts: _replyDrafts,
		...others
	} = savedRecord();
	const { mode, commentDraft, openThreadId, replyDrafts } = $state.snapshot(ui);
	vscodeApi.setState({
		...others,
		...(mode === 'interact' ? {} : { mode }),
		...(commentDraft === undefined ? {} : { commentDraft }),
		...(openThreadId === undefined ? {} : { openThreadId }),
		...(Object.keys(replyDrafts).length === 0 ? {} : { replyDrafts }),
	});
};

// The only place a page-bound request gets its page: the pure rules build it page-free.
// Snapshot: insurance; the callers' state is $state.raw, but postMessage's structured clone throws
// DataCloneError on a $state proxy.
export const pageBoundPost =
	(
		pageId: string,
	): PagePost<
		| FramePlaceMessage
		| FrameHeightsMessage
		| FrameActivateMessage
		| CommentRequestMessage
		| ArtboardEditMessage
		| ArtboardHistoryMessage
		| FrameRequestMessage
	> =>
	(message) => {
		vscodeApi.postMessage({ ...$state.snapshot(message), pageId });
	};

// Not page-bound: the message's `pageId` is the target page, so none is added. Built from plain
// values, so no snapshot.
export const postPageRequest = (message: PageRequestMessage): void => {
	vscodeApi.postMessage(message);
};

// Not page-bound and not a request: the host re-reads the open page and answers with a reload
// canvas:updated.
export const postPanelReload = (): void => {
	vscodeApi.postMessage({ type: 'panel:reload' });
};

// G: the host opens Go to's QuickPick (13g2).
export const postGoTo = (): void => {
	vscodeApi.postMessage({ type: 'panel:go-to' });
};

// An empty-state button (13p): fire-and-forget, the host runs one command.
export const postStartAction = (action: StartAction): void => {
	vscodeApi.postMessage({ type: 'start:action', action });
};

// A frame's asset as a data: URL from the host's read (panelAssets.ts); undefined on a refusal or
// after 30 s without an answer. Every asset:loaded is consumed here, matched or not.
const ASSET_TIMEOUT_MS = 30_000;
const pendingAssets = new Map<string, (dataUrl: string | undefined) => void>();

export const requestAsset = (name: string): Promise<string | undefined> =>
	new Promise((resolve) => {
		const requestId = crypto.randomUUID();
		const timer = setTimeout(() => {
			pendingAssets.delete(requestId);
			resolve(undefined);
		}, ASSET_TIMEOUT_MS);
		pendingAssets.set(requestId, (dataUrl) => {
			clearTimeout(timer);
			pendingAssets.delete(requestId);
			resolve(dataUrl);
		});
		vscodeApi.postMessage({ type: 'asset:read', requestId, name });
	});

// 15d: the clipboard's plain text from the host's read (panelClipboard.ts) for a paste in a frame;
// undefined on a failed read or after 5 s without an answer. Every clipboard:text is consumed here.
const CLIPBOARD_TIMEOUT_MS = 5000;
const pendingClipboard = new Map<string, (text: string | undefined) => void>();

const requestClipboardText = (): Promise<string | undefined> =>
	new Promise((resolve) => {
		const requestId = crypto.randomUUID();
		const timer = setTimeout(() => {
			pendingClipboard.delete(requestId);
			resolve(undefined);
		}, CLIPBOARD_TIMEOUT_MS);
		pendingClipboard.set(requestId, (text) => {
			clearTimeout(timer);
			pendingClipboard.delete(requestId);
			resolve(text);
		});
		vscodeApi.postMessage({ type: 'clipboard:read', requestId });
	});

// The only chrome → frame send. '*' because a sandboxed frame has an opaque origin; the frame can
// only navigate to blob: (chrome CSP frame-src), a document its own script made. The payload is a
// command or this frame's own data (its comment ids and selectors, its element's edit preview),
// never comment bodies or another frame's data.
export const postToFrame = (iframe: HTMLIFrameElement, message: ChromeFrameMessage): void => {
	iframe.contentWindow?.postMessage(message, '*');
};

// 13m key ports (F-443, F-447). The runtime sends the port-only keys (`PORT_ONLY_KEYS`: element
// delete, move earlier, move later), a trusted drag's cd:drop (13n2), a typed-in-place
// cd:text-commit, a middle press's cd:pan-capture, a paste's cd:paste-request (15d) and a copy of
// each cd:pick (F-415) on a
// MessagePort it transfers with its cd:ready, posted before any design script runs, with its location.href.
// Frame.svelte arms the iframe with the blob URL right before it sets src (dropping the old load's
// port); only a cd:ready carrying that URL takes the arm and its port. The previous document
// (still live until the new blob commits), a stale cd:ready from it, a second cd:ready in one load
// (a design that replaced its document) and a load the chrome did not start (a blob:
// self-navigation) all carry another URL or come after the arm is taken: their ports are ignored.
const keyPortArms = new WeakMap<HTMLIFrameElement, string>();
const keyPorts = new WeakMap<HTMLIFrameElement, MessagePort>();

// F-415: the chrome acts only on a cd:pick from the key port. The runtime posts each pick on the
// window too, where it lands after the click's focus change (the port has no order with focus,
// and the popover and the Undo target read focus at the pick). So a port pick waits for its
// window twin (the same parsed message); the twin's own content is never used, so a forged window
// pick changes nothing. A second port pick releases one still waiting, so a lost twin delays a pick
// by one, never drops it.
// ponytail: a twin left over (a forged window pick, or the window copy of a pick the next port pick
// already released) equal to a later real pick releases it early, maybe before its focus; twins are
// capped at MAX_PICK_TWINS. Upgrade path: a pick id that only the key channel carries.
const MAX_PICK_TWINS = 8;
type PickTwins = { waiting: { message: FrameMessage; key: string } | undefined; twins: string[] };
const pickTwins = new WeakMap<HTMLIFrameElement, PickTwins>();
const pickTwinsOf = (iframe: HTMLIFrameElement): PickTwins => {
	const known = pickTwins.get(iframe);
	if (known !== undefined) {
		return known;
	}
	const fresh: PickTwins = { waiting: undefined, twins: [] };
	pickTwins.set(iframe, fresh);
	return fresh;
};
export const relayPanMove = (iframe: HTMLIFrameElement, event: PointerEvent): void => {
	const bounds = iframe.getBoundingClientRect();
	const message: ChromeFrameMessage = {
		type: PAN_MOVE_MESSAGE,
		x: event.clientX - bounds.left,
		y: event.clientY - bounds.top,
		screenX: event.screenX,
		screenY: event.screenY,
		time: performance.timeOrigin + event.timeStamp,
	};
	keyPorts.get(iframe)?.postMessage(message);
};

// F-500: a frame whose new document is still being stamped (an asset read can take 30 s) still shows
// the old one. From here until armKeyPort, its port is closed and its window posts are dropped, so a
// pick, height or key from the old document never counts for the new one.
const staleDocuments = new WeakSet<HTMLIFrameElement>();

// Also while armed: until the new document's cd:ready takes the port, the chrome's pick is the old
// document's.
export const isStaleDocument = (iframe: HTMLIFrameElement | undefined): boolean =>
	iframe !== undefined && (staleDocuments.has(iframe) || keyPortArms.has(iframe));

export const disarmKeyPort = (iframe: HTMLIFrameElement): void => {
	keyPorts.get(iframe)?.close();
	keyPorts.delete(iframe);
	pickTwins.delete(iframe);
	keyPortArms.delete(iframe);
	staleDocuments.add(iframe);
};

// ponytail: a design that reloads or replaces its own document (location.reload(), a blob
// self-navigation, document.open after load) keeps the dead port, so it gets no picks in Edit or
// Comment until the panel reloads the frame (an agent write, Reload from Disk); nothing is lost.
// Upgrade path: a document id on frame messages, so a safe re-arm can take its new port.
export const armKeyPort = (iframe: HTMLIFrameElement, blobUrl: string): void => {
	disarmKeyPort(iframe);
	staleDocuments.delete(iframe);
	keyPortArms.set(iframe, blobUrl);
};

// Never an asset:loaded or clipboard:text: the bridge consumes every one (requestAsset,
// requestClipboardText), so the type rules them out.
export type BridgedHostMessage = Exclude<HostMessage, { type: 'asset:loaded' | 'clipboard:text' }>;

type HostBridgeArgs = {
	// Read at message time (the mounted page's iframes), so a page change needs no new subscription.
	iframes: () => ReadonlyMap<string, HTMLIFrameElement>;
	onHostMessage: (message: BridgedHostMessage) => void;
	onFrameMessage: (frameId: string, message: FrameMessage) => void;
};

// Call during component init: subscribes once, posts artboard:ready after the listener exists.
export const connectHostBridge = ({
	iframes,
	onHostMessage,
	onFrameMessage,
}: HostBridgeArgs): void => {
	$effect(() => {
		const takeKeyPort = (
			frameId: string,
			url: string | undefined,
			port: MessagePort | undefined,
		): void => {
			const iframe = iframes().get(frameId);
			if (
				port === undefined ||
				url === undefined ||
				iframe === undefined ||
				keyPortArms.get(iframe) !== url
			) {
				return;
			}
			keyPortArms.delete(iframe);
			keyPorts.set(iframe, port);
			port.onmessage = (portEvent): void => {
				const message = parseFrameMessage(portEvent.data);
				if (
					keyPorts.get(iframe) !== port ||
					iframes().get(frameId) !== iframe ||
					message === undefined
				) {
					return;
				}
				// 15d: answered on this port only, and only while it is still this frame's. Always answered
				// (empty text on a failed read or a timeout): the frame matches answers to its pastes in order.
				if (message.type === FRAME_PASTE_REQUEST_MESSAGE) {
					void requestClipboardText().then((text) => {
						if (keyPorts.get(iframe) === port) {
							port.postMessage({ type: PASTE_TEXT_MESSAGE, text: text ?? '' });
						}
					});
					return;
				}
				if (message.type === FRAME_PICK_MESSAGE) {
					const state = pickTwinsOf(iframe);
					if (state.waiting !== undefined) {
						onFrameMessage(frameId, state.waiting.message);
					}
					const key = JSON.stringify(message);
					const twin = state.twins.indexOf(key);
					state.waiting = twin === -1 ? { message, key } : undefined;
					if (twin !== -1) {
						state.twins.splice(twin, 1);
						onFrameMessage(frameId, message);
					}
				} else if (isPortOnlyMessage(message)) {
					// A key or drop acts on the pick before it, so a waiting pick lands first.
					const waiting = pickTwins.get(iframe)?.waiting;
					if (waiting !== undefined) {
						pickTwinsOf(iframe).waiting = undefined;
						onFrameMessage(frameId, waiting.message);
					}
					onFrameMessage(frameId, message);
				}
			};
		};
		const handleMessage = (event: MessageEvent): void => {
			const route = routeMessage({
				source: event.source,
				origin: event.origin,
				iframes: iframes(),
			});
			if (route.kind === 'frame') {
				// ponytail: rejects are not logged (wheel fires at 60+ Hz), and a late cd:frame-height or
				// cd:frame-wheel from a previous document is accepted (a late cd:pick comes on its closed
				// port and is never delivered). Upgrade: a sampled reject count posted to the host log; a
				// document id on frame messages.
				const message = parseFrameMessage(event.data);
				const iframe = iframes().get(route.frameId);
				if (message === undefined || iframe === undefined || staleDocuments.has(iframe)) {
					return;
				}
				if (message.type === FRAME_PICK_MESSAGE) {
					const state = pickTwinsOf(iframe);
					const key = JSON.stringify(message);
					if (state.waiting?.key === key) {
						const { waiting } = state;
						state.waiting = undefined;
						onFrameMessage(route.frameId, waiting.message);
					} else {
						state.twins = [...state.twins, key].slice(-MAX_PICK_TWINS);
					}
					return;
				}
				if (isPortOnlyMessage(message)) {
					return;
				}
				if (message.type === FRAME_READY_MESSAGE) {
					takeKeyPort(route.frameId, message.url, event.ports[0]);
				}
				onFrameMessage(route.frameId, message);
				return;
			}
			if (route.kind === 'drop') {
				return;
			}
			const message = parseHostMessage(event.data);
			if (message?.type === 'asset:loaded') {
				pendingAssets.get(message.requestId)?.(message.dataUrl ?? undefined);
				return;
			}
			if (message?.type === 'clipboard:text') {
				pendingClipboard.get(message.requestId)?.(message.text ?? undefined);
				return;
			}
			if (message !== undefined) {
				onHostMessage(message);
			}
		};
		window.addEventListener('message', handleMessage);
		vscodeApi.postMessage({ type: 'artboard:ready' });
		return () => {
			window.removeEventListener('message', handleMessage);
		};
	});
};
