import type { SidebarStateMessage } from '../../../../src/webview/sidebar/sidebarMessages';
import { FULL_SIDEBAR_STATE } from '../../harness';

// The sidebar view's states for the gallery; `undefined` is before the host's first state.
export const sidebarStates: { state: string; sidebarState: SidebarStateMessage | undefined }[] = [
	{ state: 'full-card', sidebarState: FULL_SIDEBAR_STATE },
	{
		state: 'skills-installed',
		sidebarState: { ...FULL_SIDEBAR_STATE, installedSkills: ['impeccable', 'better-ui'] },
	},
	{ state: 'agent-rule-found', sidebarState: { ...FULL_SIDEBAR_STATE, agentRule: 'found' } },
	{
		state: 'no-folder',
		sidebarState: {
			...FULL_SIDEBAR_STATE,
			mcp: null,
			agents: [],
			copySetup: false,
			moreAgents: [],
			agentRule: null,
		},
	},
	{ state: 'loading', sidebarState: undefined },
];
