// The panel's empty state is the tutorial's first screen (13p). Node-free and DOM-free: the host
// value-imports STARTER_PROMPT for the Copy Starter Prompt command.

import type { PanelAgentStatus } from './hostMessages';

export const STARTER_PROMPT = 'Use Vibeboard to design a pricing page with three plans.';

type ButtonVariant = 'primary' | 'secondary';

export type FirstRunView = {
	statusText: string;
	connectVariant: ButtonVariant;
	copyVariant: ButtonVariant;
};

/**
 * The one empty-state rule. The editor's MCP registration is "registered", never "connected"; only
 * a CLI agent with a current entry is connected (13p-D3). At most one primary button.
 */
export const firstRunView = (agentStatus: PanelAgentStatus): FirstRunView => {
	if (agentStatus === null) {
		return { statusText: '', connectVariant: 'secondary', copyVariant: 'secondary' };
	}
	const { editor, connected } = agentStatus;
	if (connected.length > 0) {
		const also = editor === null ? '' : ` Also registered in ${editor}.`;
		return {
			statusText: `Connected: ${connected.join(', ')}.${also}`,
			connectVariant: 'secondary',
			copyVariant: 'primary',
		};
	}
	if (editor !== null) {
		return {
			statusText: `Registered in ${editor}. If its agent does not see Vibeboard, allow vibeboard in ${editor}'s MCP settings.`,
			connectVariant: 'secondary',
			copyVariant: 'primary',
		};
	}
	return {
		statusText: 'No agent connected yet.',
		connectVariant: 'primary',
		copyVariant: 'secondary',
	};
};
