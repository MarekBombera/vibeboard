import { listArtboards, readCanvasView } from '../disk/canvasView';
import {
	ArtboardNotFoundError,
	InvalidArgsError,
	NoWorkspaceError,
	PageNotFoundError,
} from '../disk/errors';
import { isPageId } from '../disk/layout';
import { resolveRequestedPage } from '../disk/openPage';
import { listPages } from '../disk/pageOps';
import { artboardIdString } from '../disk/parse';
import type { PanelPorts } from '../panel/openArtboardPanel';
import { isRecord } from '../webview/frame/frameMessages';
import type { FrameActionMessage } from '../webview/hostMessages';

// The frame title's webview context menu. VS Code passes the label's data-vscode-context merged
// with the webview id. 13l-D3: Rename Frame / Delete Frame post to the chrome, which runs the same
// flow as the keys; no disk work, and with no ready panel the post is dropped. 13f2: Copy Frame
// Reference reads disk itself, so it works with no panel.

const COPY_FAILED_MESSAGE = 'Could not copy the frame reference. Reload from disk and try again.';

const SELECT_FRAME_FIRST_MESSAGE =
	'Select a frame first: press Enter on its title, then run Copy Frame Reference again.';

const menuTarget = (context: unknown): { pageId: string; frameId: string } | undefined => {
	const frameId = isRecord(context) ? context.frameId : undefined;
	const pageId = isRecord(context) ? context.pageId : undefined;
	return artboardIdString.safeParse(frameId).success && isPageId(pageId)
		? { pageId, frameId: String(frameId) }
		: undefined;
};

export const runFrameTitleAction = ({
	action,
	context,
	post,
	log,
}: {
	action: FrameActionMessage['action'];
	context: unknown;
	post: (message: FrameActionMessage) => void;
	log: (scope: string, error: unknown) => void;
}): void => {
	const target = menuTarget(context);
	if (target === undefined) {
		log(
			'frameTitleMenu',
			new InvalidArgsError(`The ${action} frame menu item got no valid frameId and pageId.`),
		);
		return;
	}
	post({ type: 'frame:action', ...target, action });
};

// 13o: the palette passes no context. Its target is the open page's frame the user selected last
// (a title click or Enter, a pick); an Agent-set or missing active frame is no target. The palette
// `when` already requires the panel, so there is no panel check here.
const selectedFrame = async (
	workspaceRoot: string,
): Promise<{ pageId: string; frameId: string } | undefined> => {
	const { openPageId } = await listPages({ workspaceRoot });
	if (openPageId === null) {
		return undefined;
	}
	const { activeArtboardId, activeSetBy, frames } = await listArtboards({
		page: { workspaceRoot, pageId: openPageId },
	});
	return activeSetBy === 'user' && frames.some(({ artboardId }) => artboardId === activeArtboardId)
		? { pageId: openPageId, frameId: activeArtboardId }
		: undefined;
};

// Writes `frame "<label>" (id <id>, page "<page title>")`, both JSON-quoted. Never changes the active artboard.
export const copyFrameReference = async ({
	context,
	ports,
	notify,
}: {
	context: unknown;
	ports: PanelPorts;
	notify: { info: (text: string) => void; error: (text: string) => void };
}): Promise<void> => {
	const fail = (error: unknown): void => {
		ports.log('frameTitleMenu.copyReference', error);
		notify.error(COPY_FAILED_MESSAGE);
	};
	if (!ports.isTrusted()) {
		fail(new Error('Copy frame reference refused in an untrusted workspace.'));
		return;
	}
	const workspaceRoot = ports.workspaceRoot();
	if (workspaceRoot === undefined) {
		fail(new NoWorkspaceError());
		return;
	}
	let label = '';
	try {
		const target = context === undefined ? await selectedFrame(workspaceRoot) : menuTarget(context);
		if (target === undefined) {
			if (context === undefined) {
				notify.info(SELECT_FRAME_FIRST_MESSAGE);
				return;
			}
			throw new InvalidArgsError('The copy frame reference item got no valid frameId and pageId.');
		}
		const page = await resolveRequestedPage({ workspaceRoot, pageId: target.pageId });
		const frame = (await readCanvasView({ page })).frames.find(({ id }) => id === target.frameId);
		if (frame === undefined) {
			throw new ArtboardNotFoundError(target.frameId);
		}
		const listed = (await listPages({ workspaceRoot })).pages.find(({ id }) => id === page.pageId);
		if (listed === undefined) {
			throw new PageNotFoundError(page.pageId, { reason: 'unlisted' });
		}
		await ports.writeClipboard(
			`frame ${JSON.stringify(frame.label)} (id ${frame.id}, page ${JSON.stringify(listed.title)})`,
		);
		({ label } = frame);
	} catch (error: unknown) {
		fail(error);
		return;
	}
	notify.info(`Copied reference to frame "${label}".`);
};
