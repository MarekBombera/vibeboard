import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/mini';

import {
	checkAfterArg,
	createArtboard,
	placeFrame,
	placeNewFrame,
	readArtboard,
	requireAfterListed,
	setActiveArtboard,
	updateArtboard,
} from '../disk/artboardFs';
import { defaultLabel } from '../disk/canvasLayout';
import { listArtboards, scanArtboardTitles } from '../disk/canvasView';
import { exportArtboard, readHandoffStatus } from '../disk/exportFs';
import { deleteArtboard } from '../disk/frameDelete';
import { patchArtboard, readCopySource } from '../disk/artboardEditFs';
import { NOTE_MESSAGE, checkResolvable, findCommentPage, resolveComment } from '../disk/comments';
import { CommentNotFoundError, InvalidArgsError, InvalidArtboardIdError } from '../disk/errors';
import { resolveRequestedPage } from '../disk/openPage';
import {
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	MAX_FRAME_WIDTH,
	MAX_PATCH_EDITS,
	MAX_READ_UNITS,
	MIN_FRAME_WIDTH,
	ROW_GAP,
	UNMEASURED_FRAME_HEIGHT,
	isArtboardHash,
} from '../disk/layout';
import { type PageLocation, artboardFilePath, artboardsDirPath } from '../disk/layoutFs';
import { parseArtboardId } from '../disk/parse';
import { MAX_READ_TEXT, pageArtboardRead } from '../disk/readSlice';
import {
	READ_ONLY_ANNOTATIONS,
	mcpErrorBody,
	pageIdArg,
	pageIdArgWith,
	rootPathArg,
	runOnPage,
	zodToolInput,
} from './mcpToolResult';
import {
	EDIT_ARTBOARD_TOOL,
	EXPORT_ARTBOARD_TOOL,
	HANDOFF_STATUS_TOOL,
	LIST_ARTBOARDS_TOOL,
	PLACE_FRAME_TOOL,
	DELETE_ARTBOARD_TOOL,
	READ_ARTBOARD_TOOL,
	SET_ACTIVE_ARTBOARD_TOOL,
	SET_ARTBOARD_TOOL,
	UPDATE_ARTBOARD_TOOL,
} from './toolNames';

// Mirrors skills/vibeboard/SKILL.md § Layout (13f1); no client cuts tool descriptions.
const LAYOUT_RULES = `It places the frame itself and never moves another: never send x / y. after (an artboard id on this page): the frame goes at the end of that frame's row, with its width and group unless given. group alone: the end of that group's row, or a new row. Neither: a new row ${ROW_GAP} px below every frame. Frames sit ${FRAME_GAP} px apart; unmeasured frames count as ${UNMEASURED_FRAME_HEIGHT} px tall. A page is one topic; a group is one screen or flow, one row. Versions oldest first, each after the last; breakpoints widest first, each with its width; flow steps in order; a state goes after its frame. "Start over" is a new group, an unrelated design a new page. Labels: <Screen> v<N>, plus " / <State>" for a state, unique on the page (title is the label). Returns frame { x, y, width, label, group }, or placementError { code, message } when the artboard was created but not placed. Tell the user where it went.`;

// Mirrors skills/vibeboard/SKILL.md § Writing artboard HTML; both change with the frame CSPs
// (artboardChromeHtml.ts, FRAME_CSP).
const ARTBOARD_HTML_RULES =
	'The panel renders it in a sandbox: put CSS in <style> and JS in <script> (addEventListener). style="" attributes work: keep any already in the file (the user may have set them in the panel) and prefer classes for your own CSS. Inline on* handlers and anything loaded from outside the document (images, fonts, stylesheets, CDN scripts) do not work. Avoid vh units: frame height follows the content.';

const stringArg = (field: string, description: string): z.ZodMiniString<string> =>
	z
		.string({ error: `${field} must be a string. Fix args and retry.` })
		.check(z.describe(description));

const finiteNumberArg = (field: string, description: string) =>
	z.optional(
		z
			.number({ error: `${field} must be a finite number. Fix args and retry.` })
			.check(z.describe(description)),
	);

const viewportArg = (description: string) =>
	z.optional(
		z
			.string({ error: 'viewport must be a non-empty string. Fix args and retry.' })
			.check(z.minLength(1), z.describe(description)),
	);

// A refine advertises no `pattern`, and \p{Cs} runs on every Node the stdio server may meet (unlike
// isWellFormed).
const hasNoLoneSurrogate = (value: string): boolean => !/\p{Cs}/u.test(value);

const findError = `edits[].find must be 1 to ${MAX_READ_TEXT} UTF-16 units of exact text with no lone surrogate. Fix args and retry.`;

const replaceError = `edits[].replace must be at most ${MAX_READ_TEXT} UTF-16 units with no lone surrogate. Fix args and retry.`;

const editsError = `edits must be an array of 1 to ${MAX_PATCH_EDITS} { find, replace } objects. Fix args and retry.`;

const findReplaceEditSchema = z.strictObject(
	{
		find: z
			.string({ error: findError })
			.check(
				z.minLength(1, { error: findError }),
				z.maxLength(MAX_READ_UNITS, { error: findError }),
				z.refine(hasNoLoneSurrogate, { error: findError }),
				z.describe(
					'Exact text that occurs once in the document as it stands after the edits before it.',
				),
			),
		replace: z
			.string({ error: replaceError })
			.check(
				z.maxLength(MAX_READ_UNITS, { error: replaceError }),
				z.refine(hasNoLoneSurrogate, { error: replaceError }),
				z.describe('Literal replacement text; may be empty.'),
			),
	},
	{ error: 'Each edits entry must be an object { find, replace }. Fix args and retry.' },
);

// One edits schema for edit_artboard and set_artboard's copy, so caps and copy match.
const editsArg = (description: string) =>
	z
		.array(findReplaceEditSchema, { error: editsError })
		.check(
			z.minLength(1, { error: editsError }),
			z.maxLength(MAX_PATCH_EDITS, { error: editsError }),
			z.describe(description),
		);

const setArtboardInputSchema = z.strictObject({
	artboardId: stringArg(
		'artboardId',
		'Required string. New artboard id (letters, digits, dot, underscore, hyphen).',
	),
	html: z.optional(
		stringArg(
			'html',
			`Optional string. Full standalone HTML document for a new artboard. Empty string allowed. Pass exactly one of html or from. ${ARTBOARD_HTML_RULES}`,
		),
	),
	from: z.optional(
		stringArg(
			'from',
			'Optional string. Id of an existing artboard to copy instead of posting html (on fromPageId, or this page). Only its HTML is copied.',
		),
	),
	fromPageId: pageIdArgWith(
		'fromPageId must be a page id such as page-2. Call list_pages for the page ids.',
		'Optional string. Page that holds the from artboard; default: the page the copy goes to. Only with from.',
	),
	edits: z.optional(
		editsArg(
			`Optional array. Only with from: 1 to ${MAX_PATCH_EDITS} { find, replace } edits applied to the copy, as in edit_artboard; all or nothing.`,
		),
	),
	title: z.optional(stringArg('title', 'Optional string title.')),
	viewport: viewportArg('Optional string viewport label, e.g. 1280x800.'),
	width: finiteNumberArg(
		'width',
		`Optional finite number. Frame width in px, clamped to ${MIN_FRAME_WIDTH}..${MAX_FRAME_WIDTH}. Default: the after frame's width, else ${DEFAULT_FRAME_WIDTH}.`,
	),
	group: z.optional(
		stringArg(
			'group',
			"Optional string group: one screen or flow, one row. The frame goes at the end of that group's row, or starts it as a new row. Empty string: no group. Default: the after frame's group.",
		),
	),
	after: z.optional(
		stringArg(
			'after',
			"Optional string. An artboard id on the same page: the frame goes at the end of that frame's row. For another version or a state of it.",
		),
	),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

// set_artboard's placementError: the code and message toMcpToolError would give, plus what to do
// now that the artboard exists unplaced (a retry would hit ARTBOARD_EXISTS).
// place_frame has no group-row target, so a group retry goes through after.
const placementErrorOf = ({
	error,
	after,
	group,
}: {
	error: unknown;
	after: string | undefined;
	group: string | undefined;
}): { code: string; message: string } => {
	const { code, message } = mcpErrorBody(error);
	const next =
		code === 'CORRUPT_CANVAS' || code === 'UNSUPPORTED_CANVAS_VERSION'
			? 'tell the user canvas.json needs repair.'
			: after !== undefined
				? "call place_frame with this id and the same after, plus width and group: the ones you passed, else the after frame's."
				: group !== undefined && group !== ''
					? "call place_frame with this id, the same group and width, and after: the last frame of that group's row (none yet: leave after out)."
					: 'call place_frame({ id }) to pin it where it stands now.';
	return { code, message: `${message} The artboard was created but not placed: ${next}` };
};

const updateArtboardInputSchema = z.strictObject({
	artboardId: stringArg('artboardId', 'Required string. Existing artboard id.'),
	html: stringArg(
		'html',
		`Required string. Replacement HTML document (the whole document). ${ARTBOARD_HTML_RULES}`,
	),
	baseGeneration: z.optional(
		z
			.int({ error: 'baseGeneration must be an integer >= 1. Fix args and retry.' })
			.check(
				z.gte(1),
				z.describe('Integer generation from read_artboard. Required unless baseHash is sent.'),
			),
	),
	baseHash: z.optional(
		z
			.string({ error: 'baseHash must be sha256: plus 64 hex characters. Fix args and retry.' })
			.check(
				z.refine(isArtboardHash),
				z.describe(
					'String hash from read_artboard (sha256: plus 64 hex characters). Required unless baseGeneration is sent.',
				),
			),
	),
	title: z.optional(
		stringArg('title', 'Optional string title. Keeps the stored title when omitted.'),
	),
	viewport: viewportArg('Optional string viewport label. Keeps the stored viewport when omitted.'),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

const editArtboardInputSchema = z.strictObject({
	artboardId: stringArg('artboardId', 'Required string. Existing artboard id.'),
	baseHash: z.optional(
		z
			.string({ error: 'baseHash must be sha256: plus 64 hex characters. Fix args and retry.' })
			.check(
				z.refine(isArtboardHash, {
					error: 'baseHash must be sha256: plus 64 hex characters. Fix args and retry.',
				}),
				z.describe(
					'Optional string. When sent, a mismatch returns conflict. Omit it after reading the file yourself: the edits apply to the bytes on disk now.',
				),
			),
	),
	edits: editsArg(
		`Required array of 1 to ${MAX_PATCH_EDITS} { find, replace } objects, applied in order; all or nothing.`,
	),
	resolve: z.optional(
		z
			.strictObject({
				commentId: z
					.string({
						error:
							'resolve.commentId must be a comment id string from get_comment. Fix args and retry.',
					})
					.check(
						z.describe('Required string. The id of the comment this edit fixes, from get_comment.'),
					),
				note: z
					.string({ error: NOTE_MESSAGE })
					.check(
						z.describe(
							'Required string. One line saying what you changed (stored as an agent reply).',
						),
					),
			})
			.check(
				z.describe(
					'Optional object. After this edit writes, resolves that comment of this frame, as the resolve_comment tool does.',
				),
			),
	),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

type ResolveArg = { commentId: string; note: string };
type ResolveOutcome = { resolved: true } | { resolveError: { code: string; message: string } };

// Every check resolveComment would make, before edit_artboard writes anything (D2). A comment on
// another page is named so the agent can retry there; its frameId is never echoed.
const checkEditResolve = async ({
	page,
	artboardId,
	resolve,
}: {
	page: PageLocation;
	artboardId: string;
	resolve: ResolveArg;
}): Promise<void> => {
	const frameId = parseArtboardId(artboardId);
	const comment = await checkResolvable({
		page,
		id: resolve.commentId,
		note: resolve.note,
	}).catch(async (error: unknown) => {
		if (!(error instanceof CommentNotFoundError)) {
			throw error;
		}
		const pageId = await findCommentPage({
			workspaceRoot: page.workspaceRoot,
			id: resolve.commentId,
			exceptPageId: page.pageId,
		});
		if (pageId === undefined) {
			throw error;
		}
		throw new InvalidArgsError(
			`This comment is on page "${pageId}", not the page this edit acts on. Pass pageId "${pageId}" (get_comment's page.id) and retry.`,
		);
	});
	if (comment.frameId !== frameId) {
		throw new InvalidArgsError(
			`This comment is on another frame, not "${frameId}". Edit that frame, or edit without resolve and then call resolve_comment.`,
		);
	}
};

// edit_artboard's resolveError: the code and message toMcpToolError would give, plus the next step
// now that the edit is saved (never "retry edit_artboard": its edits already landed).
/** @internal */
export const resolveErrorOf = (error: unknown): { code: string; message: string } => {
	const { code, message } = mcpErrorBody(error);
	const next =
		code === 'COMMENT_RESOLVED'
			? 'Nothing to do: it is already resolved.'
			: code === 'COMMENT_NOT_FOUND'
				? 'The edit is saved; the comment was deleted, so there is nothing to resolve.'
				: code === 'INVALID_ARGS'
					? 'The edit is saved; tell the user, who can resolve it in the panel.'
					: code === 'WORKSPACE_BUSY' || code === 'DISK_ERROR'
						? 'The edit is saved; call resolve_comment with the same commentId as id and the same note.'
						: 'The edit is saved; tell the user the comment could not be resolved.';
	return { code, message: `${message} ${next}` };
};

// After patchArtboard released its lock: resolves only when the edit wrote, and never throws.
/** @internal */
export const resolveAfterEdit = async ({
	page,
	changed,
	resolve,
}: {
	page: PageLocation;
	changed: boolean;
	resolve: ResolveArg;
}): Promise<ResolveOutcome> => {
	if (!changed) {
		return {
			resolveError: {
				code: 'NOTHING_CHANGED',
				message:
					'The edits left the frame unchanged, so the comment stays open. Check your replace text and edit again; if the change was already made, call resolve_comment.',
			},
		};
	}
	try {
		await resolveComment({ page, id: resolve.commentId, note: resolve.note });
		return { resolved: true };
	} catch (error: unknown) {
		return { resolveError: resolveErrorOf(error) };
	}
};

const readArtboardInputSchema = z.strictObject({
	artboardId: z.optional(
		stringArg(
			'artboardId',
			'Optional string artboard id. Defaults to the active artboard when omitted.',
		),
	),
	offset: z.optional(
		z
			.int({ error: 'offset must be an integer >= 0. Fix args and retry.' })
			.check(
				z.gte(0),
				z.describe(
					'Optional integer >= 0. Start of the slice in UTF-16 units (default 0). Needs limit; pass the previous nextOffset.',
				),
			),
	),
	limit: z.optional(
		z
			.int({ error: `limit must be an integer from 1 to ${MAX_READ_TEXT}. Fix args and retry.` })
			.check(
				z.gte(1),
				z.lte(MAX_READ_UNITS),
				z.describe(
					`Optional integer 1..${MAX_READ_TEXT}. Slice length in UTF-16 units; the slice may end a little earlier, at a newline or before a surrogate pair.`,
				),
			),
	),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

const pageOnlyInputSchema = z.strictObject({ pageId: pageIdArg, rootPath: rootPathArg });

const setActiveArtboardInputSchema = z.strictObject({
	artboardId: stringArg('artboardId', 'Required string. Existing artboard id to make active.'),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

const placeFrameInputSchema = z.strictObject({
	id: stringArg(
		'id',
		'Required string. Existing artboard id to place on the stage (named id here, artboardId in the other tools).',
	),
	x: finiteNumberArg(
		'x',
		'Optional finite number. Stage x in px. Keeps the current value when omitted.',
	),
	y: finiteNumberArg(
		'y',
		'Optional finite number. Stage y in px. Keeps the current value when omitted.',
	),
	width: finiteNumberArg(
		'width',
		`Optional finite number. Frame width in px, clamped to ${MIN_FRAME_WIDTH}..${MAX_FRAME_WIDTH}. Keeps the current value when omitted.`,
	),
	label: z.optional(
		stringArg('label', 'Optional string label. Keeps the current label when omitted.'),
	),
	group: z.optional(
		stringArg(
			'group',
			'Optional string group name. Empty string clears the group. Keeps the current group when omitted.',
		),
	),
	after: z.optional(
		stringArg(
			'after',
			"Optional string. Another artboard id on the same page: move this frame to the end of that frame's row. Not with x or y.",
		),
	),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

const deleteArtboardInputSchema = z.strictObject({
	artboardId: stringArg('artboardId', 'Required string. Existing artboard id to delete.'),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

// Exported for tests: agentSkill.test.ts reads the tool names (skill drift guard).
/** @internal */
export const artboardToolInputSchemas = {
	[SET_ARTBOARD_TOOL]: setArtboardInputSchema,
	[UPDATE_ARTBOARD_TOOL]: updateArtboardInputSchema,
	[EDIT_ARTBOARD_TOOL]: editArtboardInputSchema,
	[READ_ARTBOARD_TOOL]: readArtboardInputSchema,
	[LIST_ARTBOARDS_TOOL]: pageOnlyInputSchema,
	[SET_ACTIVE_ARTBOARD_TOOL]: setActiveArtboardInputSchema,
	[EXPORT_ARTBOARD_TOOL]: pageOnlyInputSchema,
	[HANDOFF_STATUS_TOOL]: pageOnlyInputSchema,
	[PLACE_FRAME_TOOL]: placeFrameInputSchema,
	[DELETE_ARTBOARD_TOOL]: deleteArtboardInputSchema,
};

export const registerArtboardTools = (server: McpServer): void => {
	server.registerTool(
		SET_ARTBOARD_TOOL,
		{
			title: 'Set artboard',
			description: `Vibeboard design canvas: create a new design frame the user sees live in the Vibeboard panel. Create a new artboard HTML id on disk: pass html (empty string allowed) or from, not both. To make a breakpoint, a version or a copy on another page, copy an existing artboard with from (and fromPageId for another page) plus optional edits instead of posting its HTML again; only the HTML is copied, so pass title, width and group as for any new frame. Does not overwrite an existing id. Returns path: the new artboard file's absolute path, for your own read and search tools. Pass rootPath when more than one folder is open. ${LAYOUT_RULES}`,
			inputSchema: zodToolInput(setArtboardInputSchema),
			annotations: { destructiveHint: false, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: SET_ARTBOARD_TOOL,
				schema: setArtboardInputSchema,
				args,
				// A copy never creates a project: in a fresh folder it fails on its source.
				createIfFresh: (parsed) => parsed.from === undefined,
				// A bad-character id or after, or a bad html / from mix, refuses before the resolver, so
				// it never creates a fresh project.
				beforeResolve: ({ artboardId, after, html, from, fromPageId, edits }) => {
					parseArtboardId(artboardId);
					checkAfterArg({ after, id: artboardId });
					if ((html === undefined) === (from === undefined)) {
						throw new InvalidArgsError(
							'set_artboard needs html or from, not both. Fix args and retry.',
						);
					}
					if (from === undefined && edits !== undefined) {
						throw new InvalidArgsError('set_artboard edits needs from. Fix args and retry.');
					}
					if (from === undefined && fromPageId !== undefined) {
						throw new InvalidArgsError('set_artboard fromPageId needs from. Fix args and retry.');
					}
					if (from !== undefined) {
						try {
							parseArtboardId(from);
						} catch (error: unknown) {
							if (error instanceof InvalidArtboardIdError) {
								throw new InvalidArgsError(
									'from must be an artboard id (letters, digits, dot, underscore, hyphen). Fix args and retry.',
									{ cause: error },
								);
							}
							throw error;
						}
					}
				},
				operation: async (
					{ artboardId, html, from, fromPageId, edits, title, viewport, width, group, after },
					page,
					ensurePanel,
				) => {
					// Nothing is written before createArtboard: the source read, its edits and the after
					// check all refuse first. The source page is a documented second resolve, outside any lock.
					const sourcePage =
						from === undefined || fromPageId === undefined || fromPageId === page.pageId
							? page
							: await resolveRequestedPage({
									workspaceRoot: page.workspaceRoot,
									pageId: fromPageId,
								});
					const documentHtml =
						html !== undefined
							? html
							: await readCopySource({ page: sourcePage, artboardId: from, edits });
					if (after !== undefined) {
						requireAfterListed({ after, listed: await scanArtboardTitles(page) });
					}
					const created = await createArtboard({
						page,
						artboardId,
						html: documentHtml,
						title,
						viewport,
						writeEnsurePanelMarker: ensurePanel,
					});
					const path = artboardFilePath(page, created.artboardId);
					try {
						const frame = await placeNewFrame({
							page,
							id: created.artboardId,
							after,
							group,
							width,
							label: defaultLabel(created.title, created.artboardId),
						});
						return { ...created, path, frame };
					} catch (error: unknown) {
						return { ...created, path, placementError: placementErrorOf({ error, after, group }) };
					}
				},
			}),
	);

	server.registerTool(
		UPDATE_ARTBOARD_TOOL,
		{
			title: 'Update artboard',
			description:
				"Vibeboard design canvas: replace a design frame's HTML; the user sees the change live. Replace HTML for an existing artboard. Requires baseGeneration and/or baseHash from read_artboard. Mismatch returns conflict without clobbering HTML. title also renames the frame's label while the label still equals the old title (an empty title means the id); the result then carries label. Returns path: the artboard file's absolute path, for your own read and search tools. WORKSPACE_BUSY when another Vibeboard write holds the lock: retry; after a crashed write it can last up to 30 s.",
			inputSchema: zodToolInput(updateArtboardInputSchema),
			annotations: { destructiveHint: true, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: UPDATE_ARTBOARD_TOOL,
				schema: updateArtboardInputSchema,
				args,
				createIfFresh: false,
				operation: async (
					{ artboardId, html, baseGeneration, baseHash, title, viewport },
					page,
				) => {
					const updated = await updateArtboard({
						page,
						artboardId,
						html,
						baseGeneration,
						baseHash,
						title,
						viewport,
					});
					return { ...updated, path: artboardFilePath(page, updated.artboardId) };
				},
			}),
	);

	server.registerTool(
		EDIT_ARTBOARD_TOOL,
		{
			title: 'Edit artboard',
			description: `Vibeboard design canvas: change part of a design frame's HTML without sending the whole document; the user sees the change live. edits: 1 to ${MAX_PATCH_EDITS} { find, replace }, applied in order; each find is exact text (whitespace and line endings count) that must occur exactly once in the document as it stands after the edits before it (overlaps count). Any miss (FIND_NOT_FOUND) or repeat (FIND_AMBIGUOUS) writes nothing. replace is literal ($ has no meaning). baseHash optional: when sent, a mismatch returns conflict without writing; when omitted, the edits apply to the bytes on disk now. Returns generation, hash and path (the artboard file's absolute path, for your own read and search tools), never the HTML. Copy exact text first from the file at path with your own tools, or read_artboard (slices for a big frame). resolve: { commentId, note } optional: after the edit writes, resolves that comment of this frame, like the resolve_comment tool; the result then has resolved: true, or resolveError { code, message } saying what to do. WORKSPACE_BUSY: retry.`,
			inputSchema: zodToolInput(editArtboardInputSchema),
			annotations: { destructiveHint: true, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: EDIT_ARTBOARD_TOOL,
				schema: editArtboardInputSchema,
				args,
				createIfFresh: false,
				operation: async ({ artboardId, baseHash, edits, resolve }, page) => {
					if (resolve !== undefined) {
						await checkEditResolve({ page, artboardId, resolve });
					}
					const edited = await patchArtboard({ page, artboardId, baseHash, edits });
					const result = { ...edited, path: artboardFilePath(page, edited.artboardId) };
					if (resolve === undefined) {
						return result;
					}
					// ponytail: two lock holds (edit, then resolve), not one atomic write; a crash between
					// them leaves the comment open. Upgrade path: one lock hold covering HTML and comments.
					return {
						...result,
						...(await resolveAfterEdit({ page, changed: edited.changed, resolve })),
					};
				},
			}),
	);

	server.registerTool(
		READ_ARTBOARD_TOOL,
		{
			title: 'Read artboard',
			description: `Vibeboard design canvas: read a design frame's HTML and meta. artboardId optional (defaults to active). size is the HTML length in UTF-16 units. With limit (at most ${MAX_READ_TEXT}), returns the slice from offset (default 0) and nextOffset (null at the end); a slice never splits a surrogate pair. offset needs limit. Without limit, a frame over ${MAX_READ_TEXT} units returns no html, only tooLarge, size, generation, hash and the next step. Pass the same artboardId and pageId on every slice and compare hash between slices to catch a change. activeSetBy is who set the active artboard last ("user": their click or pick in the panel; "agent") when this frame is the active one, else null. Returns path in every shape: the artboard file's absolute path, for your own read and search tools. Does not bump generation. May first settle the design folder (move an older one into pages once, or restore a missing project.json, artboards file or README.md); otherwise does not write.`,
			inputSchema: zodToolInput(readArtboardInputSchema),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async (args) =>
			runOnPage({
				server,
				tool: READ_ARTBOARD_TOOL,
				schema: readArtboardInputSchema,
				args,
				createIfFresh: false,
				operation: async ({ artboardId, offset, limit }, page) => {
					const read = pageArtboardRead({
						read: await readArtboard({ page, artboardId }),
						offset,
						limit,
					});
					return { ...read, path: artboardFilePath(page, read.artboardId) };
				},
			}),
	);

	server.registerTool(
		LIST_ARTBOARDS_TOOL,
		{
			title: 'List artboards',
			description:
				'Vibeboard design canvas: list the design frames on the open page of the user\'s Vibeboard panel, or the page pageId names. List artboards/*.html ids on that page. Generation matches read_artboard when stored meta is usable. Omits generation when meta is unreadable or id-mismatched. Also returns frames: the stage layout from that page (.vibeboard/pages/<pageId>/canvas.json), with artboards missing from it auto-placed to the right; a frame carries height when the panel has measured it. Each artboard carries size (UTF-16 units) and hash, as read_artboard returns them, Returns artboardsDir, the absolute folder of the artboard files: each file is <artboardsDir>/<artboardId>.html, for your own search tools. activeSetBy is who set activeArtboardId last: "user" (their click or pick in the panel), "agent", or null when none is active. May first settle the design folder (move an older one into pages once, or restore a missing project.json, artboards file or README.md); otherwise does not write.',
			inputSchema: zodToolInput(pageOnlyInputSchema),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async (args) =>
			runOnPage({
				server,
				tool: LIST_ARTBOARDS_TOOL,
				schema: pageOnlyInputSchema,
				args,
				createIfFresh: false,
				// artboardsDir in the MCP op, not canvasView.ts: the host shares that view.
				operation: async (_parsed, page) => ({
					...(await listArtboards({ page })),
					artboardsDir: artboardsDirPath(page),
				}),
			}),
	);

	server.registerTool(
		PLACE_FRAME_TOOL,
		{
			title: 'Place frame',
			description:
				"Place one frame (x, y, width, label, group) in the open page, or the page pageId names (.vibeboard/pages/<pageId>/canvas.json), and return every frame plus overlaps: the ids of frames it now overlaps. It never moves another frame: frames never placed are pinned where they stand. Omitted fields keep their current value; place_frame({ id }) pins an auto-placed frame. after (another artboard id, not with x / y) moves it to the end of that frame's row, keeping its own group. Use x / y only when the user asks for a position. Pass rootPath when more than one folder is open.",
			inputSchema: zodToolInput(placeFrameInputSchema),
			annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: PLACE_FRAME_TOOL,
				schema: placeFrameInputSchema,
				args,
				createIfFresh: false,
				operation: ({ id, x, y, width, label, group, after }, page) =>
					placeFrame({ page, id, x, y, width, label, group, after }),
			}),
	);

	server.registerTool(
		DELETE_ARTBOARD_TOOL,
		{
			title: 'Delete artboard',
			description:
				'Delete one artboard from a page: its HTML and meta move to .vibeboard/deleted/<name>/ and its frame leaves the canvas. Only when the user asks for a delete. Comments on it stay, flagged targetMissing. There is no restore tool: tell the user the folder name. Pass pageId for a page that is not open; rootPath when more than one folder is open. WORKSPACE_BUSY: retry.',
			inputSchema: zodToolInput(deleteArtboardInputSchema),
			annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: DELETE_ARTBOARD_TOOL,
				schema: deleteArtboardInputSchema,
				args,
				createIfFresh: false,
				// 13l-D6: no base hash; the bytes stay in deleted/.
				operation: async ({ artboardId }, page) => {
					const deleted = await deleteArtboard({ page, artboardId, now: new Date() });
					return {
						artboardId: deleted.artboardId,
						deletedTo: deleted.deletedTo,
						activeArtboardId: deleted.activeArtboardId,
					};
				},
			}),
	);

	server.registerTool(
		SET_ACTIVE_ARTBOARD_TOOL,
		{
			title: 'Set active artboard',
			description:
				"Set manifest activeArtboardId to an id whose HTML exists. The user's click on a frame title or pick in the panel also sets it. Does not open the panel. Host watcher reloads if the panel is already open on the first folder. WORKSPACE_BUSY: retry.",
			inputSchema: zodToolInput(setActiveArtboardInputSchema),
			annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: SET_ACTIVE_ARTBOARD_TOOL,
				schema: setActiveArtboardInputSchema,
				args,
				createIfFresh: false,
				operation: async ({ artboardId }, page) => {
					const { activeArtboardId } = await setActiveArtboard({
						page,
						artboardId,
						setBy: 'agent',
					});
					return { activeArtboardId };
				},
			}),
	);

	server.registerTool(
		EXPORT_ARTBOARD_TOOL,
		{
			title: 'Export artboard',
			description:
				'Export every frame on the canvas to .vibeboard/handoff/<exportId>/ (IMPLEMENT.md, canvas.html, tokens.json, <group>/<id>/index.html) and record lastExport. Takes no artboardId. Call this before implementing from a handoff. Does not bump generation. Pass rootPath when more than one folder is open. WORKSPACE_BUSY when another Vibeboard write holds the lock: retry; after a crashed write it can last up to 30 s. The handoff folder is still written; a retry writes a new one.',
			inputSchema: zodToolInput(pageOnlyInputSchema),
			annotations: { destructiveHint: false, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: EXPORT_ARTBOARD_TOOL,
				schema: pageOnlyInputSchema,
				args,
				createIfFresh: false,
				operation: (_parsed, page) => exportArtboard({ page }),
			}),
	);

	server.registerTool(
		HANDOFF_STATUS_TOOL,
		{
			title: 'Handoff status',
			description:
				"Read whether the recorded handoff is stale: any frame's HTML changed, or a frame was added or removed since the last export. Call this before implementing; if stale is true, call export_artboard again. May first settle the design folder (move an older one into pages once, or restore a missing project.json, artboards file or README.md); otherwise does not write. Pass rootPath when more than one folder is open.",
			inputSchema: zodToolInput(pageOnlyInputSchema),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		async (args) =>
			runOnPage({
				server,
				tool: HANDOFF_STATUS_TOOL,
				schema: pageOnlyInputSchema,
				args,
				createIfFresh: false,
				operation: (_parsed, page) => readHandoffStatus({ page }),
			}),
	);
};
