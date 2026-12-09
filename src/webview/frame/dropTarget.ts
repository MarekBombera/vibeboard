// The element drag's decisions (13n2). DOM- and zod-free: style inputs are the computed-style
// strings as getComputedStyle returns them, boxes plain frame-local rects.

import { MAX_FRAME_COORDINATE } from '../../disk/layout';
import { clampNumber } from '../stageGeometry';
import type { FramePoint, FrameRect } from './frameMessages';

type DropAxis = 'x' | 'y';

type DropPosition = 'before' | 'after';

const isFlex = (display: string): boolean => display === 'flex' || display === 'inline-flex';

const isGrid = (display: string): boolean => display === 'grid' || display === 'inline-grid';

const shareRow = (left: FrameRect, right: FrameRect): boolean =>
	left.y < right.y + right.height && right.y < left.y + left.height;

// The axis the siblings flow along: 'x' for a row flex, or an inline element, a table cell or a grid
// with two siblings in a row.
export const dropAxis = ({
	parentDisplay,
	flexDirection,
	elementDisplay,
	boxes,
}: {
	parentDisplay: string;
	flexDirection: string;
	elementDisplay: string;
	boxes: readonly FrameRect[];
}): DropAxis => {
	if (isFlex(parentDisplay) && flexDirection === 'row') {
		return 'x';
	}
	// An inline element, a table cell (F-490) or a grid flows on x only when two siblings share a
	// row: an inline-block button on its own line between blocks still stacks on y.
	if (
		elementDisplay.startsWith('inline') ||
		elementDisplay === 'table-cell' ||
		isGrid(parentDisplay)
	) {
		const twoInARow = boxes.some((box, index) =>
			boxes.slice(index + 1).some((other) => shareRow(box, other)),
		);
		return twoInARow ? 'x' : 'y';
	}
	return 'y';
};

type SiblingStyles = {
	order: string;
	position: string;
	float: string;
	gridRowStart: string;
	gridRowEnd: string;
	gridColumnStart: string;
	gridColumnEnd: string;
};

const SPAN_ONLY = /^span \d+$/;

const isExplicitPlacement = (value: string): boolean => value !== 'auto' && !SPAN_ONLY.test(value);

// True when CSS can make the siblings' visual order differ from their source order.
// ponytail: a right-to-left row is refused rather than mirrored; transforms,
// `writing-mode: vertical-*`, `display: contents` children and multi-column flow are not checked
// (the line may then sit off the element's visual place). Upgrade path: mirror on `rtl`; measure
// boxes instead of reading styles.
export const orderDecoupled = ({
	parent,
	siblings,
	axis,
}: {
	parent: {
		display: string;
		flexDirection: string;
		flexWrap: string;
		gridAutoFlow: string;
		direction: string;
	};
	siblings: readonly SiblingStyles[];
	axis: DropAxis;
}): boolean => {
	if (
		isFlex(parent.display) &&
		(parent.flexDirection.endsWith('-reverse') || parent.flexWrap === 'wrap-reverse')
	) {
		return true;
	}
	const grid = isGrid(parent.display);
	if (grid && /\b(?:dense|column)\b/.test(parent.gridAutoFlow)) {
		return true;
	}
	if (axis === 'x' && parent.direction === 'rtl') {
		return true;
	}
	// F-495: `order` moves only flex and grid items; `float` never applies to them. A `contents`
	// parent's children belong to an unknown grandparent's layout, so both count (F-496).
	const flexOrGrid = grid || isFlex(parent.display);
	const contents = parent.display === 'contents';
	return siblings.some(
		(sibling) =>
			((flexOrGrid || contents) && sibling.order !== '0') ||
			(!flexOrGrid && sibling.float !== 'none') ||
			sibling.position === 'absolute' ||
			sibling.position === 'fixed' ||
			(grid &&
				[
					sibling.gridRowStart,
					sibling.gridRowEnd,
					sibling.gridColumnStart,
					sibling.gridColumnEnd,
				].some(isExplicitPlacement)),
	);
};

const distanceToRect = (point: FramePoint, box: FrameRect): number =>
	Math.hypot(
		Math.max(box.x - point.x, 0, point.x - (box.x + box.width)),
		Math.max(box.y - point.y, 0, point.y - (box.y + box.height)),
	);

const isInside = (point: FramePoint, zone: FrameRect): boolean =>
	point.x >= zone.x &&
	point.x <= zone.x + zone.width &&
	point.y >= zone.y &&
	point.y <= zone.y + zone.height;

const clamp = (value: number): number =>
	clampNumber({ value, min: -MAX_FRAME_COORDINATE, max: MAX_FRAME_COORDINATE });

// Where a drop at `point` lands: the nearest candidate, before or after it, and its indicator line.
export const dropSlot = ({
	candidates,
	draggedIndex,
	axis,
	point,
	zone,
}: {
	candidates: readonly { box: FrameRect; visible: FrameRect | null }[];
	draggedIndex: number;
	axis: DropAxis;
	point: FramePoint;
	zone: FrameRect;
}): { targetIndex: number; position: DropPosition; line: FrameRect | null } | undefined => {
	if (!isInside(point, zone)) {
		return undefined;
	}
	let targetIndex = -1;
	let nearest = Number.POSITIVE_INFINITY;
	for (const [index, candidate] of candidates.entries()) {
		const distance = distanceToRect(point, candidate.box);
		if (distance < nearest) {
			nearest = distance;
			targetIndex = index;
		}
	}
	const target = candidates[targetIndex];
	if (target === undefined || targetIndex === draggedIndex) {
		return undefined;
	}
	const { box, visible } = target;
	const start = axis === 'x' ? box.x : box.y;
	const size = axis === 'x' ? box.width : box.height;
	const position: DropPosition =
		(axis === 'x' ? point.x : point.y) < start + size / 2 ? 'before' : 'after';
	const unchanged =
		position === 'before' ? targetIndex === draggedIndex + 1 : targetIndex === draggedIndex - 1;
	if (unchanged) {
		return undefined;
	}
	const edge = clamp(position === 'before' ? start : start + size);
	const line =
		visible === null
			? null
			: axis === 'x'
				? { x: edge, y: clamp(visible.y), width: 0, height: clamp(visible.height) }
				: { x: clamp(visible.x), y: edge, width: clamp(visible.width), height: 0 };
	return { targetIndex, position, line };
};
