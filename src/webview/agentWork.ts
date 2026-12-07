// Agent work awareness (13b): which frames and pages changed outside this panel, and what the user
// has seen. Node- and DOM-free: the chrome and, through sidebarPages.ts, the host import it.
// ponytail: every change not made from this panel counts as agent work, a hand edit of a
// .vibeboard/ file too (13b-D3); upgrade path: the host tags writes with their origin.

export type FrameWorkKind = 'added' | 'updated';
export type FrameWork = { kind: FrameWorkKind; sequence: number };
export type PageWork = {
	// Frame id → the disk hash last taken in (never '').
	known: ReadonlyMap<string, string>;
	unseen: ReadonlyMap<string, FrameWork>;
	// The last sequence handed out.
	sequence: number;
	// The chip ignores unseen sequences up to this one.
	dismissed: number;
};

// Page id → the `updatedAt` last seen.
export type SeenPages = ReadonlyMap<string, string>;

type ListedPageTime = { id: string; updatedAt: string | null };

// ponytail: at most this many entries per saved map (a page with more frames flags its excess as
// `added` on its next mount); upgrade path: a cap from the canvas limits.
export const MAX_SAVED_AGENT_ENTRIES = 1000;

type FrameHash = { id: string; hash: string };

// `frames` are the merged records (after mergeCanvasFrames), so a stale pre-write post never
// counts; `adopted` are the records before this post, whose hashes (the user's own adopted saves
// among them) are taken in first, so an echo of the user's own save never counts either. `work`
// undefined is a baseline: nothing is flagged.
export const frameChanges = ({
	work: saved,
	frames,
	adopted = [],
}: {
	work: PageWork | undefined;
	frames: readonly FrameHash[];
	adopted?: readonly FrameHash[];
}): PageWork => {
	const work =
		saved === undefined
			? undefined
			: {
					...saved,
					known: new Map([
						...saved.known,
						...adopted.flatMap(({ id, hash }): [string, string][] =>
							hash === '' ? [] : [[id, hash]],
						),
					]),
				};
	if (work === undefined) {
		return {
			known: new Map(frames.filter(({ hash }) => hash !== '').map(({ id, hash }) => [id, hash])),
			unseen: new Map(),
			sequence: 0,
			dismissed: 0,
		};
	}
	let { sequence } = work;
	const known = new Map<string, string>();
	const unseen = new Map<string, FrameWork>();
	for (const { id, hash } of frames) {
		const before = work.known.get(id);
		const previous = work.unseen.get(id);
		// An unreadable frame ('') changes nothing and keeps what was known.
		if (hash === '') {
			if (before !== undefined) {
				known.set(id, before);
			}
			if (previous !== undefined) {
				unseen.set(id, previous);
			}
			continue;
		}
		known.set(id, hash);
		if (before === undefined) {
			sequence += 1;
			unseen.set(id, { kind: 'added', sequence });
		} else if (before !== hash) {
			sequence += 1;
			unseen.set(id, { kind: previous?.kind === 'added' ? 'added' : 'updated', sequence });
		} else if (previous !== undefined) {
			unseen.set(id, previous);
		}
	}
	return { known, unseen, sequence, dismissed: work.dismissed };
};

// The same object when none of `ids` was unseen, so a caller's effect never feeds itself.
export const markFramesSeen = ({
	work,
	ids,
}: {
	work: PageWork;
	ids: Iterable<string>;
}): PageWork => {
	const unseen = new Map(work.unseen);
	let removed = false;
	for (const id of ids) {
		removed = unseen.delete(id) || removed;
	}
	return removed ? { ...work, unseen } : work;
};

export type AgentChip = { text: string; showLabel: string; targetId: string };

// Unseen frames off screen and not dismissed; the target is the newest. Labels are user or Agent
// data: the caller renders them as text only.
export const agentChip = ({
	work,
	onScreenIds,
	labelOf,
}: {
	work: PageWork | undefined;
	onScreenIds: ReadonlySet<string>;
	labelOf: (id: string) => string;
}): AgentChip | undefined => {
	if (work === undefined) {
		return undefined;
	}
	const candidates = [...work.unseen].filter(
		([id, { sequence }]) => !onScreenIds.has(id) && sequence > work.dismissed,
	);
	const newest = candidates.reduce<(typeof candidates)[number] | undefined>(
		(best, entry) => (best === undefined || entry[1].sequence > best[1].sequence ? entry : best),
		undefined,
	);
	if (newest === undefined) {
		return undefined;
	}
	const [targetId, { kind }] = newest;
	const label = labelOf(targetId);
	const kinds = new Set(candidates.map(([, entry]) => entry.kind));
	const verb = kinds.size > 1 ? 'changed' : kind;
	return {
		text:
			candidates.length === 1
				? `Agent ${verb} ${label}`
				: `Agent ${verb} ${candidates.length} frames`,
		showLabel: `Show ${label}`,
		targetId,
	};
};

// Appended to a frame label's accessible name.
export const agentWorkSuffix = ({ kind }: { kind: FrameWorkKind }): string =>
	kind === 'added' ? ', added by agent' : ', updated by agent';

// An empty list (a failed or untrusted read) never wipes `seen` or sets a baseline.
export const notePages = ({
	seen,
	pages,
	stagedPageId,
}: {
	seen: SeenPages | undefined;
	pages: readonly ListedPageTime[];
	stagedPageId: string | undefined;
}): SeenPages | undefined => {
	if (pages.length === 0) {
		return seen;
	}
	if (seen === undefined) {
		return new Map(
			pages.flatMap((page) => (page.updatedAt === null ? [] : [[page.id, page.updatedAt]])),
		);
	}
	const next = new Map<string, string>();
	for (const { id, updatedAt } of pages) {
		const entry = id === stagedPageId && updatedAt !== null ? updatedAt : seen.get(id);
		if (entry !== undefined) {
			next.set(id, entry);
		}
	}
	return next;
};

// Pages other than the staged one changed since last seen, or never seen.
export const unseenPageIds = ({
	seen,
	pages,
	stagedPageId,
}: {
	seen: SeenPages | undefined;
	pages: readonly ListedPageTime[];
	stagedPageId: string | undefined;
}): ReadonlySet<string> => {
	if (seen === undefined) {
		return new Set();
	}
	return new Set(
		pages
			.filter(({ id, updatedAt }) => {
				if (id === stagedPageId || updatedAt === null) {
					return false;
				}
				const entry = seen.get(id);
				return entry === undefined || Date.parse(updatedAt) > Date.parse(entry);
			})
			.map(({ id }) => id),
	);
};
