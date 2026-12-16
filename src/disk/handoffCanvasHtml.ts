import canvasRuntimeSource from '../webview/frame/runtime.ts?iife';
import stageGeometrySource from '../webview/stageGeometry.ts?iife';
import {
	CANVAS_RUNTIME_ATTRIBUTE,
	FRAME_HEIGHT_MESSAGE,
	FRAME_PAN_MESSAGE,
	FRAME_WHEEL_MESSAGE,
	type FrameRect,
	PAN_RELEASE_MESSAGE,
} from '../webview/frame/frameMessages';
import { type AssetReference, assetReferences, inlineAssetReferences } from './assetReferences';
import {
	FIT_PADDING,
	layoutCanvasChrome,
	PROVISIONAL_FRAME_HEIGHT,
} from '../webview/stageGeometry';

// Frame index.html files stay pristine; only the srcdoc copies here carry the measuring runtime.
// Their image references are inlined as data: URLs: Chromium refuses file:// images in a
// sandboxed srcdoc frame (an opaque origin), so the leaf's asset copies cannot load there. Videos
// stay references (F-583): inlining them could pass V8's longest string and fail the export.
// ponytail: the inlined images share one budget, IMAGE_BUDGET_UNITS across every frame (each
// reference counts, F-592); an image that no longer fits stays an assets/ reference and shows broken
// there (first fit: a later, smaller one can still fit). Frame
// HTML has no cap (every frame's HTML twice), a frame that never reports stays
// PROVISIONAL_FRAME_HEIGHT tall, an empty file previews empty. Upgrade path: one shared copy of
// each image (a blob the preview hands its frames) once a real handoff hits the budget.

// Half of V8's longest string (about 537 M UTF-16 units), leaving room for the HTML and markup.
const IMAGE_BUDGET_UNITS = 256 * 1024 * 1024;

export type CanvasPreviewFrame = {
	id: string;
	label: string;
	x: number;
	y: number;
	width: number;
	group?: string;
	folder: string;
	html: string;
	// The frame's assets the export read (15g1); none when absent.
	assets?: readonly { name: string; bytes: Uint8Array; mimeType: string }[];
	// The html's assetReferences the export found reading those assets; parsed here when absent.
	references?: readonly AssetReference[];
};

const escapeHtml = (value: string): string =>
	value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');

const HEAD_START_TAG = /<head(?=[\s/>])[^>]*>/i;
const HTML_START_TAG = /<html(?=[\s/>])[^>]*>/i;

const injectionIndex = (html: string): number => {
	for (const pattern of [HEAD_START_TAG, HTML_START_TAG]) {
		const match = pattern.exec(html);
		if (match !== null) {
			return match.index + match[0].length;
		}
	}
	return 0;
};

// The frame's exact HTML plus one inserted block (base + runtime). String insertion only.
const buildPreviewFrameHtml = (
	{ html: frameHtml, folder, id, assets = [], references }: CanvasPreviewFrame,
	budget: { remaining: number },
): string => {
	const images = assets.filter(({ mimeType }) => mimeType.startsWith('image/'));
	// No image to inline: no walk (F-602).
	const found = images.length === 0 ? [] : (references ?? assetReferences(frameHtml));
	const counts = new Map<string, number>();
	for (const { name } of found) {
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	const dataUrls = new Map<string, string>();
	for (const { name, bytes, mimeType } of images) {
		// The base64 length, known before encoding, so a skipped image is never encoded.
		const units =
			(`data:${mimeType};base64,`.length + Math.ceil(bytes.length / 3) * 4) *
			(counts.get(name) ?? 0);
		if (units > budget.remaining) {
			continue;
		}
		budget.remaining -= units;
		dataUrls.set(name, `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`);
	}
	const html =
		dataUrls.size === 0
			? frameHtml
			: inlineAssetReferences({ html: frameHtml, references: found, dataUrls });
	const baseHref = `${encodeURIComponent(folder)}/${encodeURIComponent(id)}/`;
	const block = `<base href="${baseHref}"><script ${CANVAS_RUNTIME_ATTRIBUTE}>${canvasRuntimeSource}</script>`;
	const index = injectionIndex(html);
	return `${html.slice(0, index)}${block}${html.slice(index)}`;
};

const boxStyle = ({ x, y, width, height }: FrameRect): string =>
	`left:${x}px;top:${y}px;width:${width}px;height:${height}px`;

// Plain JS, free of the less-than-slash sequence (the ?iife strings are escaped). Accepts only
// allowlisted messages from its own frames' windows and posts to a frame only its middle drag's
// release, when the browser delivered it here (F-430, as the chrome does for F-429): to the frame
// that last posted cd:pan, whatever is under the pointer.
const previewControllerSource = (
	entries: readonly { id: string; top: number; right: number }[],
): string => `(() => {
${stageGeometrySource}
const PAGE_PADDING = ${FIT_PADDING};
const heightType = ${JSON.stringify(FRAME_HEIGHT_MESSAGE)};
const wheelType = ${JSON.stringify(FRAME_WHEEL_MESSAGE)};
const panType = ${JSON.stringify(FRAME_PAN_MESSAGE)};
const panReleaseType = ${JSON.stringify(PAN_RELEASE_MESSAGE)};
const entries = ${JSON.stringify(entries).replaceAll('<', '\\u003c')};
const records = [];
// The frame that last posted cd:pan: a middle release delivered here goes back to it (F-430).
let panRecord;
for (const iframe of document.querySelectorAll('iframe[data-cd-frame]')) {
	const id = iframe.getAttribute('data-cd-frame');
	for (const entry of entries) {
		if (entry.id === id) {
			records.push({
				iframe: iframe,
				top: entry.top,
				right: entry.right,
				height: ${PROVISIONAL_FRAME_HEIGHT},
				guard: { lastGrowth: 0, frozen: false },
			});
		}
	}
}
const resizePage = () => {
	let bottom = 0;
	let right = 0;
	for (const record of records) {
		bottom = Math.max(bottom, record.top + record.height);
		right = Math.max(right, record.right);
	}
	document.body.style.height = bottom + PAGE_PADDING + 'px';
	document.body.style.width = right + PAGE_PADDING + 'px';
};
window.addEventListener('message', (event) => {
	let record;
	for (const candidate of records) {
		if (candidate.iframe.contentWindow === event.source) {
			record = candidate;
		}
	}
	const data = event.data;
	if (record === undefined || data === null || typeof data !== 'object' || Array.isArray(data)) {
		return;
	}
	if (data.type === heightType) {
		if (!Number.isFinite(data.height)) {
			return;
		}
		const next = stageGeometry.nextFrameHeight({ current: record.height, reported: data.height, state: record.guard });
		record.height = next.height;
		record.guard = next.state;
		record.iframe.style.height = next.height + 'px';
		resizePage();
		return;
	}
	if (data.type === wheelType) {
		if (!Number.isFinite(data.deltaX) || !Number.isFinite(data.deltaY) || data.ctrlKey !== false) {
			return;
		}
		window.scrollBy(data.deltaX, data.deltaY);
		return;
	}
	if (data.type === panType && Number.isFinite(data.deltaX) && Number.isFinite(data.deltaY)) {
		panRecord = record;
		window.scrollBy(data.deltaX, data.deltaY);
	}
});
window.addEventListener('pointerup', (event) => {
	if (!event.isTrusted || event.button !== 1 || panRecord === undefined) {
		return;
	}
	panRecord.iframe.contentWindow?.postMessage({ type: panReleaseType, screenX: event.screenX, screenY: event.screenY }, '*');
	panRecord = undefined;
});
resizePage();
})();`;

const PREVIEW_STYLE = `html { background: #f2f2f2; }
body { margin: 0; position: relative; font-family: system-ui, -apple-system, sans-serif; }
.cd-label, .cd-heading { position: absolute; box-sizing: border-box; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cd-label { font-size: 12px; line-height: 24px; color: #555; }
.cd-heading { font-size: 14px; font-weight: 600; line-height: 32px; color: #222; }
iframe { position: absolute; display: block; border: 0; background: #fff; box-shadow: 0 0 0 1px #d0d0d0; }`;

export const buildCanvasPreviewHtml = ({
	exportId,
	frames,
	imageBudgetUnits = IMAGE_BUDGET_UNITS,
}: {
	exportId: string;
	frames: readonly CanvasPreviewFrame[];
	// Tests only: a small budget.
	imageBudgetUnits?: number;
}): string => {
	const budget = { remaining: imageBudgetUnits };
	// Same label and heading boxes as the live stage. Offsets depend only on x/y/width, so they are
	// fixed at build time; heights change at runtime.
	const { labels, headings, bounds } = layoutCanvasChrome({
		frames: frames.map(({ id, x, y, width, group }) => ({
			id,
			x,
			y,
			width,
			height: PROVISIONAL_FRAME_HEIGHT,
			group,
		})),
	});
	const dx = bounds === null ? 0 : FIT_PADDING - bounds.x;
	const dy = bounds === null ? 0 : FIT_PADDING - bounds.y;

	const headingMarkup = headings.map(
		({ group, ...box }) =>
			`<div class="cd-heading" style="${boxStyle({ ...box, x: box.x + dx, y: box.y + dy })}">${escapeHtml(group)}</div>`,
	);
	const frameMarkup = frames.map((frame, index) => {
		const x = frame.x + dx;
		const y = frame.y + dy;
		const label = escapeHtml(frame.label);
		const srcdoc = escapeHtml(buildPreviewFrameHtml(frame, budget));
		// undefined is unreachable: layoutCanvasChrome returns one label per frame, in frame order.
		const labelBox = labels[index];
		const labelMarkup =
			labelBox === undefined
				? ''
				: `<div class="cd-label" style="${boxStyle({ ...labelBox, x: labelBox.x + dx, y: labelBox.y + dy })}">${label}</div>
`;
		return `${labelMarkup}<iframe data-cd-frame="${escapeHtml(frame.id)}" sandbox="allow-scripts" scrolling="no" title="${label}" style="${boxStyle({ x, y, width: frame.width, height: PROVISIONAL_FRAME_HEIGHT })}" srcdoc="${srcdoc}"></iframe>`;
	});
	const entries = frames.map((frame) => ({
		id: frame.id,
		top: frame.y + dy,
		right: frame.x + dx + frame.width,
	}));
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Canvas preview ${escapeHtml(exportId)}</title>
<style>
${PREVIEW_STYLE}
</style>
</head>
<body>
${[...headingMarkup, ...frameMarkup].join('\n')}
<script>
${previewControllerSource(entries)}
</script>
</body>
</html>
`;
};
