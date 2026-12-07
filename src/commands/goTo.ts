import { readCanvasView } from '../disk/canvasView';
import { isPageId } from '../disk/layout';
import { UNTRUSTED_WORKSPACE_MESSAGE } from '../host/canvasSnapshot';
import { NO_FOLDER_MESSAGE } from '../host/hostFs';
import { type SidebarPorts, readSidebarPages } from '../host/sidebarPages';
import { readingOrder } from '../webview/canvasFrames';

type GoToFrame = { id: string; label: string; x: number; y: number };

type GoToPage = { pageId: string; title: string; open: boolean; frames: GoToFrame[] };

export type GoToRead = { kind: 'pages'; pages: GoToPage[] } | { kind: 'error'; message: string };

type GoToTarget =
	| { kind: 'page'; pageId: string }
	| { kind: 'frame'; pageId: string; frameId: string };

type GoToItem =
	| { kind: 'separator'; label: string }
	| { kind: 'row'; label: string; description?: string; target: GoToTarget };

const NO_PAGES_MESSAGE = 'No pages yet. Run Vibeboard: Open Artboard to start one.';

// ponytail: reads every page's HTML before the QuickPick shows (a panel refresh reads one page's).
// Upgrade path: a title-only scan, or createQuickPick with `busy` while the frames load.
export const readGoToPages = async ({ ports }: { ports: SidebarPorts }): Promise<GoToRead> => {
	const rows = await readSidebarPages({ ports });
	const error = rows.find((row) => row.kind === 'error');
	if (error !== undefined) {
		return { kind: 'error', message: error.message };
	}
	// Types only: readSidebarPages lists no page without a root.
	const workspaceRoot = ports.workspaceRoot();
	if (workspaceRoot === undefined) {
		return { kind: 'pages', pages: [] };
	}
	const pages = await Promise.all(
		rows
			.filter((row) => row.kind === 'page')
			.map(async ({ pageId, title, open }): Promise<GoToPage> => {
				try {
					const view = await readCanvasView({ page: { workspaceRoot, pageId } });
					const frames = view.frames.map(({ id, label, x, y }) => ({ id, label, x, y }));
					return { pageId, title, open, frames };
				} catch (error: unknown) {
					ports.log('goTo.read', error);
					return { pageId, title, open, frames: [] };
				}
			}),
	);
	return { kind: 'pages', pages };
};

// The sidebar passes a page id; from the palette (no id) it is Go to's pages-only list.
export const openPageCommand = ({
	arg,
	openPage,
	goTo,
}: {
	arg: unknown;
	openPage: (pageId: string) => void;
	goTo: (pagesOnly: boolean) => void;
}): void => {
	if (isPageId(arg)) {
		openPage(arg);
	} else {
		goTo(true);
	}
};

// The QuickPick draws `$(name)` as an icon; disk and Agent text never should.
const literal = (text: string): string => text.replaceAll('$(', '$​(');

const goToItems = ({
	pages,
	pagesOnly,
}: {
	pages: readonly GoToPage[];
	pagesOnly: boolean;
}): GoToItem[] => {
	const items: GoToItem[] = [{ kind: 'separator', label: 'Pages' }];
	for (const { pageId, title, open } of pages) {
		items.push({
			kind: 'row',
			label: literal(title),
			...(open ? { description: 'open' } : {}),
			target: { kind: 'page', pageId },
		});
	}
	if (pagesOnly || pages.every(({ frames }) => frames.length === 0)) {
		return items;
	}
	items.push({ kind: 'separator', label: 'Frames' });
	for (const { pageId, title, frames } of pages) {
		for (const frame of readingOrder(frames)) {
			items.push({
				kind: 'row',
				label: literal(`${frame.label} · ${title}`),
				target: { kind: 'frame', pageId, frameId: frame.id },
			});
		}
	}
	return items;
};

export type GoToPorts = {
	workspaceRoot: () => string | undefined;
	isTrusted: () => boolean;
	read: () => Promise<GoToRead>;
	pick: (args: { items: GoToItem[]; placeHolder: string }) => Promise<GoToTarget | undefined>;
	// True only when the page opened and the panel open resolved.
	openPage: (pageId: string) => Promise<boolean>;
	reveal: (target: { pageId: string; frameId: string }) => void;
	showInfo: (message: string) => void;
	showError: (message: string) => void;
};

export const runGoTo = async ({
	pagesOnly,
	ports,
}: {
	pagesOnly: boolean;
	ports: GoToPorts;
}): Promise<void> => {
	if (ports.workspaceRoot() === undefined) {
		ports.showError(NO_FOLDER_MESSAGE);
		return;
	}
	if (!ports.isTrusted()) {
		ports.showError(UNTRUSTED_WORKSPACE_MESSAGE);
		return;
	}
	const read = await ports.read();
	if (read.kind === 'error') {
		ports.showError(read.message);
		return;
	}
	if (read.pages.length === 0) {
		ports.showInfo(NO_PAGES_MESSAGE);
		return;
	}
	const target = await ports.pick({
		items: goToItems({ pages: read.pages, pagesOnly }),
		placeHolder: pagesOnly ? 'Open a page' : 'Go to a page or frame',
	});
	if (target === undefined || !(await ports.openPage(target.pageId))) {
		return;
	}
	if (target.kind === 'frame') {
		ports.reveal({ pageId: target.pageId, frameId: target.frameId });
	}
};
