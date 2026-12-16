import type * as z from 'zod/mini';

import type { HISTORY_STEPS } from '../disk/layout';
import type { chromeMessageSchema } from '../host/chromeMessageSchema';
import type { hostMessageSchema } from './hostMessageGuard';

// Every message type is inferred from its parse schema; field docs live on the schemas.

// Host → chrome: inferred from the chrome's guard.
export type HostMessage = z.output<typeof hostMessageSchema>;

type HostMessageOf<Type extends HostMessage['type']> = Extract<HostMessage, { type: Type }>;

export type CanvasUpdatedMessage = HostMessageOf<'canvas:updated'>;

export type PostedCanvasFrame = CanvasUpdatedMessage['frames'][number];

export type PostedPage = CanvasUpdatedMessage['pages'][number];

export type UiStatusMessage = HostMessageOf<'ui:status'>;

// 13p: who can reach Vibeboard, for the panel's empty state; `null` until the host has reported.
export type PanelAgentStatus = UiStatusMessage['agentStatus'];

export type CommentsUpdatedMessage = HostMessageOf<'comments:updated'>;

export type PostedComment = CommentsUpdatedMessage['comments'][number];

export type CommentAddedMessage = HostMessageOf<'comment:added'>;

export type CommentSavedMessage = HostMessageOf<'comment:saved'>;

export type PageSavedMessage = HostMessageOf<'page:saved'>;

export type AssetLoadedMessage = HostMessageOf<'asset:loaded'>;

export type ClipboardTextMessage = HostMessageOf<'clipboard:text'>;

export type FrameSavedMessage = HostMessageOf<'frame:saved'>;

export type FrameActionMessage = HostMessageOf<'frame:action'>;

export type RevealFrameMessage = HostMessageOf<'panel:reveal-frame'>;

export type PanelCommandMessage = HostMessageOf<'panel:command'>;

export type PanelCommand = PanelCommandMessage['command'];

export type UiErrorMessage = HostMessageOf<'ui:error'>;

export type CopiedMessage = HostMessageOf<'ui:copied'>;

export type ArtboardEditedMessage = HostMessageOf<'artboard:edited'>;

export type ArtboardPlacedMessage = HostMessageOf<'artboard:placed'>;

// Chrome → host: inferred from the host's parse schema, type-only so those schemas never reach
// chrome.js.
export type ChromeMessage = z.output<typeof chromeMessageSchema>;

type ChromeMessageOf<Type extends ChromeMessage['type']> = Extract<ChromeMessage, { type: Type }>;

// 13p: what an empty-state button asks the host to run.
export type StartAction = ChromeMessageOf<'start:action'>['action'];

export type FramePlaceMessage = ChromeMessageOf<'frame:place'>;

export type FramePlacement = FramePlaceMessage['base'];

export type FrameHeightsMessage = ChromeMessageOf<'frame:heights'>;
export type FrameActivateMessage = ChromeMessageOf<'frame:activate'>;

export type CommentCreateMessage = ChromeMessageOf<'comment:create'>;

export type CommentReplyMessage = ChromeMessageOf<'comment:reply'>;

export type CommentSetStatusMessage = ChromeMessageOf<'comment:set-status'>;

export type CommentCopyMessage = ChromeMessageOf<'comment:copy'>;

export type CommentCopyOpenMessage = ChromeMessageOf<'comment:copy-open'>;

// Every chrome → host comment write; each attempt with a valid requestId is answered once. Every
// page-bound request names its page (`pageId`); the host acts on that page, never the open one.
export type CommentRequestMessage = ChromeMessageOf<
	'comment:create' | 'comment:reply' | 'comment:set-status' | 'comment:copy' | 'comment:copy-open'
>;

export type ArtboardEditMessage = ChromeMessageOf<'artboard:edit'>;

export type HistoryStep = (typeof HISTORY_STEPS)[number];

export type ArtboardHistoryMessage = ChromeMessageOf<'artboard:history'>;

// A page-bound request as the pure rules build it; only hostBridge's pageBoundPost adds `pageId`.
// Distributive, so a union (the edit variants, the comment requests) keeps its members.
export type PageFree<Message> = Message extends unknown ? Omit<Message, 'pageId'> : never;

// One page's post port: takes a page-free request, posts it with the page's `pageId`. DesignPage
// builds one per page with hostBridge's `pageBoundPost`; each state class narrows it to the
// requests it sends.
export type PagePost<Message> = (message: PageFree<Message>) => void;

// Not page-bound: `pageId` is the target page, not the staged one, so PageFree does not apply and
// hostBridge adds none. Each attempt with a valid requestId is answered once: page:saved or
// ui:error { requestId }.
export type PageRequestMessage = ChromeMessageOf<
	'page:open' | 'page:create' | 'page:rename' | 'page:delete'
>;

// 13l: page-bound frame rename / delete / restore. Each attempt with a valid requestId is answered
// once: frame:saved or ui:error { requestId }.
export type FrameRequestMessage = ChromeMessageOf<
	'frame:rename' | 'frame:delete' | 'frame:restore'
>;
