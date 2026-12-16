export const VIBEBOARD_DIR = '.vibeboard' as const;

export const ARTBOARDS_DIR = 'artboards' as const;

// Shared images and videos; agents and users write it, the host reads it for the frames (readAsset),
// never the webview.
export const ASSETS_DIR = 'assets' as const;

// A bigger asset does not load in a frame: each frame that uses one holds it as base64 text.
export const MAX_ASSET_MB = 64;
export const MAX_ASSET_BYTES = MAX_ASSET_MB * 1024 * 1024;

// Distinct asset files one frame loads; the rest show broken. Bounds the host reads (and their log
// lines) one hostile design can ask for per stamp. It bounds the count, not bytes: the chrome's
// memory ceiling and its upgrade path are the `ponytail:` in src/webview/assetUrls.ts.
export const MAX_FRAME_ASSETS = 256;

// An MCP write that adds a data:image over this many decoded bytes returns a warning (15g1, D9).
export const EMBEDDED_IMAGE_WARN_BYTES = 8192;

// The only asset types a frame loads, by lower-cased extension; the skill lists every key.
export const ASSET_MIME_TYPES: Readonly<Record<string, string>> = {
	png: 'image/png',
	apng: 'image/apng',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	jfif: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml',
	ico: 'image/x-icon',
	bmp: 'image/bmp',
	webm: 'video/webm',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	ogv: 'video/ogg',
};

const MANIFEST_FILE = 'manifest.json' as const;

export const SCHEMA_VERSION = 1 as const;

export const DEFAULT_ARTBOARD_ID = 'artboard' as const;

export const DEFAULT_ARTBOARD_TITLE = 'Frame' as const;

export const DEFAULT_VIEWPORT = '1280x800' as const;

const ENSURE_PANEL_FILE = '.ensure-panel' as const;

const HANDOFF_DIR = 'handoff' as const;

export const TOKENS_FILE = 'tokens.json' as const;

export const HANDOFF_INDEX_FILE = 'index.html' as const;

export const IMPLEMENT_FILE = 'IMPLEMENT.md' as const;

export const CANVAS_PREVIEW_FILE = 'canvas.html' as const;

export const UNGROUPED_FOLDER = 'ungrouped' as const;

const CANVAS_FILE = 'canvas.json' as const;

export const CANVAS_SCHEMA_VERSION = 1 as const;

export const DEFAULT_FRAME_WIDTH = 1280;

export const MIN_FRAME_WIDTH = 120;

export const MAX_FRAME_WIDTH = 3840;

// Cap on a frame's content-driven height (frame runtime report and chrome guard).
export const MAX_FRAME_HEIGHT = 20000;

export const FRAME_GAP = 24;

// Vertical gap between rows that set_artboard places (13f1).
export const ROW_GAP = 160;

// ponytail: placement counts a frame with no measured height hint as this tall, so an unmeasured
// frame taller than this can overlap the row below it. Upgrade path: measure heights in the host.
export const UNMEASURED_FRAME_HEIGHT = 1200;

// Bound on frame-local pick geometry (rect, point, box) and a chrome-sent frame:place width. Frame
// positions are not capped anywhere (MCP, canvas.json, panel drags).
export const MAX_FRAME_COORDINATE = 100_000;

// cd:pick field caps, also enforced on comments.json. Chars are UTF-16 code units.
export const MAX_SELECTOR_CHARS = 1000;

export const MAX_PICK_TEXT_CHARS = 200;

export const MAX_STYLE_VALUE_CHARS = 200;

// The inline properties an edit can change, in list order.
export const EDIT_STYLE_FIELDS = [
	'font-size',
	'color',
	'padding',
	'margin',
	'font-weight',
	'font-style',
	'text-decoration-line',
	'text-align',
	'line-height',
	'letter-spacing',
	'text-transform',
	'background-color',
	'border-radius',
	'overflow',
	'opacity',
	'gap',
	'border-width',
	'border-style',
	'border-color',
] as const;

export const HASH_PREFIX = 'sha256:' as const;

const HASH_BODY_PATTERN = /^[a-fA-F0-9]{64}$/;

// Here, not in hash.ts, so the chrome → host schema stays node-free.
export const isArtboardHash = (value: string): boolean =>
	value.startsWith(HASH_PREFIX) && HASH_BODY_PATTERN.test(value.slice(HASH_PREFIX.length));

// PICK_OUTDATED's copy: the host's refusal and the chrome's outdated comment draft.
export const PICK_OUTDATED_MESSAGE =
	'This frame was updated while you were commenting. It is current now and your text is kept: click the element again.';

// Shared by the panel's artboard:history type and the host's zod enum.
export const HISTORY_STEPS = ['undo', 'redo'] as const;

// Undo steps held per frame, shared by the host's history store and the chrome's queue cap.
export const MAX_HISTORY_STEPS = 20;

// Here, not in sourceTags.ts, so the frame runtime and the chrome never import parse5.
export const SOURCE_TAG_ATTRIBUTE = 'data-cd-src';

// Elements whose text parse5 reads as raw text: an encoded edit would show its entities. The edit
// core refuses text edits on them; the inspector shows no Text field.
export const RAW_TEXT_ELEMENTS: ReadonlySet<string> = new Set([
	'iframe',
	'noembed',
	'noframes',
	'noscript',
	'xmp',
	'plaintext',
]);

// They can never hold text, so the inspector shows no Text field.
export const VOID_ELEMENTS: ReadonlySet<string> = new Set([
	'area',
	'base',
	'br',
	'col',
	'embed',
	'hr',
	'img',
	'input',
	'link',
	'meta',
	'source',
	'track',
	'wbr',
]);

// An Edit-mode pick's style attribute as the frame reports it; a longer one is reported as null.
export const MAX_PICK_STYLE_CHARS = 5000;

// Cap on an edit's new text and its liveText.
export const MAX_EDIT_TEXT_CHARS = 5000;

// Elements text can be typed around and inside in place (HTML namespace only): a sentence holding
// only text and these is edited as a whole, the tags kept byte for byte.
export const INLINE_EDIT_TAGS: ReadonlySet<string> = new Set([
	'a',
	'abbr',
	'b',
	'br',
	'cite',
	'code',
	'em',
	'i',
	'kbd',
	'mark',
	'q',
	's',
	'small',
	'span',
	'strong',
	'sub',
	'sup',
	'time',
	'u',
	'var',
]);

// An in-place text edit's run tree: the target's own children are depth 1.
export const MAX_INLINE_DEPTH = 8;

export const MAX_INLINE_ELEMENTS = 256;

// ponytail: caps only the disk HTML per frame; source tags add about 17+ chars per element, so the
// posted copy can be about 8x larger (1.5M chars of bare `<p>` post about 12M), and nothing caps
// the total across frames. Edits that start or end over it are refused. Upgrade path: cap the
// tagged copy and the total per snapshot.
export const MAX_POSTED_ARTBOARD_HTML_CHARS = 1_500_000;

/**
 * read_artboard's slice cap in UTF-16 units (13d). floor((C - 2,048) / 2 / 1,024) * 1,024, floored
 * at 4,096, where C is the lowest Claude Code tool-result cap over the html and dense probes: 2,048
 * covers the other result fields, / 2 covers JSON.stringify escaping `"`, `\` and newlines.
 * Claude Code 2.1.337 (2026-12-07, MAX_MCP_OUTPUT_TOKENS unset, 25,000 tokens): every 200,000-unit
 * probe spilled to a file reference; a result of at most 50,000 characters always stays inline,
 * so the html probe's cap is 47,815 units and the dense probe's 49,892; C = 47,815, the lower:
 * (47,815 - 2,048) / 2 / 1,024 -> 22 * 1,024.
 */
// ponytail: (1) a C0 control character other than tab, newline or CR escapes to 6 units; upgrade
// path: cap the escaped length. (2) title has no length cap and eats into the 2,048
// margin; upgrade path: subtract the escaped length of the other fields from the effective limit.
export const MAX_READ_UNITS = 22_528;

// edit_artboard's cap on edits per call (13e).
export const MAX_PATCH_EDITS = 50;

// comments.json comment `status` and reply `author` values; the chrome's message types derive from
// them too.
export const COMMENT_STATUSES = ['open', 'sent', 'resolved'] as const;

export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export const REPLY_AUTHORS = ['user', 'agent'] as const;

export const COMMENT_STYLE_KEYS = [
	'font-family',
	'font-size',
	'font-weight',
	'line-height',
	'color',
	'background-color',
	'padding',
	'margin',
	'border-radius',
	'display',
	'width',
	'height',
	'gap',
] as const;

const COMMENTS_FILE = 'comments.json' as const;

export const COMMENTS_SCHEMA_VERSION = 1 as const;

// Body, every reply body, the resolve note (after trim).
export const MAX_COMMENT_BODY_CHARS = 2000;

export const MAX_COMMENTS = 500;

// get_comment source cap (UTF-16 units): a leaf fits; past it a file search costs the same.
export const MAX_COMMENT_SOURCE_CHARS = 2000;

// Comment and reply ids in comments.json, and the comment ids cd:anchors / cd:anchor-rects carry.
export const COMMENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// User replies stop at MAX - 1; the last slot is the resolve note's.
export const MAX_COMMENT_REPLIES = 100;

export const LOCK_FILE = '.lock' as const;

export const DEFAULT_ARTBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<title>Frame</title>
</head>
<body>
	<p>Empty frame.</p>
	<script>
		console.log('vibeboard artboard');
	</script>
</body>
</html>
`;

export const manifestPathSegments = (pageId: string): readonly [string, string, string, string] =>
	pageEntrySegments(pageId, MANIFEST_FILE);

export const canvasPathSegments = (pageId: string): readonly [string, string, string, string] =>
	pageEntrySegments(pageId, CANVAS_FILE);

export const commentsPathSegments = (pageId: string): readonly [string, string, string, string] =>
	pageEntrySegments(pageId, COMMENTS_FILE);

export const artboardsDirSegments = (pageId: string): readonly [string, string, string, string] =>
	pageEntrySegments(pageId, ARTBOARDS_DIR);

export const artboardHtmlFileName = (artboardId: string): string => `${artboardId}.html`;

export const artboardMetaFileName = (artboardId: string): string => `${artboardId}.meta.json`;

export const artboardHtmlPathSegments = (
	pageId: string,
	artboardId: string,
): readonly [string, string, string, string, string] => [
	...artboardsDirSegments(pageId),
	artboardHtmlFileName(artboardId),
];

export const artboardMetaPathSegments = (
	pageId: string,
	artboardId: string,
): readonly [string, string, string, string, string] => [
	...artboardsDirSegments(pageId),
	artboardMetaFileName(artboardId),
];

export const ensurePanelPathSegments = [VIBEBOARD_DIR, ENSURE_PANEL_FILE] as const;

export const handoffRootSegments = [VIBEBOARD_DIR, HANDOFF_DIR] as const;

export const workspaceTokensPathSegments = [VIBEBOARD_DIR, TOKENS_FILE] as const;

export const handoffDirSegments = (exportId: string): readonly [string, string, string] => [
	...handoffRootSegments,
	exportId,
];

const PROJECT_FILE = 'project.json' as const;

const PAGES_DIR = 'pages' as const;

const DELETED_DIR = 'deleted' as const;

export const PROJECT_SCHEMA_VERSION = 1 as const;

export const FIRST_PAGE_ID = 'page-1' as const;

// ponytail: the 10d menu lists every page; search is 0.5.1.
export const MAX_PAGES = 100;

export const MAX_PAGE_TITLE_CHARS = 80;

export const PAGE_ID_PATTERN = /^page-[1-9][0-9]{0,5}$/;

// The one page-id check: project.json entries, the page-folder scan, chrome messages and MCP pageId
// args (whose schema advertises PAGE_ID_PATTERN).
export const isPageId = (value: unknown): value is string =>
	typeof value === 'string' && PAGE_ID_PATTERN.test(value);

// The four per-page names, in migration order (artboards first).
export const PAGE_ENTRIES = [ARTBOARDS_DIR, MANIFEST_FILE, CANVAS_FILE, COMMENTS_FILE] as const;

export type PageEntry = (typeof PAGE_ENTRIES)[number];

export const projectPathSegments = [VIBEBOARD_DIR, PROJECT_FILE] as const;

export const pagesDirSegments = [VIBEBOARD_DIR, PAGES_DIR] as const;

// Where deletePage moves a page folder; never emptied by vibeboard.
export const deletedDirSegments = [VIBEBOARD_DIR, DELETED_DIR] as const;

export const deletedPageDirSegments = (
	pageId: string,
	stamp: string,
): readonly [string, string, string] => [...deletedDirSegments, `${pageId}-${stamp}`];

// The artboard id charset (parse.ts and the chrome message schema check it).
export const ARTBOARD_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

// 13l: a deleted frame's bundle, deleted/frame-<pageId>-<stamp>-<artboardId>/. The frame- prefix
// never matches a deleted page's page-<n>- name, so page ids are never read from it.
export const DELETED_FRAME_NAME_PATTERN =
	/^frame-(page-[1-9][0-9]{0,5})-([0-9]{8}T[0-9]{9}Z)-([A-Za-z0-9._-]{1,64})$/;

export const deletedFrameName = ({
	pageId,
	stamp,
	artboardId,
}: {
	pageId: string;
	stamp: string;
	artboardId: string;
}): string => `frame-${pageId}-${stamp}-${artboardId}`;

export const deletedFrameDirSegments = (name: string): readonly [string, string, string] => [
	...deletedDirSegments,
	name,
];

export const DELETED_FRAME_RECORD_FILE = 'frame.json' as const;

export const DELETED_FRAME_RECORD_VERSION = 1 as const;

// A regular file where 0.4 kept its artboards folder, so a stale server that still expects that folder fails
// instead of writing (cursor-design 0.4 itself uses only .cursor-design/).
export const artboardsTombstoneSegments = [VIBEBOARD_DIR, ARTBOARDS_DIR] as const;

export const vibeboardReadmeSegments = [VIBEBOARD_DIR, 'README.md'] as const;

// Where a page entry lived before pages (0.4).
export const rootEntrySegments = (name: PageEntry): readonly [string, string] => [
	VIBEBOARD_DIR,
	name,
];

export const pageDirSegments = (pageId: string): readonly [string, string, string] => [
	...pagesDirSegments,
	pageId,
];

// 13f1 (D21): the panel's measured frame heights, a placement hint. Not in PAGE_ENTRIES: openPage
// migrates those from the 0.4 root, which never had this file.
export const FRAME_HEIGHTS_FILE = 'frame-heights.json' as const;

export const frameHeightsPathSegments = (
	pageId: string,
): readonly [string, string, string, string] => [...pageDirSegments(pageId), FRAME_HEIGHTS_FILE];

// Cap on the heights one frame:heights message carries.
export const MAX_POSTED_FRAME_HEIGHTS = 500;

export const pageEntrySegments = (
	pageId: string,
	name: PageEntry,
): readonly [string, string, string, string] => [...pageDirSegments(pageId), name];

// Constants only, no builder call: a module-level call would survive tree-shaking into the frame
// runtime IIFE that imports this file.
export const ARTBOARDS_TOMBSTONE_TEXT = `vibeboard keeps artboards in ${VIBEBOARD_DIR}/${PAGES_DIR}/<page id>/${ARTBOARDS_DIR}/ now.
Do not delete or replace this file. It stops an older vibeboard MCP server from writing artboards here, where the extension no longer reads them.
If a vibeboard tool fails with "${VIBEBOARD_DIR}/${ARTBOARDS_DIR} must be a directory (symlinks rejected).", quit and reopen your editor or restart your agent.
`;

// 13a (D17): the one Vibeboard text an agent with neither the server nor the agent rule can meet,
// if it reads this folder. Never overwritten, so a later version's text reaches new folders only.
export const VIBEBOARD_README_TEXT = `# Vibeboard designs

This folder belongs to Vibeboard, the design canvas in this editor (the Vibeboard panel). It holds the designs, their layout and comments.

Agents: read and search the artboard HTML in \`pages/<page id>/artboards/\` with your own tools if you like; change designs only through the \`vibeboard\` MCP tools; start with \`list_artboards\`. Do not create, edit or delete files here by hand unless the user asks you to repair one, and never answer a design request with a scratch HTML file instead. To implement a design, follow \`handoff/<exportId>/IMPLEMENT.md\`; it works without the tools. If you were asked for a design and the \`vibeboard\` tools are not available to you, tell the user Vibeboard is not connected to this agent and stop.

People: open it with Vibeboard: Open. Vibeboard writes this file; deleting it brings it back.
`;
