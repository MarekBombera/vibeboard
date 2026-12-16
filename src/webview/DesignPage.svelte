<script module lang="ts">
	import type { CommentDraft } from './commentPopover';
	import type { FrameMode } from './frame/frameMessages';

	// The page's comment UI to save, stamped with its own pageId (never App's stage id), so a read
	// taken mid-swap names the right page. `draft` is the live one; `threadId` the live or held one.
	export type PageSavable = {
		pageId: string;
		mode: FrameMode;
		draft: CommentDraft | undefined;
		threadId: string | undefined;
		replyDrafts: Record<string, string>;
	};
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	import { AgentWork } from './agentWork.svelte';
	import Banners from './Banners.svelte';
	import { liveIframeIds } from './canvasFrames';
	import { CanvasState } from './canvasState.svelte';
	import { CommentPicker } from './commentPicker.svelte';
	import CommentPopover from './CommentPopover.svelte';
	import CommentsPanel from './CommentsPanel.svelte';
	import { frameLabel, liveRegionText } from './commentsPanel';
	import { CommentsState } from './commentsState.svelte';
	import { EditState } from './editState.svelte';
	import FirstRun from './FirstRun.svelte';
	import { FrameActions } from './frameActions.svelte';
	import {
		type BridgedHostMessage,
		pageBoundPost,
		postPanelReload,
		postStartAction,
	} from './hostBridge.svelte';
	import { PageKeys } from './pageKeys.svelte';
	import type { Platform } from './shortcuts';
	import ShortcutSheet from './ShortcutSheet.svelte';
	import CommentThread from './CommentThread.svelte';
	import type { FrameMessage } from './frame/frameMessages';
	import type { StageFrameGesture } from './frameGesture';
	import runtimeSource from './frame/runtime.ts?iife';
	import type {
		CanvasUpdatedMessage,
		CommentsUpdatedMessage,
		PanelAgentStatus,
		RevealFrameMessage,
	} from './hostMessages';
	import { isPageComments, type PageStart } from './pageStart';
	import PagesMenu from './PagesMenu.svelte';
	import type { PagesMenuState } from './pagesMenuState.svelte';
	import type { PanelWidthsState } from './panelWidths.svelte';
	import Pins from './Pins.svelte';
	import { PinThread } from './pinThread.svelte';
	import Stage from './Stage.svelte';
	import Toolbar from './Toolbar.svelte';
	import Inspector from './Inspector.svelte';
	import Toast from './ui/Toast.svelte';

	// One page's chrome. App remounts it ({#key}) for another page, so nothing here outlives its
	// page: frames, iframes, picks, pins, threads, composers, drafts and requests all start again.
	// `pages` and `widths` are App's: the page menu and the side-panel widths span pages.
	let {
		start,
		mcpUnavailable,
		handoffStale,
		agentStatus,
		pages,
		widths,
		reveal,
		onRevealed,
	}: {
		start: PageStart;
		mcpUnavailable: boolean;
		handoffStale: boolean;
		agentStatus: PanelAgentStatus;
		pages: PagesMenuState;
		widths: PanelWidthsState;
		// 13g2: Go to's frame jump; applied once, after this page's first committed view.
		reveal: RevealFrameMessage | undefined;
		onRevealed: () => void;
	} = $props();

	// Read once, untracked: App never changes a mounted page's start (another page remounts), and
	// drops its canvas and comments once this page has applied them.
	const {
		pageId,
		mode,
		replyDrafts,
		heldThreadId,
		heldDraft,
		canvas: startCanvas,
		comments: startComments,
	} = untrack(() => start);
	// One module per domain, in dependency order: PinThread's $effect.pre runs on creation and reads
	// the canvas and the comments.
	const post = pageBoundPost(pageId);
	const canvas = new CanvasState({ pageId, post });
	const agentWork = new AgentWork({
		pageId,
		canvas,
		pageIds: () => pages.pages.map((page) => page.id),
	});
	const comments = new CommentsState({ post, replyDrafts });
	const pinThread = new PinThread({ canvas, comments, heldThreadId });
	const picker = new CommentPicker({ canvas, pinThread, post, mode, heldDraft });
	const edit = new EditState({ canvas, picker, post });
	const keys = new PageKeys({ canvas, picker, edit, comments, pinThread });
	const frameActions = new FrameActions({ pageId, canvas, post, stage: () => pinThread.stage });
	// Read once: shortcut labels are macOS symbols or words.
	const platform: Platform = /Mac/.test(navigator.userAgent) ? 'mac' : 'other';

	const keepLiveCommentState = (): void => {
		const liveFrameIds = liveIframeIds(canvas.frames);
		picker.keepLiveState(liveFrameIds);
		pinThread.keepLiveAnchors(liveFrameIds);
	};

	const applyCanvas = (message: CanvasUpdatedMessage): void => {
		const before = canvas.frames;
		canvas.applyCanvasUpdated(message);
		agentWork.noteCanvas(before);
		keepLiveCommentState();
		picker.restoreHeldDraft();
		edit.handleFramesChanged();
		frameActions.framesChanged();
	};

	const applyComments = (message: CommentsUpdatedMessage): void => {
		if (!isPageComments({ listPageId: message.pageId, pageId })) {
			return;
		}
		comments.applyCommentsUpdated(message);
		pinThread.sendAnchors(liveIframeIds(canvas.frames));
	};

	// Every host message but ui:status and page:saved (App holds them). Answers to another page's
	// requests match no requestId here and are dropped.
	export const handleHostMessage = (
		message: Exclude<BridgedHostMessage, { type: 'ui:status' | 'page:saved' | 'panel:reveal-frame' }>,
	): void => {
		if (message.type === 'canvas:updated') {
			applyCanvas(message);
			return;
		}
		if (message.type === 'artboard:error') {
			canvas.applyArtboardError(message.message);
			return;
		}
		if (message.type === 'comments:updated') {
			applyComments(message);
			return;
		}
		if (message.type === 'comment:added') {
			picker.handleCommentAnswer(message);
			return;
		}
		// A ui:error answers a draft, an action, the copy-open request, an edit or a frame request;
		// UUIDs never cross-match.
		if (message.type === 'ui:error') {
			picker.handleCommentAnswer(message);
			comments.handleAnswer(message);
			edit.handleEditAnswer(message);
			frameActions.handleAnswer(message);
			return;
		}
		if (message.type === 'frame:saved') {
			frameActions.handleAnswer(message);
			return;
		}
		if (message.type === 'frame:action') {
			frameActions.handleAction(message);
			return;
		}
		if (message.type === 'panel:command') {
			keys.runCommand(message.command);
			return;
		}
		if (message.type === 'comment:saved' || message.type === 'ui:copied') {
			comments.handleAnswer(message);
			return;
		}
		edit.handleEditAnswer(message);
	};

	export const handleFrameMessage = (frameId: string, message: FrameMessage): void => {
		const frame = canvas.frames.find((candidate) => candidate.id === frameId);
		if (frame === undefined) {
			return;
		}
		if (message.type === 'cd:ready' || message.type === 'cd:hover' || message.type === 'cd:pick') {
			picker.handlePickMessage(frame, message);
			// A new document: its old answers are gone, and it measures after the cd:mode above.
			if (message.type === 'cd:ready') {
				canvas.handlePanCapture(frameId, false);
				canvas.sendZoom(frameId);
				pinThread.resetFrameAnchors(frameId);
				edit.handleFrameReady(frameId);
			} else if (message.type === 'cd:pick') {
				edit.handlePick(message, frameId, document.activeElement === canvas.iframes.get(frameId));
				// A user pick the picker took makes its frame the stage's tab stop.
				if (!message.repost && picker.picking.pick?.frameId === frameId) {
					canvas.setStop(frameId);
				}
			}
			return;
		}
		if (message.type === 'cd:anchor-rects') {
			// Keyed by the sending frame, in any mode: a forged answer only moves its own pins.
			pinThread.handleAnchorRects(frameId, message.anchors);
			return;
		}
		if (message.type === 'cd:frame-height') {
			canvas.handleFrameHeight(frameId, message);
			return;
		}
		if (message.type === 'cd:key') {
			keys.handleFrameKey(frameId, message.key);
			return;
		}
		if (message.type === 'cd:drop-indicator') {
			picker.handleDropMessage(frameId, message);
			if (message.refused) {
				edit.handleDragRefused(frameId);
			}
			return;
		}
		if (message.type === 'cd:drop') {
			// Key port only (hostBridge): a trusted drag's release.
			picker.handleDropMessage(frameId, message);
			edit.handleDrop(frameId, message);
			return;
		}
		if (message.type === 'cd:text-commit') {
			// Key port only (hostBridge): a person's in-place text edit.
			edit.handleTextCommit(frameId, message);
			return;
		}
		if (message.type === 'cd:pan-capture') {
			canvas.handlePanCapture(frameId, message.active);
			return;
		}
		if (message.type === 'cd:pan') {
			// A middle-button drag inside the frame, in every mode: the one drag-pan path.
			canvas.handleFramePan(frameId, message.deltaX, message.deltaY);
			return;
		}
		if (message.type === 'cd:paste-request') {
			// 15d: the host bridge answers it on the key port and never passes it here.
			return;
		}
		canvas.handleFrameWheel(frame, message);
	};

	// The host bridge matches frame messages against these at message time.
	export const iframes: ReadonlyMap<string, HTMLIFrameElement> = canvas.iframes;

	// Called by App right before this page unmounts for another page.
	export const leave = (): void => {
		edit.discardDrafts();
	};

	// Reactive: App's save $effect re-runs on every change it reads. App also reads the mode here
	// right before a switch, to hand it to the next page.
	export const savable = (): PageSavable => ({
		pageId,
		mode: picker.picking.mode,
		draft: picker.savedDraft,
		threadId: pinThread.savedThreadId,
		replyDrafts: comments.savedReplyDrafts,
	});

	// Centre a frame, flash it and make it the stage's stop; `focus` moves focus to its label.
	const showFrame = (id: string, focus: boolean): void => {
		canvas.revealFrame(id);
		canvas.flashFrame(id);
		canvas.setStop(id);
		if (focus) {
			pinThread.stage?.focusStop(id, { reveal: false });
		}
	};

	// The chip's Show: the newest off-screen Agent frame. The Show button is gone once nothing is
	// left, so focus goes to that frame's label, never body.
	const showAgentWork = (): void => {
		const id = agentWork.show();
		if (id !== undefined) {
			showFrame(id, agentWork.chip === undefined);
		}
	};

	// Go to's frame jump, once revealFrame can centre (a committed view and a measured viewport). A
	// frame not on this page drops silently. Focus moves only while the webview has focus (as the
	// chip's $effect.pre below).
	$effect(() => {
		if (
			reveal?.pageId !== pageId ||
			canvas.committedView === undefined ||
			canvas.viewportWidth <= 0 ||
			canvas.viewportHeight <= 0
		) {
			return;
		}
		const { frameId } = reveal;
		untrack(() => {
			if (canvas.frames.some((frame) => frame.id === frameId)) {
				showFrame(frameId, document.hasFocus());
			}
			onRevealed();
		});
	});

	const dismissAgentWork = (): void => {
		agentWork.dismiss();
		pinThread.stage?.focusViewport();
	};

	// The chip can go while one of its buttons holds focus (its frame scrolled into view, an Agent
	// write): pre, so focus moves to the stage before the button leaves, never to body. Show and
	// Dismiss have already moved it. Only while the panel has focus: a blurred webview keeps a
	// stale activeElement, and focusing it then would pull focus out of the user's chat or file.
	// ponytail: a chip gone while blurred leaves focus on body when the user comes back (as an
	// Agent-driven page switch does); upgrade path: on window focus, focusViewport when body holds
	// it.
	$effect.pre(() => {
		if (
			agentWork.chip === undefined &&
			document.hasFocus() &&
			(document.activeElement?.closest('[data-cd-agent-toast]') ?? null) !== null
		) {
			pinThread.stage?.focusViewport();
		}
	});

	const dismissFrameToast = (): void => {
		frameActions.dismissToast();
		pinThread.stage?.focusViewport();
	};

	// Escape inside the Undo toast closes it (rung 1), so the escape row never also leaves the mode.
	const handleFrameToastKeydown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && !event.isComposing && frameActions.toast !== undefined) {
			event.preventDefault();
			dismissFrameToast();
		}
	};

	// 13m: the element toast's Escape closes it (rung 1); its Undo and Dismiss as the frame toast's.
	const dismissElementToast = (): void => {
		edit.dismissDeleteToast();
		pinThread.stage?.focusViewport();
	};

	const handleElementToastKeydown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && !event.isComposing && edit.deleteToast !== undefined) {
			event.preventDefault();
			dismissElementToast();
		}
	};

	// 13l-D7: an empty canvas stays up while its last frame's Undo toast shows, and until a
	// restore's snapshot lands (no first-run flash).
	const stageEmpty = $derived(
		canvas.frames.length === 0 &&
			frameActions.toast === undefined &&
			!frameActions.restoreSettling,
	);

	// A posted frame:place moves Undo to that frame: it follows the user's last change.
	const handleFrameGesture = (gesture: StageFrameGesture): boolean => {
		const placed = canvas.handleFrameGesture(gesture);
		if (placed) {
			edit.followPlacement(gesture.id);
		}
		return placed;
	};

	const handleRenderError = (id: string): void => {
		canvas.handleRenderError(id);
		keepLiveCommentState();
		edit.handleFramesChanged();
	};

	// The page starts from what staged it: the canvas first, so the list finds its frames.
	if (startCanvas !== undefined) {
		applyCanvas(startCanvas);
	}
	if (startComments !== undefined) {
		applyComments(startComments);
	}

	// The side panels fit the workspace so the stage keeps its floor (13k).
	const fit = $derived(
		widths.fitted(comments.commentsPanelOpen, picker.picking.mode === 'edit'),
	);

	// Measured at once, so the first paint is fitted before the Stage's first measure.
	const measureWorkspace = (node: HTMLElement): (() => void) => {
		widths.workspace = node.clientWidth;
		const observer = new ResizeObserver(() => {
			widths.workspace = node.clientWidth;
		});
		observer.observe(node);
		return () => observer.disconnect();
	};

	// Idempotent body styles: safe on every mount.
	canvas.installScrollSink();
</script>

<svelte:window
	onkeydowncapture={keys.handleCaptureKeydown}
	onkeydown={keys.handleKeydown}
	onpointerupcapture={picker.releaseDrop}
	onscroll={canvas.handleSinkScroll}
	onresize={canvas.recentreScrollSink}
/>

{#snippet pagesMenu()}
	<PagesMenu
		{pageId}
		pages={pages.pages}
		open={pages.open}
		renaming={pages.renaming}
		request={pages.request}
		error={pages.error}
		now={pages.now}
		unseenIds={pages.unseenIds}
		onToggle={pages.toggle}
		onClose={pages.close}
		onOpenPage={pages.openPage}
		onCreatePage={pages.createPage}
		onStartRename={pages.startRename}
		onEditRename={pages.editRename}
		onSubmitRename={pages.submitRename}
		onCancelRename={pages.cancelRename}
		onDeletePage={pages.deletePage}
	/>
{/snippet}

<Toolbar
	{pagesMenu}
	artboardId={canvas.artboardId}
	artboardLabel={frameLabel(canvas.frames, canvas.artboardId)}
	generation={canvas.generation}
	{handoffStale}
	zoom={canvas.committedView?.zoom ?? 1}
	disabled={canvas.frames.length === 0}
	mode={picker.picking.mode}
	pick={picker.picking.pick}
	commentsPanelOpen={comments.commentsPanelOpen}
	unresolvedCount={comments.summary.open + comments.summary.sent}
	onPreset={canvas.handlePreset}
	onFit={canvas.handleFit}
	onChooseMode={picker.handleChooseMode}
	onToggleCommentsPanel={comments.handleToggleCommentsPanel}
	{platform}
/>
<Banners
	errorMessage={canvas.errorMessage}
	commentsError={comments.commentsError}
	{mcpUnavailable}
/>
<!-- The inspector (Edit mode only) and the panel come first (Tab order inspector → panel → stage);
     CSS order draws them on the right, the inspector at the edge. -->
<div class="workspace" {@attach measureWorkspace}>
	{#if picker.picking.mode === 'edit'}
		{const pick = $derived(picker.picking.pick)}
		<Inspector
			{pick}
			frameLabel={pick === undefined ? '' : frameLabel(canvas.frames, pick.frameId)}
			drafts={edit.drafts}
			drafted={edit.drafted}
			recentColors={edit.recentColors}
			requestError={edit.requestError}
			fieldError={edit.fieldError}
			onParent={() => picker.stepPick('cd:pick-parent')}
			onChild={() => picker.stepPick('cd:pick-child')}
			onFieldFocus={edit.handleFieldFocus}
			onFieldInput={edit.handleFieldInput}
			onFieldCommit={edit.handleFieldCommit}
			onFieldRevert={edit.revertField}
			onStyleChanges={edit.handleStyleChanges}
			history={edit.history}
			announcement={edit.announcement}
			onUndo={() => edit.handleHistoryStep('undo')}
			onRedo={() => edit.handleHistoryStep('redo')}
			onDelete={() => {
				if (pick !== undefined) {
					edit.handleDelete(pick.frameId);
				}
			}}
			onEditText={edit.handleEditText}
			onMove={(direction) => {
				if (pick !== undefined) {
					edit.handleMove(pick.frameId, direction);
				}
			}}
			{platform}
			resize={widths.handle('inspector', fit)}
			onClose={() => picker.handleChooseMode('interact')}
		/>
	{/if}
	<CommentsPanel
		open={comments.commentsPanelOpen}
		items={pinThread.commentItems}
		error={comments.commentsError}
		now={comments.now}
		actions={comments.actions}
		onJump={pinThread.handleJump}
		onReplyOpen={comments.handleReplyOpen}
		onReplyInput={comments.handleReplyInput}
		onReplyCancel={comments.handleReplyCancel}
		onReplySubmit={comments.handleReplySubmit}
		onToggleStatus={comments.handleToggleStatus}
		copyBlocked={comments.copyBlocked}
		copied={comments.copyFeedback}
		copyOpen={comments.copyOpen}
		summary={comments.summary}
		onCopy={comments.handleCopy}
		onCopyOpen={comments.handleCopyOpen}
		resize={widths.handle('comments', fit)}
		{platform}
		onClose={keys.toggleCommentsPanel}
	/>
	<Stage
		bind:this={pinThread.stage}
		frames={canvas.displayFrames}
		labels={canvas.labels}
		headings={canvas.layout.headings}
		activeId={canvas.artboardId}
		nonce={canvas.nonce}
		{runtimeSource}
		transform={canvas.transform}
		zoom={canvas.committedView?.zoom ?? 1}
		hidden={stageEmpty}
		{pageId}
		rename={frameActions.rename}
		renameError={frameActions.renameError}
		renamePending={frameActions.request?.kind === 'rename'}
		onRenameStart={frameActions.startRename}
		onRenameEdit={frameActions.editRename}
		onRenameSubmit={frameActions.submitRename}
		onRenameBlur={frameActions.blurRename}
		onRenameCancel={frameActions.cancelRename}
		onFrameDelete={frameActions.deleteFrame}
		onElementDelete={edit.handleDelete}
		onElementMove={edit.handleMove}
		mode={picker.picking.mode}
		stopId={canvas.stopId}
		hasPick={picker.picking.pick !== undefined}
		{platform}
		hoverOutline={picker.hoverOutline}
		pickOutline={picker.pickOutline}
		dropOutline={picker.dropOutline}
		flashOutline={pinThread.flashOutline ?? canvas.frameFlashOutline}
		agentWork={agentWork.unseen}
		onWheel={canvas.handleStageWheel}
		onDragPan={canvas.handleDragPan}
		onFramePanRelease={canvas.releaseFramePan}
		onViewportSize={canvas.handleViewportSize}
		onIframe={canvas.handleIframe}
		onRenderError={handleRenderError}
		onFrameGesture={handleFrameGesture}
		onFrameEnter={keys.enterFrame}
		onFrameActivate={canvas.activateFrame}
		onStopFocus={canvas.setStop}
	>
		<Pins
			bind:this={pinThread.pinsView}
			pins={pinThread.pins}
			inert={picker.draft !== undefined}
			openId={pinThread.openThreadId}
			onOpen={pinThread.handlePinOpen}
		/>
		{#if pinThread.openPin !== undefined && pinThread.openComment !== undefined}
			{const openPin = $derived(pinThread.openPin)}
			{const openComment = $derived(pinThread.openComment)}
			{#key pinThread.openThreadId}
				<CommentThread
					comment={openComment}
					number={openPin.number}
					frameLabel={frameLabel(canvas.frames, openComment.frameId)}
					badge={openPin.badge}
					anchor={openPin}
					viewportWidth={canvas.viewportWidth}
					viewportHeight={canvas.viewportHeight}
					now={comments.now}
					action={comments.actions.get(openComment.id)}
					onClose={pinThread.handleThreadClose}
					focusOnOpen={pinThread.threadFocusOnOpen}
					onReplyOpen={comments.handleReplyOpen}
					onReplyInput={comments.handleReplyInput}
					onReplyCancel={comments.handleReplyCancel}
					onReplySubmit={comments.handleReplySubmit}
					onToggleStatus={comments.handleToggleStatus}
					copyBlocked={comments.copyBlocked}
					copied={comments.copyFeedback}
					onCopy={comments.handleCopy}
				/>
			{/key}
		{/if}
		{#if picker.draft !== undefined && picker.draftAnchor !== undefined}
			<CommentPopover
				bind:this={picker.popover}
				draft={picker.draft}
				frame={picker.draftFrame}
				body={picker.draft.body}
				oninput={picker.handleDraftInput}
				frameLabel={frameLabel(canvas.frames, picker.draft.frameId)}
				anchor={picker.draftAnchor}
				viewportWidth={canvas.viewportWidth}
				viewportHeight={canvas.viewportHeight}
				canStep={picker.canStep}
				onAdd={picker.handleAdd}
				onCancel={picker.handleCancel}
				onParent={() => picker.stepPick('cd:pick-parent')}
				onChild={() => picker.stepPick('cd:pick-child')}
				onReload={postPanelReload}
			/>
		{/if}
		<!-- Last, so Tab goes stop, pins, then the Undo toast, then Show and Dismiss. -->
		<div class="toasts">
			<div
				role="presentation"
				data-cd-frame-toast
				onkeydown={handleFrameToastKeydown}
				onpointerenter={() => frameActions.holdToast('hover', true)}
				onpointerleave={() => frameActions.holdToast('hover', false)}
				onfocusin={() => frameActions.holdToast('focus', true)}
				onfocusout={() => frameActions.holdToast('focus', false)}
			>
				<Toast
					message={frameActions.toast?.message}
					actionLabel={frameActions.toast?.deletionId === undefined
						? undefined
						: frameActions.toast.restoring
							? 'Restoring…'
							: 'Undo'}
					actionAriaLabel={frameActions.toast?.restoring === true
						? 'Restoring…'
						: `Undo delete of ${frameActions.toast?.label ?? ''}`}
					onAction={frameActions.undoDelete}
					dismissLabel="Dismiss"
					onDismiss={dismissFrameToast}
				/>
			</div>
			<div
				role="presentation"
				data-cd-element-toast
				onkeydown={handleElementToastKeydown}
				onpointerenter={() => edit.holdDeleteToast('hover', true)}
				onpointerleave={() => edit.holdDeleteToast('hover', false)}
				onfocusin={() => edit.holdDeleteToast('focus', true)}
				onfocusout={() => edit.holdDeleteToast('focus', false)}
			>
				<Toast
					message={edit.deleteToast?.text}
					actionLabel="Undo"
					actionAriaLabel="Undo delete"
					onAction={edit.undoDeleteToast}
					dismissLabel="Dismiss"
					onDismiss={dismissElementToast}
				/>
			</div>
			<div data-cd-agent-toast>
				<Toast
					message={agentWork.chip?.text}
					actionLabel="Show"
					actionAriaLabel={agentWork.chip?.showLabel}
					onAction={showAgentWork}
					dismissLabel="Dismiss"
					onDismiss={dismissAgentWork}
				/>
			</div>
		</div>
	</Stage>
	<!-- In the stage's place, centred in the space the panel leaves. -->
	<FirstRun {agentStatus} hidden={!stageEmpty} onAction={postStartAction} />
</div>
<span class="visually-hidden" aria-live="polite">{liveRegionText(comments.announcement)}</span>
{#if keys.sheetOpen}
	<ShortcutSheet {platform} onClose={keys.closeSheet} />
{/if}

<style>
	/* The stage tint also sits behind the empty state while the stage is hidden. */
	.workspace {
		display: flex;
		flex: 1 1 auto;
		min-height: 0;
		/* 13k-D3: too narrow for the panels' mins, the rightmost panel clips; the page never scrolls. */
		overflow: hidden;
		background: var(--cd-bg-stage);
	}
	.toasts {
		position: absolute;
		bottom: var(--cd-space-16);
		left: 50%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--cd-space-8);
		width: max-content;
		max-width: calc(100% - 2 * var(--cd-space-16));
		transform: translateX(-50%);
	}
</style>
