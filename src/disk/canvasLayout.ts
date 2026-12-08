import * as z from 'zod/mini';

import { CorruptCanvasError, UnsupportedCanvasVersionError } from './errors';
import {
	CANVAS_SCHEMA_VERSION,
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	MAX_FRAME_WIDTH,
	MIN_FRAME_WIDTH,
	ROW_GAP,
	UNMEASURED_FRAME_HEIGHT,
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

// Stage px. Height is not in canvas.json: the panel's measured hint is frame-heights.json. z.number() already rejects ±Infinity.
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

/** The one default-label rule: the title, else the id. */
export const defaultLabel = (title: string, id: string): string => (title === '' ? id : title);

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
			label: defaultLabel(title, artboardId),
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

// set_artboard's target (13f1): after a frame (end of its row), the end of an existing group's
// row, or a new row below every frame. height is the candidate's own box height.
export type PlacementTarget =
	| {
			kind: 'after';
			anchor: CanvasFrame;
			height: number;
			width?: number | undefined;
			group?: string | undefined;
	  }
	| { kind: 'group'; group: string; height: number; width?: number | undefined }
	| { kind: 'newRow'; height: number; width?: number | undefined; group?: string | undefined };

type FrameBox = { x: number; y: number; width: number; height: number };

type ComputedPlacement = { x: number; y: number; width: number; group?: string };

// A frame's box: its stored geometry and its measured height hint, else UNMEASURED_FRAME_HEIGHT.
export const frameBoxHeight = (frame: CanvasFrame, heights: ReadonlyMap<string, number>): number =>
	heights.get(frame.id) ?? UNMEASURED_FRAME_HEIGHT;

const boxOf = (frame: CanvasFrame, heights: ReadonlyMap<string, number>): FrameBox => ({
	x: frame.x,
	y: frame.y,
	width: frame.width,
	height: frameBoxHeight(frame, heights),
});

// Open intervals: boxes that only touch do not overlap.
const boxesOverlap = (left: FrameBox, right: FrameBox): boolean =>
	left.x < right.x + right.width &&
	right.x < left.x + left.width &&
	left.y < right.y + right.height &&
	right.y < left.y + left.height;

const rightEdge = (frame: CanvasFrame): number => frame.x + frame.width;

const startOf = ({
	frames,
	heights,
	target,
}: {
	frames: readonly CanvasFrame[];
	heights: ReadonlyMap<string, number>;
	target: PlacementTarget;
}): { x: number; y: number; width: number; group: string | undefined } => {
	if (target.kind === 'after') {
		const { anchor } = target;
		// ponytail: an ungrouped row is the frames at exactly the anchor's y, so a row dragged to a
		// fractional y falls back to the anchor alone (push-right still avoids overlap). Upgrade
		// path: match rows by vertical overlap.
		const row = frames.filter((frame) =>
			anchor.group === undefined ? frame.y === anchor.y : frame.group === anchor.group,
		);
		return {
			x: Math.max(rightEdge(anchor), ...row.map(rightEdge)) + FRAME_GAP,
			y: anchor.y,
			width: target.width ?? anchor.width,
			group: target.group ?? anchor.group,
		};
	}
	if (target.kind === 'group') {
		let last: CanvasFrame | undefined;
		for (const frame of frames) {
			// Strict greater-than: the first frame keeps a tied right edge.
			if (
				frame.group === target.group &&
				(last === undefined || rightEdge(frame) > rightEdge(last))
			) {
				last = frame;
			}
		}
		return {
			x: last === undefined ? 0 : rightEdge(last) + FRAME_GAP,
			y: last?.y ?? 0,
			width: target.width ?? DEFAULT_FRAME_WIDTH,
			group: target.group,
		};
	}
	return {
		x: 0,
		y:
			frames.length === 0
				? 0
				: Math.max(...frames.map((frame) => frame.y + frameBoxHeight(frame, heights))) + ROW_GAP,
		width: target.width ?? DEFAULT_FRAME_WIDTH,
		group: target.group,
	};
};

// Where a new frame goes: the target's start, then pushed right past every frame it would
// overlap. Pure; frames never includes the frame being placed.
export const computePlacement = ({
	frames,
	heights,
	target,
}: {
	frames: readonly CanvasFrame[];
	heights: ReadonlyMap<string, number>;
	target: PlacementTarget;
}): ComputedPlacement => {
	const start = startOf({ frames, heights, target });
	const candidate: FrameBox = {
		x: start.x,
		y: start.y,
		width: clampFrameWidth(start.width),
		height: target.height,
	};
	const boxes = frames.map((frame) => boxOf(frame, heights));
	// x only grows past finite right edges of the frames it overlaps, so this ends.
	for (;;) {
		const overlapped = boxes.filter((box) => boxesOverlap(candidate, box));
		if (overlapped.length === 0) {
			break;
		}
		candidate.x = Math.max(...overlapped.map((box) => box.x + box.width)) + FRAME_GAP;
	}
	const placed: ComputedPlacement = { x: candidate.x, y: candidate.y, width: candidate.width };
	if (start.group !== undefined && start.group.length > 0) {
		placed.group = start.group;
	}
	return placed;
};

// place_frame's overlaps: ids whose boxes intersect the frame's box, in list order, itself excluded.
export const overlapsOf = ({
	frames,
	heights,
	frame,
}: {
	frames: readonly CanvasFrame[];
	heights: ReadonlyMap<string, number>;
	frame: CanvasFrame;
}): string[] => {
	const box = boxOf(frame, heights);
	return frames
		.filter((other) => other.id !== frame.id && boxesOverlap(box, boxOf(other, heights)))
		.map(({ id }) => id);
};
