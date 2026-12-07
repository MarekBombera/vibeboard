import * as z from 'zod/mini';

import { CorruptCanvasError, UnsupportedCanvasVersionError } from './errors';
import {
	CANVAS_SCHEMA_VERSION,
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	MAX_FRAME_WIDTH,
	MIN_FRAME_WIDTH,
} from './layout';
import { artboardIdString, isJsonRecord } from './parse';

export type CanvasPlacement = {
	x?: number;
	y?: number;
	width?: number;
	label?: string;
	group?: string;
};

const clampFrameWidth = (width: number): number =>
	Math.min(MAX_FRAME_WIDTH, Math.max(MIN_FRAME_WIDTH, width));

// Stage px. Height is never stored; the panel measures it. z.number() already rejects ±Infinity.
const frameFieldsSchema = z.object({
	id: artboardIdString,
	label: z.string(),
	x: z.number(),
	y: z.number(),
	width: z.pipe(z.number(), z.transform(clampFrameWidth)),
	group: z.optional(z.string()),
});

export type CanvasFrame = z.output<typeof frameFieldsSchema>;

// Key order is fixed so serialized frames always read id, label, x, y, width, group.
const buildFrame = ({ id, label, x, y, width, group }: CanvasFrame): CanvasFrame => {
	const frame: CanvasFrame = { id, label, x, y, width };
	if (group !== undefined && group.length > 0) {
		frame.group = group;
	}
	return frame;
};

export const canvasFrameSchema = z.pipe(frameFieldsSchema, z.transform(buildFrame));

// The STORED layout, not the resolved list list_artboards returns.
const canvasLayoutSchema = z.object({
	version: z.literal(CANVAS_SCHEMA_VERSION),
	frames: z
		.array(canvasFrameSchema)
		.check(z.refine((frames) => new Set(frames.map(({ id }) => id)).size === frames.length)),
});

export type CanvasLayout = z.output<typeof canvasLayoutSchema>;

// Strict: a corrupt or unsupported file throws, so it is never rewritten.
export const parseCanvasLayout = (value: unknown, pageId: string): CanvasLayout => {
	// Before the schema: its z.literal would report another version as corrupt, not unsupported.
	if (!isJsonRecord(value)) {
		throw new CorruptCanvasError({ pageId });
	}
	if (typeof value.version !== 'number' || !Number.isInteger(value.version)) {
		throw new CorruptCanvasError({ pageId });
	}
	if (value.version !== CANVAS_SCHEMA_VERSION) {
		throw new UnsupportedCanvasVersionError({ pageId, version: value.version });
	}
	const parsed = canvasLayoutSchema.safeParse(value);
	if (!parsed.success) {
		throw new CorruptCanvasError({ pageId }, { cause: parsed.error });
	}
	return parsed.data;
};

export const serializeCanvasLayout = (layout: CanvasLayout): string =>
	`${JSON.stringify({ version: layout.version, frames: layout.frames.map(buildFrame) }, null, 2)}\n`;

// Stored frames whose artboard still exists, then auto-placed ones. Pure.
export const resolveCanvasFrames = ({
	stored,
	artboards,
}: {
	stored: readonly CanvasFrame[];
	artboards: readonly { artboardId: string; title: string }[];
}): CanvasFrame[] => {
	const listedIds = new Set(artboards.map(({ artboardId }) => artboardId));
	const resolved = stored.filter((frame) => listedIds.has(frame.id)).map(buildFrame);
	const storedIds = new Set(stored.map(({ id }) => id));
	for (const { artboardId, title } of artboards) {
		if (storedIds.has(artboardId)) {
			continue;
		}
		let x = 0;
		let y = 0;
		let rightEdge: number | undefined;
		for (const frame of resolved) {
			const frameRight = frame.x + frame.width;
			// Strict greater-than: the earlier frame keeps a tied right edge.
			if (rightEdge === undefined || frameRight > rightEdge) {
				rightEdge = frameRight;
				x = frameRight + FRAME_GAP;
				y = frame.y;
			}
		}
		resolved.push({
			id: artboardId,
			label: title === '' ? artboardId : title,
			x,
			y,
			width: DEFAULT_FRAME_WIDTH,
		});
	}
	return resolved;
};

// Stored entries keep their order, orphans included (a stored target is updated in its slot, so
// export order stays stable); every other frame of `resolved` with no stored entry is then pinned
// where it stands, so placing one frame never moves another. A target placed for the first time
// goes last, so it draws on top of a frame it overlaps once the panel loads the page (an open
// panel keeps first-seen order).
export const placeCanvasFrame = ({
	layout,
	resolved,
	current,
	placement,
}: {
	layout: CanvasLayout;
	resolved: readonly CanvasFrame[];
	current: CanvasFrame;
	placement: CanvasPlacement;
}): CanvasLayout => {
	const nextFrame = buildFrame({
		id: current.id,
		label: placement.label ?? current.label,
		x: placement.x ?? current.x,
		y: placement.y ?? current.y,
		width: placement.width === undefined ? current.width : clampFrameWidth(placement.width),
		group: placement.group ?? current.group,
	});
	const storedIds = new Set(layout.frames.map(({ id }) => id));
	const frames = [
		...layout.frames.map((frame) => (frame.id === current.id ? nextFrame : frame)),
		...resolved.filter(({ id }) => !storedIds.has(id) && id !== current.id).map(buildFrame),
		...(storedIds.has(current.id) ? [] : [nextFrame]),
	];
	return { version: CANVAS_SCHEMA_VERSION, frames };
};
