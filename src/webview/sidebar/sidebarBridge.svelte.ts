import { parseSidebarState, type SidebarAction, type SidebarStateMessage } from './sidebarMessages';

type VsCodeApi = {
	postMessage: (message: SidebarAction) => void;
};

declare const acquireVsCodeApi: () => VsCodeApi;

const vscodeApi = acquireVsCodeApi();

// The sidebar's one host bridge: the one message listener and the one post. Create it during the
// container's init; it subscribes once and posts sidebar:ready after the listener exists.
export class SidebarBridge {
	// The latest valid state; undefined before the first. A malformed message keeps the last one.
	state: SidebarStateMessage | undefined = $state.raw();

	constructor() {
		$effect(() => {
			const handleMessage = (event: MessageEvent): void => {
				const parsed = parseSidebarState(event.data);
				if (parsed.success) {
					this.state = parsed.data;
				}
			};
			window.addEventListener('message', handleMessage);
			this.post({ type: 'sidebar:ready' });
			return () => {
				window.removeEventListener('message', handleMessage);
			};
		});
	}

	post = (action: SidebarAction): void => {
		vscodeApi.postMessage(action);
	};
}
