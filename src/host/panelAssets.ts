import { checkedPanelMessage, panelRequest } from './panelRequest';
import { quoteAssetName, readAsset } from '../disk/assets';
import { AssetRefusedError } from '../disk/errors';
import type { PanelPorts } from '../panel/openArtboardPanel';

// asset:read, a frame's image or video; all I/O through ports. Never rejects.

const LOG_SCOPE = 'panel.asset';

// The queue waits this long for one read, then answers null and moves on: a read that never ends
// (an evicted iCloud file, a stalled share) must not block every later asset.
const READ_TIMEOUT_MS = 30_000;

// ponytail: one read at a time, so the host holds one asset's copies at a time (file, base64 and
// data URL: about 250 MB at the 64 MB cap, plus the IPC copy); a page with many large assets loads
// them in turn. A read the chrome already gave up on (its own 30 s, queue wait included) still runs,
// and a timed-out read keeps running in the background. Upgrade path: a small pool and a
// superseded-request drop.
let readQueue: Promise<void> = Promise.resolve();

const readWithTimeout = async ({
	workspaceRoot,
	name,
}: {
	workspaceRoot: string;
	name: string;
}): ReturnType<typeof readAsset> => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<Awaited<ReturnType<typeof readAsset>>>((resolve) => {
		timer = setTimeout(() => {
			resolve({
				refused: new AssetRefusedError(
					`Asset ${quoteAssetName(name)} refused: not read within ${READ_TIMEOUT_MS / 1000} s.`,
				),
			});
		}, READ_TIMEOUT_MS);
	});
	try {
		return await Promise.race([readAsset({ workspaceRoot, name }), timeout]);
	} finally {
		clearTimeout(timer);
	}
};

// Answered exactly once by asset:loaded, a null dataUrl on any failure (never a ui:error banner),
// unless it has no usable requestId.
// ponytail: a refused asset is not cached by the chrome, so each restamp asks and logs again; a
// hostile design can repeat lines in the Output channel. Upgrade path: dedupe the log per name.
export const answerAssetRequest = async ({
	value,
	ports,
}: {
	value: unknown;
	ports: PanelPorts;
}): Promise<void> => {
	const request = panelRequest({ value, type: 'asset:read', scope: LOG_SCOPE, ports });
	if (request === undefined) {
		return;
	}
	const { requestId } = request;
	const refuse = (_message: string, error: unknown): void => {
		ports.log(LOG_SCOPE, error);
		ports.postAnswer({ type: 'asset:loaded', requestId, dataUrl: null });
	};
	let result: Awaited<ReturnType<typeof readAsset>>;
	try {
		const checked = checkedPanelMessage({
			value,
			type: 'asset:read',
			malformedMessage: '',
			refuse,
			ports,
		});
		if (checked === undefined) {
			return;
		}
		const read = readQueue.then(async () =>
			readWithTimeout({ workspaceRoot: checked.workspaceRoot, name: checked.message.name }),
		);
		// Settles to undefined either way, so the queue never holds the last data URL.
		readQueue = read.then(
			() => undefined,
			() => undefined,
		);
		result = await read;
	} catch (error: unknown) {
		refuse('', error);
		return;
	}
	if ('refused' in result) {
		refuse('', result.refused);
		return;
	}
	try {
		ports.postAnswer({ type: 'asset:loaded', requestId, dataUrl: result.dataUrl });
	} catch (error: unknown) {
		// Logged, not answered again: this attempt already had its one answer.
		ports.log(LOG_SCOPE, error);
	}
};
