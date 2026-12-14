// The mounted delayed tooltips (15a), so the page's one key dispatcher can dismiss them all.
const dismissers = new Set<() => void>();

/** Adds a tooltip's dismiss; returns the remover. */
export const registerTooltip = (dismiss: () => void): (() => void) => {
	dismissers.add(dismiss);
	return () => {
		dismissers.delete(dismiss);
	};
};

export const dismissTooltips = (): void => {
	for (const dismiss of dismissers) {
		dismiss();
	}
};
