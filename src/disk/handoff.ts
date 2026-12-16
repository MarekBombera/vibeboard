import { normalizeHash } from './hash';
import {
	ASSETS_DIR,
	CANVAS_PREVIEW_FILE,
	VIBEBOARD_DIR,
	HANDOFF_INDEX_FILE,
	TOKENS_FILE,
	UNGROUPED_FOLDER,
	artboardsDirSegments,
} from './layout';
import { type LastExport } from './parse';

const collapseMarkdownHeaderValue = (value: string): string => value.replaceAll(/[\r\n]+/g, ' ');

export const compactIsoTime = (now: Date): string => now.toISOString().replaceAll(/[-:.]/g, '');

export const makeCanvasExportId = ({ now }: { now: Date }): string =>
	`canvas-${compactIsoTime(now)}`;

// What makeCanvasExportId makes: no separator, `.` or `..` can reach a path.
export const CANVAS_EXPORT_ID_PATTERN = /^canvas-\d{8}T\d{9}Z$/;

const MAX_GROUP_FOLDER_LENGTH = 64;

const EMPTY_SLUG_FOLDER = 'group';

const groupFolderSlug = (group: string): string => {
	const slug = group
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-+|-+$/g, '')
		.slice(0, MAX_GROUP_FOLDER_LENGTH)
		.replace(/-+$/, '');
	return slug.length > 0 ? slug : EMPTY_SLUG_FOLDER;
};

// Group names never become paths verbatim: they are slugged, and `ungrouped` is reserved first
// when any frame has no group.
export const assignGroupFolders = (
	frames: readonly { id: string; group?: string }[],
): Map<string, string> => {
	const taken = new Set<string>();
	if (frames.some(({ group }) => group === undefined)) {
		taken.add(UNGROUPED_FOLDER);
	}
	const folderByGroup = new Map<string, string>();
	for (const { group } of frames) {
		if (group === undefined || folderByGroup.has(group)) {
			continue;
		}
		const base = groupFolderSlug(group);
		let folder = base;
		for (let suffix = 2; taken.has(folder); suffix += 1) {
			folder = `${base}-${suffix}`;
		}
		taken.add(folder);
		folderByGroup.set(group, folder);
	}
	return new Map(
		frames.map(({ id, group }) => [
			id,
			group === undefined ? UNGROUPED_FOLDER : (folderByGroup.get(group) ?? UNGROUPED_FOLDER),
		]),
	);
};

export const STUB_TOKENS_JSON = `${JSON.stringify({ version: 1, tokens: {} }, null, 2)}\n`;

export type CanvasImplementFrame = {
	id: string;
	label: string;
	width: number;
	group?: string;
	folder: string;
	artboardHash: string;
};

const NO_GROUP_HEADING = '(no group)';

export const buildCanvasImplementMarkdown = ({
	exportId,
	exportedAt,
	pageId,
	pageTitle,
	frames,
}: {
	exportId: string;
	exportedAt: string;
	pageId: string;
	pageTitle: string;
	frames: readonly CanvasImplementFrame[];
}): string => {
	const artboardsDir = artboardsDirSegments(pageId).join('/');
	// Sections keep first-appearance order; the no-group section counts like any group.
	const sections = new Map<string | undefined, CanvasImplementFrame[]>();
	for (const frame of frames) {
		const section = sections.get(frame.group);
		if (section === undefined) {
			sections.set(frame.group, [frame]);
		} else {
			section.push(frame);
		}
	}
	const frameFile = ({ folder, id }: CanvasImplementFrame): string =>
		`${folder}/${id}/${HANDOFF_INDEX_FILE}`;
	const sectionBlocks = [...sections.entries()].map(([group, sectionFrames]) => {
		const heading = group === undefined ? NO_GROUP_HEADING : collapseMarkdownHeaderValue(group);
		const lines = sectionFrames.map(
			(frame) =>
				`- ${collapseMarkdownHeaderValue(frame.label)} - id \`${frame.id}\`, width ${frame.width}, hash \`${frame.artboardHash}\`, file \`${frameFile(frame)}\``,
		);
		return `### ${heading} (\`${sectionFrames[0]?.folder ?? UNGROUPED_FOLDER}/\`)\n\n${lines.join('\n')}`;
	});
	return `# Implement this canvas

exportId: ${exportId}
exportedAt: ${exportedAt}
page: ${pageId}
pageTitle: ${collapseMarkdownHeaderValue(pageTitle)}
frames: ${frames.length}

## Frames

${sectionBlocks.join('\n\n')}

## Files

- ${CANVAS_PREVIEW_FILE} - view-only preview of the canvas layout; open it in a browser. It embeds preview copies with a measuring script; never implement from it
- ${TOKENS_FILE}
- \`<folder>/<id>/${HANDOFF_INDEX_FILE}\` - one complete document per frame (each frame's \`file\` above)
- \`<folder>/<id>/${ASSETS_DIR}/\` - copies of the files that frame references as \`${ASSETS_DIR}/...\`

## Instructions

1. Call \`export_artboard({ pageId: "${pageId}" })\` before implementing: it returns this export when nothing changed and writes a new one when the design changed.
2. If MCP is unavailable, compare each frame's \`hash\` above with \`${artboardsDir}/<id>.meta.json\` \`hash\`, and the frame list with \`${artboardsDir}/*.html\`. On any difference, re-export, or ask the user to run **Export Handoff**.
3. Implement each frame from its own \`${HANDOFF_INDEX_FILE}\` (HTML+CSS+JS inline), not from screenshots or \`${CANVAS_PREVIEW_FILE}\`.
4. Each frame is a complete design at its \`width\`. Frames that show one page at different widths (usually one \`group\`) are variants: build one responsive page matching each at its width, combining their styles with media queries, not pasting each frame's CSS and JS side by side; keep their classes and JS behavior. Unsure which frames are variants: ask the user. A frame with no narrow variant should still adapt to small screens in the app. Never hard-code a frame's width on \`body\`.
5. Target the user's app entry files. Never copy \`${VIBEBOARD_DIR}/\` into the app.
6. Keep semantic structure, classes, and behavior.
7. Each frame's \`${ASSETS_DIR}/...\` files are copied into \`<folder>/<id>/${ASSETS_DIR}/\` next to its \`${HANDOFF_INDEX_FILE}\`. Copy those files (not the \`${VIBEBOARD_DIR}/\` folder) into the app's own assets. A reference with no file there was missing or refused in \`${VIBEBOARD_DIR}/${ASSETS_DIR}/\`.
8. System fonts, inline icons and placeholder boxes are there only because of the design sandbox: use the project's real fonts, images and icons.
`;
};

export type HandoffCompare = { exported: boolean; stale: boolean };

// Pairs current frames with the recorded export by id (order ignored). Layout never counts:
// stale only when the id set differs, a frame is unreadable, or an HTML hash changed.
export const compareCanvasHandoff = ({
	lastExport,
	frames,
}: {
	lastExport: LastExport | undefined;
	frames: readonly { artboardId: string; hash: string | undefined }[];
}): HandoffCompare => {
	if (lastExport === undefined) {
		return { exported: false, stale: false };
	}
	const recorded = lastExport.frames ?? [
		{ artboardId: lastExport.artboardId, artboardHash: lastExport.artboardHash },
	];
	const recordedHashById = new Map(
		recorded.map(({ artboardId, artboardHash }) => [artboardId, normalizeHash(artboardHash)]),
	);
	const stale =
		frames.length !== recordedHashById.size ||
		frames.some(({ artboardId, hash }) => {
			const recordedHash = recordedHashById.get(artboardId);
			return (
				recordedHash === undefined || hash === undefined || normalizeHash(hash) !== recordedHash
			);
		});
	return { exported: true, stale };
};
