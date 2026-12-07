// The side panels' widths (13k): limits, the one fit rule that keeps the stage at least
// STAGE_FLOOR wide, and the key and drag steps. DOM- and Svelte-free.

export type PanelId = 'comments' | 'inspector';

// What a panel spreads on its ui/ResizeHandle (which adds the label); declared here because
// the type-aware lint cannot read a .svelte file's props from a .ts module.
export type HandleProps = {
	value: number;
	min: number;
	max: number;
	onkeydown: (event: KeyboardEvent) => void;
	onDragStart: (x: number) => void;
	onDragMove: (x: number) => void;
	onDragEnd: () => void;
	onDragCancel: () => void;
	ondblclick: () => void;
};

type Limits = { min: number; default: number; max: number };

export const PANEL_LIMITS: Readonly<Record<PanelId, Limits>> = {
	comments: { min: 280, default: 320, max: 640 },
	inspector: { min: 240, default: 296, max: 480 },
};

const STAGE_FLOOR = 320;
const WIDTH_STEP = 8;
const WIDTH_STEP_LARGE = 64;

// Integer CSS px.
export type PanelWidths = { comments: number; inspector: number };

export type PanelFit = PanelWidths & { commentsMax: number; inspectorMax: number };

export const fitMax = (fit: PanelFit, panel: PanelId): number =>
	panel === 'comments' ? fit.commentsMax : fit.inspectorMax;

const clamp = (value: number, min: number, max: number): number =>
	Math.min(Math.max(value, min), max);

// The comments panel yields first, then the inspector; neither goes below its min, so the stage
// drops below the floor only when `workspace < STAGE_FLOOR + the open mins` (13k-D3). A closed
// panel is 0 wide, its max still computed. `workspace` 0 (not measured yet): only the limits apply.
export const fitPanels = ({
	workspace,
	widths,
	commentsOpen,
	inspectorOpen,
}: {
	workspace: number;
	widths: PanelWidths;
	commentsOpen: boolean;
	inspectorOpen: boolean;
}): PanelFit => {
	const cLimits = PANEL_LIMITS.comments;
	const iLimits = PANEL_LIMITS.inspector;
	if (workspace === 0) {
		return {
			comments: commentsOpen ? clamp(widths.comments, cLimits.min, cLimits.max) : 0,
			inspector: inspectorOpen ? clamp(widths.inspector, iLimits.min, iLimits.max) : 0,
			commentsMax: cLimits.max,
			inspectorMax: iLimits.max,
		};
	}
	const room = workspace - STAGE_FLOOR;
	const inspectorMax = Math.min(
		iLimits.max,
		Math.max(iLimits.min, room - (commentsOpen ? cLimits.min : 0)),
	);
	const inspector = inspectorOpen ? clamp(widths.inspector, iLimits.min, inspectorMax) : 0;
	const commentsMax = Math.min(cLimits.max, Math.max(cLimits.min, room - inspector));
	const comments = commentsOpen ? clamp(widths.comments, cLimits.min, commentsMax) : 0;
	return { comments, inspector, commentsMax, inspectorMax };
};

export type WidthStep = 'grow' | 'shrink' | 'grow-large' | 'shrink-large' | 'min' | 'max';

const STEP_DELTA: Record<WidthStep, number> = {
	grow: WIDTH_STEP,
	shrink: -WIDTH_STEP,
	'grow-large': WIDTH_STEP_LARGE,
	'shrink-large': -WIDTH_STEP_LARGE,
	min: -Infinity,
	max: Infinity,
};

// A key step from the displayed width; `max` is the effective max from fitPanels.
export const stepWidth = ({
	width,
	max,
	panel,
	step,
}: {
	width: number;
	max: number;
	panel: PanelId;
	step: WidthStep;
}): number => clamp(width + STEP_DELTA[step], PANEL_LIMITS[panel].min, max);

// The handle sits on the panel's left edge, so moving left grows it.
export const dragWidth = ({
	startWidth,
	startX,
	x,
	max,
	panel,
}: {
	startWidth: number;
	startX: number;
	x: number;
	max: number;
	panel: PanelId;
}): number => clamp(Math.round(startWidth + startX - x), PANEL_LIMITS[panel].min, max);
