import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/mini';

import {
	createArtboard,
	placeFrame,
	readArtboard,
	setActiveArtboard,
	updateArtboard,
} from '../disk/artboardFs';
import { listArtboards } from '../disk/canvasView';
import { exportArtboard, readHandoffStatus } from '../disk/exportFs';
import { deleteArtboard } from '../disk/frameDelete';
import { patchArtboard } from '../disk/artboardEditFs';
import {
	MAX_FRAME_WIDTH,
	MAX_PATCH_EDITS,
	MAX_READ_UNITS,
	MIN_FRAME_WIDTH,
	isArtboardHash,
} from '../disk/layout';
import { parseArtboardId } from '../disk/parse';
import { MAX_READ_TEXT, pageArtboardRead } from '../disk/readSlice';
import {
	READ_ONLY_ANNOTATIONS,
	pageIdArg,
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

const setArtboardInputSchema = z.strictObject({
	artboardId: stringArg(
		'artboardId',
		'Required string. New artboard id (letters, digits, dot, underscore, hyphen).',
	),
	html: stringArg(
		'html',
		`Required string. Full standalone HTML document. Empty string allowed. ${ARTBOARD_HTML_RULES}`,
	),
	title: z.optional(stringArg('title', 'Optional string title.')),
	viewport: viewportArg('Optional string viewport label, e.g. 1280x800.'),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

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

const editArtboardInputSchema = z.strictObject({
	artboardId: stringArg('artboardId', 'Required string. Existing artboard id.'),
	baseHash: z
		.string({ error: 'baseHash must be sha256: plus 64 hex characters. Fix args and retry.' })
		.check(
			z.refine(isArtboardHash, {
				error: 'baseHash must be sha256: plus 64 hex characters. Fix args and retry.',
			}),
			z.describe(
				'Required string. The hash from read_artboard, list_artboards, set_artboard, update_artboard or a previous edit_artboard.',
			),
		),
	edits: z
		.array(findReplaceEditSchema, { error: editsError })
		.check(
			z.minLength(1, { error: editsError }),
			z.maxLength(MAX_PATCH_EDITS, { error: editsError }),
			z.describe(
				`Required array of 1 to ${MAX_PATCH_EDITS} { find, replace } objects, applied in order; all or nothing.`,
			),
		),
	pageId: pageIdArg,
	rootPath: rootPathArg,
});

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
			description:
				'Vibeboard design canvas: create a new design frame the user sees live in the Vibeboard panel. Create a new artboard HTML id on disk. html is required (empty string allowed). Does not overwrite an existing id. Pass rootPath when more than one folder is open.',
			inputSchema: zodToolInput(setArtboardInputSchema),
			annotations: { destructiveHint: false, openWorldHint: false },
		},
		async (args) =>
			runOnPage({
				server,
				tool: SET_ARTBOARD_TOOL,
				schema: setArtboardInputSchema,
				args,
				createIfFresh: true,
				// A bad-character id refuses before the resolver, so it never creates a fresh project.
				beforeResolve: ({ artboardId }) => {
					parseArtboardId(artboardId);
				},
				operation: ({ artboardId, html, title, viewport }, page, ensurePanel) =>
					createArtboard({
						page,
						artboardId,
						html,
						title,
						viewport,
						writeEnsurePanelMarker: ensurePanel,
					}),
			}),
	);

	server.registerTool(
		UPDATE_ARTBOARD_TOOL,
		{
			title: 'Update artboard',
			description:
				"Vibeboard design canvas: replace a design frame's HTML; the user sees the change live. Replace HTML for an existing artboard. Requires baseGeneration and/or baseHash from read_artboard. Mismatch returns conflict without clobbering HTML. WORKSPACE_BUSY when another Vibeboard write holds the lock: retry; after a crashed write it can last up to 30 s.",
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
				operation: ({ artboardId, html, baseGeneration, baseHash, title, viewport }, page) =>
					updateArtboard({ page, artboardId, html, baseGeneration, baseHash, title, viewport }),
			}),
	);

	server.registerTool(
		EDIT_ARTBOARD_TOOL,
		{
			title: 'Edit artboard',
			description: `Vibeboard design canvas: change part of a design frame's HTML without sending the whole document; the user sees the change live. edits: 1 to ${MAX_PATCH_EDITS} { find, replace }, applied in order; each find is exact text (whitespace and line endings count) that must occur exactly once in the document as it stands after the edits before it (overlaps count). Any miss (FIND_NOT_FOUND) or repeat (FIND_AMBIGUOUS) writes nothing. replace is literal ($ has no meaning). Requires baseHash; a mismatch returns conflict without writing. Returns generation and hash, never the HTML. Read exact text first with read_artboard (slices for a big frame). WORKSPACE_BUSY: retry.`,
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
				operation: ({ artboardId, baseHash, edits }, page) =>
					patchArtboard({ page, artboardId, baseHash, edits }),
			}),
	);

	server.registerTool(
		READ_ARTBOARD_TOOL,
		{
			title: 'Read artboard',
			description: `Vibeboard design canvas: read a design frame's HTML and meta. artboardId optional (defaults to active). size is the HTML length in UTF-16 units. With limit (at most ${MAX_READ_TEXT}), returns the slice from offset (default 0) and nextOffset (null at the end); a slice never splits a surrogate pair. offset needs limit. Without limit, a frame over ${MAX_READ_TEXT} units returns no html, only tooLarge, size, generation, hash and the next step. Pass the same artboardId and pageId on every slice and compare hash between slices to catch a change. Does not bump generation. May first settle the design folder (move an older one into pages once, or restore a missing project.json, artboards file or README.md); otherwise does not write.`,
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
				operation: async ({ artboardId, offset, limit }, page) =>
					pageArtboardRead({ read: await readArtboard({ page, artboardId }), offset, limit }),
			}),
	);

	server.registerTool(
		LIST_ARTBOARDS_TOOL,
		{
			title: 'List artboards',
			description:
				"Vibeboard design canvas: list the design frames on the open page of the user's Vibeboard panel, or the page pageId names. List artboards/*.html ids on that page. Generation matches read_artboard when stored meta is usable. Omits generation when meta is unreadable or id-mismatched. Also returns frames: the stage layout from that page (.vibeboard/pages/<pageId>/canvas.json), with artboards missing from it auto-placed to the right. Each artboard carries size (UTF-16 units) and hash, as read_artboard returns them. May first settle the design folder (move an older one into pages once, or restore a missing project.json, artboards file or README.md); otherwise does not write.",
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
				operation: (_parsed, page) => listArtboards({ page }),
			}),
	);

	server.registerTool(
		PLACE_FRAME_TOOL,
		{
			title: 'Place frame',
			description:
				'Place one frame (x, y, width, label, group) in the open page, or the page pageId names (.vibeboard/pages/<pageId>/canvas.json), and return every frame. It never moves another frame: frames never placed are pinned where they stand. Omitted fields keep their current value; place_frame({ id }) pins an auto-placed frame. Call list_artboards first and avoid overlapping frames. Height is never stored. Pass rootPath when more than one folder is open.',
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
				operation: ({ id, x, y, width, label, group }, page) =>
					placeFrame({ page, id, x, y, width, label, group }),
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
				'Set manifest activeArtboardId to an id whose HTML exists. Does not open the panel. Host watcher reloads if the panel is already open on the first folder.',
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
				operation: ({ artboardId }, page) => setActiveArtboard({ page, artboardId }),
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
