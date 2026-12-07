import { InvalidArgsError } from '../disk/errors';
import { isPageId } from '../disk/layout';
import { artboardIdString } from '../disk/parse';
import { isRecord } from '../webview/frame/frameMessages';
import type { FrameActionMessage } from '../webview/hostMessages';

// 13l-D3: Rename Frame / Delete Frame on the frame title's webview context menu. VS Code passes the
// label's data-vscode-context merged with the webview id; the chrome runs the same flow as the
// keys. No disk work here: with no ready panel the post is dropped.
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
	const frameId = isRecord(context) ? context.frameId : undefined;
	const pageId = isRecord(context) ? context.pageId : undefined;
	if (!artboardIdString.safeParse(frameId).success || !isPageId(pageId)) {
		log(
			'frameTitleMenu',
			new InvalidArgsError(`The ${action} frame menu item got no valid frameId and pageId.`),
		);
		return;
	}
	post({ type: 'frame:action', pageId, frameId: String(frameId), action });
};
