// A pick path: index 0 is the clicked element, the last entry the current pick. Generic and
// DOM-free.

type StepToParentArgs<T> = {
	path: readonly T[];
	// null for a node that left the document.
	parentOf: (element: T) => T | null;
	// html or body: stepping stops there.
	isRoot: (element: T) => boolean;
};

export const stepToParent = <T>({ path, parentOf, isRoot }: StepToParentArgs<T>): readonly T[] => {
	const current = path.at(-1);
	if (current === undefined || isRoot(current)) {
		return path;
	}
	const parent = parentOf(current);
	return parent === null ? path : [...path, parent];
};

// ↓: back down the trail ↑ left; without a trail, the first rendered child (keyboard-only
// selection descends). `firstChildOf` is null for a leaf.
export const stepToChild = <T>({
	path,
	firstChildOf,
}: {
	path: readonly T[];
	firstChildOf: (element: T) => T | null;
}): readonly T[] => {
	if (path.length > 1) {
		return path.slice(0, -1);
	}
	const [current] = path;
	const child = current === undefined ? null : firstChildOf(current);
	return child === null ? path : [child];
};

// ← / → in Edit: the previous or next rendered sibling, a new one-element path (no trail). No
// wrap: at either end, or at the root, the path is unchanged.
export const stepToSibling = <T>({
	path,
	siblingOf,
	forward,
}: {
	path: readonly T[];
	siblingOf: (element: T, forward: boolean) => T | null;
	forward: boolean;
}): readonly T[] => {
	const current = path.at(-1);
	const sibling = current === undefined ? null : siblingOf(current, forward);
	return sibling === null ? path : [sibling];
};
