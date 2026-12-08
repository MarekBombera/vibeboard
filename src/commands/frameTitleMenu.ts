import { readCanvasView } from '../disk/canvasView';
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
	const target = menuTarget(context);
	if (target === undefined) {
		fail(new InvalidArgsError('The copy frame reference item got no valid frameId and pageId.'));
		return;
	}
	if (!ports.isTrusted()) {
		fail(new Error('Copy frame reference refused in an untrusted workspace.'));
		return;
	}
	const workspaceRoot = ports.workspaceRoot();
	if (workspaceRoot === undefined) {
		fail(new NoWorkspaceError());
		return;
	}
	try {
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
	} catch (error: unknown) {
		fail(error);
		return;
	}
	notify.info('Copied frame reference.');
};
