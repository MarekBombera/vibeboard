<script lang="ts">
	import { flushSync } from 'svelte';

	import { keptCommentDraft } from './commentPopover';
	import DesignPage from './DesignPage.svelte';
	import { connectHostBridge, readSavedCommentUi, saveCommentUi } from './hostBridge.svelte';
	import type {
		CanvasUpdatedMessage,
		CommentsUpdatedMessage,
		HostMessage,
		PanelAgentStatus,
		RevealFrameMessage,
	} from './hostMessages';
	import { PagesMenuState } from './pagesMenuState.svelte';
	import { PanelWidthsState } from './panelWidths.svelte';
	import { isPageChange, nextPageStart, type PageStart } from './pageStart';
	import { installScreenRatio } from './screenRatio.svelte';

	$effect(installScreenRatio);

	// The state that spans pages. Everything bound to one page lives in DesignPage.

	// Saved before this webview reloaded (a tab switch), read once. The draft slot carries its page;
	// the thread and reply drafts go to the first page with a real id.
	const savedCommentUi = readSavedCommentUi();
	let draftSlot = savedCommentUi.commentDraft;
	let realPageMounted = false;
	let mcpUnavailable = $state(false);
	let handoffStale = $state(false);
	let agentStatus: PanelAgentStatus = $state.raw(null);
	// ponytail: only the latest list is held, relying on the host's readGeneration (only the last
	// read started posts). Two refreshes whose canvas posts overtake each other can leave a page with
	// no comments until the next refresh. Upgrade: hold the latest list per page id.
	let latestComments: CommentsUpdatedMessage | undefined;
	// '' is "no page": the first paint's disabled toolbar and empty state, never a page to switch to.
	let stage: PageStart = $state.raw({
		pageId: '',
		mode: savedCommentUi.mode,
		replyDrafts: {},
	});
	let page: DesignPage | undefined = $state.raw();
	// 13g2: Go to's latest frame jump on the staged page, until the page applies it or another page
	// stages.
	let reveal: RevealFrameMessage | undefined = $state.raw();
	const pages = new PagesMenuState({ stagedPageId: () => stage.pageId });
	const widths = new PanelWidthsState();

	const NO_IFRAMES: ReadonlyMap<string, HTMLIFrameElement> = new Map();

	// A canvas:updated for another page: the mounted page is thrown away and the new one starts with
	// the mode, the draft slot and this message. flushSync mounts it before the next message. Focus
	// in the page button or menu (a switch the user caused) moves to the new page's button.
	// ponytail: a switch the user did not cause (the Agent, a hand edit) does not move focus; focus
	// inside the old page falls to body. Upgrade: focus the new page's matching control.
	// ponytail: a draft whose Add is in flight at the switch is not kept in the slot. Its comment
	// lands on its page if the write succeeds; a failed write loses the text (today's tab-hide
	// ceiling).
	const stagePage = (message: CanvasUpdatedMessage): void => {
		const mounted = page?.savable();
		draftSlot = keptCommentDraft({ slot: draftSlot, page: mounted });
		const focusInMenu = pages.focusInMenu();
		page?.leave();
		pages.pageChanged();
		if (reveal?.pageId !== message.pageId) {
			reveal = undefined;
		}
		stage = nextPageStart({
			canvas: message,
			comments: latestComments,
			staged: stage,
			mountedMode: mounted?.mode,
			draftSlot,
			saved: savedCommentUi,
			first: !realPageMounted,
		});
		realPageMounted = true;
		flushSync();
		if (focusInMenu) {
			pages.focusButton();
		}
		// The page has applied its start; holding it would keep every frame's first HTML alive.
		stage = { ...stage, canvas: undefined, comments: undefined };
	};

	const handleHostMessage = (message: Exclude<HostMessage, { type: 'asset:loaded' }>): void => {
		if (message.type === 'ui:status') {
			mcpUnavailable = !message.mcpAvailable;
			handoffStale = message.handoffStale;
			agentStatus = message.agentStatus;
			return;
		}
		// The list first, so a page this message stages renders it.
		if (message.type === 'canvas:updated') {
			pages.setPages(message.pages, message.pageId);
		}
		if (
			message.type === 'canvas:updated' &&
			isPageChange({ messagePageId: message.pageId, stagedPageId: stage.pageId })
		) {
			stagePage(message);
			return;
		}
		// Page answers are App's (page requests span pages): a page:saved never reaches the page, one
		// matching nothing is dropped; a ui:error goes on unless it answers the page request.
		if (message.type === 'page:saved') {
			pages.handleAnswer(message);
			return;
		}
		if (message.type === 'ui:error' && pages.handleAnswer(message)) {
			return;
		}
		// A palette command needs a page: the '' page has nothing to run it on.
		if (message.type === 'panel:command' && stage.pageId === '') {
			return;
		}
		// The outbox sends a reveal's page view first: one for another page is stale.
		if (message.type === 'panel:reveal-frame') {
			reveal = message.pageId === stage.pageId ? message : undefined;
			return;
		}
		if (message.type === 'comments:updated') {
			latestComments = message;
		}
		page?.handleHostMessage(message);
	};

	// No debounce: setState is cheap, and a debounce would race the tab hide. Nothing is written
	// with no page or the '' page, so the saved UI survives reloads with no canvas in between.
	// ponytail: add or reply text in flight when the tab hid is not restored (the host never replays
	// an answer), so a failed request loses it. Upgrade: save pending text until its answer or the
	// next comments:updated.
	$effect(() => {
		const mounted = page?.savable();
		if (mounted === undefined || mounted.pageId === '') {
			return;
		}
		draftSlot = keptCommentDraft({ slot: draftSlot, page: mounted });
		saveCommentUi({
			mode: mounted.mode,
			commentDraft: draftSlot,
			openThreadId: mounted.threadId,
			replyDrafts: mounted.replyDrafts,
		});
	});

	connectHostBridge({
		iframes: () => page?.iframes ?? NO_IFRAMES,
		onHostMessage: handleHostMessage,
		onFrameMessage: (frameId, message) => page?.handleFrameMessage(frameId, message),
	});
</script>

{#key stage.pageId}
	<DesignPage
		bind:this={page}
		start={stage}
		{mcpUnavailable}
		{handoffStale}
		{agentStatus}
		{pages}
		{widths}
		{reveal}
		onRevealed={() => {
			reveal = undefined;
		}}
	/>
{/key}
