// 13n1 element-move rules (pure): what the chrome refuses before sending a move and the live-region
// line after it. EditState does the I/O.

// The host's not-movable copy (EDIT_REFUSED_MESSAGES), pinned equal by the test.
const NOT_MOVABLE_COPY = 'This element cannot be moved here. Ask the Agent to move it.';

const PAGE_PICK_COPY = 'The whole frame cannot be moved here. Drag its title to move it.';

export type MoveDirection = 'earlier' | 'later';

// undefined: the pick can be sent as a move.
export const moveRefusal = (pick: {
	isPage: boolean;
	edit?: { sourceNumber: number | null; sharedNumber: boolean } | undefined;
}): string | undefined => {
	if (pick.isPage) {
		return PAGE_PICK_COPY;
	}
	return pick.edit === undefined || pick.edit.sourceNumber === null || pick.edit.sharedNumber
		? NOT_MOVABLE_COPY
		: undefined;
};

// 13n2: a drag refused because CSS decouples the visual order from the source order.
export const DRAG_REFUSED_COPY =
	"This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later.";

// `label` from elementLabel: "Moved section.hero earlier."; a drop has no direction: "Moved p#intro."
export const moveAnnouncement = ({
	label,
	direction,
}: {
	label: string;
	direction?: MoveDirection | undefined;
}): string => (direction === undefined ? `Moved ${label}.` : `Moved ${label} ${direction}.`);
