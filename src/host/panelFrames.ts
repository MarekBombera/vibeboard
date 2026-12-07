import { frameRequestType } from './chromeMessages';
import { forgetHistory } from './editHistory';
import { checkedPanelMessage, panelRequest } from './panelRequest';
import { MALFORMED_FRAME_REQUEST_MESSAGE, frameRequestErrorMessage } from './panelRequestCopy';
import { refreshPanel } from './refreshPanel';
import { placeFrame } from '../disk/artboardFs';
import { InvalidArgsError } from '../disk/errors';
import { deleteArtboard, restoreArtboard } from '../disk/frameDelete';
import { resolveRequestedPage } from '../disk/openPage';
import { parsePageTitle } from '../disk/parse';
import type { PanelPorts } from '../panel/openArtboardPanel';

// 13l panel frame handler; all I/O through ports. Never rejects.

const LOG_SCOPES = {
	'frame:rename': 'panelFrames.rename',
	'frame:delete': 'panelFrames.delete',
	'frame:restore': 'panelFrames.restore',
} as const;

// Answered exactly once (frame:saved or ui:error) unless it has no usable requestId; every answer is
// followed by a refresh, so the stage catches up without waiting on the watcher.
export const answerFrameRequest = async ({
	value,
	ports,
}: {
	value: unknown;
	ports: PanelPorts;
}): Promise<void> => {
	const type = frameRequestType(value);
	// Routing only calls this for a claimed type, so there is nothing to answer to.
	if (type === undefined) {
		ports.log(
			'panelFrames.answer',
			new InvalidArgsError('Frame request from the panel has no valid requestId.'),
		);
		return;
	}
	const request = panelRequest({
		value,
		type,
		scope: LOG_SCOPES[type],
		ports,
		afterRefuse: () => {
			void refreshPanel({ ports });
		},
	});
	if (request === undefined) {
		return;
	}
	const { requestId, refuse } = request;
	try {
		const checked = checkedPanelMessage({
			value,
			type,
			malformedMessage: MALFORMED_FRAME_REQUEST_MESSAGE,
			refuse,
			ports,
		});
		if (checked === undefined) {
			return;
		}
		const { workspaceRoot, message } = checked;
		const page = await resolveRequestedPage({ workspaceRoot, pageId: message.pageId });
		// Exhaustive on purpose: a new frame request type fails to compile here until it is handled.
		switch (message.type) {
			case 'frame:rename':
				// 13l-D1: the canvas label only; the artboard id and meta title stay.
				await placeFrame({ page, id: message.id, label: parsePageTitle(message.label) });
				ports.postAnswer({ type: 'frame:saved', requestId });
				break;
			case 'frame:delete': {
				const { deletionId } = await deleteArtboard({
					page,
					artboardId: message.id,
					baseHash: message.hash,
					now: new Date(),
				});
				forgetHistory({ pageId: page.pageId, frameId: message.id });
				ports.postAnswer({ type: 'frame:saved', requestId, deletionId });
				break;
			}
			case 'frame:restore':
				await restoreArtboard({ page, deletionId: message.deletionId });
				ports.postAnswer({ type: 'frame:saved', requestId });
				break;
			default:
				return message satisfies never;
		}
		void refreshPanel({ ports });
	} catch (error: unknown) {
		refuse(frameRequestErrorMessage({ type, error }), error);
	}
};
