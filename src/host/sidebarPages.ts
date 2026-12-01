import { pageRequestErrorMessage } from './panelRequestCopy';
import { NoWorkspaceError } from '../disk/errors';
import { VIBEBOARD_DIR } from '../disk/layout';
import { assertDirOwned, readProjectFile } from '../disk/layoutFs';
import { openPage, requirePageId } from '../disk/pageOps';
import type { PanelPorts } from '../panel/openArtboardPanel';

export const SIDEBAR_HOME_VIEW_ID = 'vibeboard.home';

export const SIDEBAR_PAGES_VIEW_ID = 'vibeboard.pages';

// A string, not a boolean: unset (before activate reports) shows no connection line at all.
export const MCP_STATUS_CONTEXT_KEY = 'vibeboard.mcpStatus';

const PAGES_READ_ERROR_MESSAGE = 'Could not read the pages. Check the Output panel: Vibeboard.';

type SidebarPorts = Pick<PanelPorts, 'isTrusted' | 'workspaceRoot' | 'log'>;

export type SidebarPageRow =
	| { kind: 'page'; pageId: string; title: string; open: boolean }
	| { kind: 'error'; message: string };

export const mcpStatusValue = (mcpAvailable: boolean): 'registered' | 'unavailable' =>
	mcpAvailable ? 'registered' : 'unavailable';

// Reads project.json only: never resolves, so no lock, write, migration or index rebuild.
// ponytail: while project.json stays corrupt, every watcher settle with the sidebar visible logs
// again (next to the panel's own log). Upgrade path: log only when the error message changes.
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
		const project = await readProjectFile(workspaceRoot);
		return (project?.pages ?? []).map(({ id, title }) => ({
			kind: 'page',
			pageId: id,
			title,
			open: id === project?.openPageId,
		}));
	} catch (error: unknown) {
		ports.log('sidebar.pages', error);
		return [{ kind: 'error', message: PAGES_READ_ERROR_MESSAGE }];
	}
};

// The sidebar's page switch: the Pages menu's disk op and copy, not its request protocol. Never
// rejects.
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
}): Promise<void> => {
	try {
		const pageId = requirePageId(rawPageId);
		const workspaceRoot = ports.workspaceRoot();
		if (!ports.isTrusted() || workspaceRoot === undefined) {
			ports.log(
				'sidebar.openPage',
				new NoWorkspaceError({ message: 'Open Page needs a trusted workspace folder.' }),
			);
			return;
		}
		try {
			await openPage({ workspaceRoot, pageId });
		} catch (error: unknown) {
			ports.log('sidebar.openPage', error);
			showError(pageRequestErrorMessage({ type: 'page:open', error }));
			return;
		}
		await openPanel();
	} catch (error: unknown) {
		ports.log('sidebar.openPage', error);
	}
};
