import { pageRequestErrorMessage } from './panelRequestCopy';
import { NoWorkspaceError } from '../disk/errors';
import { VIBEBOARD_DIR } from '../disk/layout';
import { assertDirOwned } from '../disk/layoutFs';
import { listPages, openPage, requirePageId } from '../disk/pageOps';
import type { PanelPorts } from '../panel/openArtboardPanel';
import { notePages, type SeenPages, unseenPageIds } from '../webview/agentWork';

export const SIDEBAR_HOME_VIEW_ID = 'vibeboard.home';

export const SIDEBAR_PAGES_VIEW_ID = 'vibeboard.pages';

const PAGES_READ_ERROR_MESSAGE = 'Could not read the pages. Check the Output panel: Vibeboard.';

export type SidebarPorts = Pick<PanelPorts, 'isTrusted' | 'workspaceRoot' | 'log'>;

export type SidebarPageRow =
	| { kind: 'page'; pageId: string; title: string; open: boolean; updatedAt: string | null }
	| { kind: 'error'; message: string };

export const mcpStatusValue = (mcpAvailable: boolean): 'registered' | 'unavailable' =>
	mcpAvailable ? 'registered' : 'unavailable';

// Reads project.json and lstats each page's files (listPages, for updatedAt): never resolves, so no
// lock, write, migration or index rebuild.
// ponytail: while project.json stays corrupt, every watcher settle and every panel view-state change
// logs again (refreshSidebarPages runs on both, sidebar visible or not, next to the panel's own
// log). Upgrade path: log only when the error message changes.
export const readSidebarPages = async ({
	ports,
}: {
	ports: SidebarPorts;
}): Promise<SidebarPageRow[]> => {
	const workspaceRoot = ports.workspaceRoot();
	if (!ports.isTrusted() || workspaceRoot === undefined) {
		return [];
	}
	try {
		// A symlinked .vibeboard throws, so the sidebar never lists a project.json the panel refuses.
		await assertDirOwned(workspaceRoot, [VIBEBOARD_DIR]);
		const { openPageId, pages } = await listPages({ workspaceRoot });
		return pages.map(({ id, title, updatedAt }) => ({
			kind: 'page',
			pageId: id,
			title,
			open: id === openPageId,
			updatedAt,
		}));
	} catch (error: unknown) {
		ports.log('sidebar.pages', error);
		return [{ kind: 'error', message: PAGES_READ_ERROR_MESSAGE }];
	}
};

type BadgeArgs = {
	seen: SeenPages | undefined;
	rows: readonly SidebarPageRow[];
	panelVisible: boolean;
};

type PageRow = Extract<SidebarPageRow, { kind: 'page' }>;

// Empty or failed reads list no page rows.
const pageRowsOf = (rows: readonly SidebarPageRow[]): PageRow[] =>
	rows.some((row) => row.kind === 'error')
		? []
		: rows.filter((row): row is PageRow => row.kind === 'page');

const pageTimes = (rows: readonly PageRow[]) =>
	rows.map(({ pageId, updatedAt }) => ({ id: pageId, updatedAt }));

// The page the panel shows: the open page, while the panel is visible.
const shownPageId = ({ rows, panelVisible }: Omit<BadgeArgs, 'seen'>): string | undefined =>
	panelVisible ? pageRowsOf(rows).find((row) => row.open)?.pageId : undefined;

// What the panel has shown (13b-D2): a visible panel takes in the open page; a hidden or closed one
// freezes `seen` after the first baseline. An empty or failed read never changes it.
export const nextPagesSeen = ({ seen, rows, panelVisible }: BadgeArgs): SeenPages | undefined => {
	const pages = pageRowsOf(rows);
	if (pages.length === 0 || (!panelVisible && seen !== undefined)) {
		return seen;
	}
	return notePages({
		seen,
		pages: pageTimes(pages),
		stagedPageId: shownPageId({ rows, panelVisible }),
	});
};

// Pages with changes the panel has not shown; a row stays `updated` until the panel shows it.
export const unseenSidebarPages = ({ seen, rows, panelVisible }: BadgeArgs): ReadonlySet<string> =>
	unseenPageIds({
		seen,
		pages: pageTimes(pageRowsOf(rows)),
		stagedPageId: shownPageId({ rows, panelVisible }),
	});

// The Pages view badge, only while the panel is not visible.
export const pagesBadge = (args: BadgeArgs): { value: number; tooltip: string } | undefined => {
	if (args.panelVisible) {
		return undefined;
	}
	const unseenIds = unseenSidebarPages(args);
	const unseen = pageRowsOf(args.rows).filter((row) => unseenIds.has(row.pageId));
	const [only] = unseen;
	if (only === undefined) {
		return undefined;
	}
	return {
		value: unseen.length,
		tooltip:
			unseen.length === 1
				? `New changes on ${only.title}`
				: `New changes on ${unseen.length} pages`,
	};
};

// The sidebar's page switch: the Pages menu's disk op and copy, not its request protocol. Never
// rejects; true only when the page opened and openPanel resolved (Go to reveals a frame after it).
export const openPageFromSidebar = async ({
	pageId: rawPageId,
	ports,
	openPanel,
	showError,
}: {
	pageId: unknown;
	ports: SidebarPorts;
	openPanel: () => Promise<void>;
	showError: (message: string) => void;
}): Promise<boolean> => {
	try {
		const pageId = requirePageId(rawPageId);
		const workspaceRoot = ports.workspaceRoot();
		if (!ports.isTrusted() || workspaceRoot === undefined) {
			ports.log(
				'sidebar.openPage',
				new NoWorkspaceError({ message: 'Open Page needs a trusted workspace folder.' }),
			);
			return false;
		}
		try {
			await openPage({ workspaceRoot, pageId });
		} catch (error: unknown) {
			ports.log('sidebar.openPage', error);
			showError(pageRequestErrorMessage({ type: 'page:open', error }));
			return false;
		}
		await openPanel();
		return true;
	} catch (error: unknown) {
		ports.log('sidebar.openPage', error);
		return false;
	}
};
