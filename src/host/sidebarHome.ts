import {
	COPY_AGENT_RULE_COMMAND,
	COPY_AGENT_SETUP_COMMAND,
	GET_STARTED_COMMAND,
	INSTALL_DESIGN_SKILL_COMMAND,
	OPEN_ARTBOARD_COMMAND,
	OPEN_IN_NEW_WINDOW_COMMAND,
} from '../commands/commandIds';
import type { PanelAgentStatus } from '../webview/hostMessages';
import { designSkillById } from '../webview/sidebar/designSkills';
import type {
	SidebarAction,
	SidebarAgentRow,
	SidebarStateMessage,
} from '../webview/sidebar/sidebarMessages';
import { type CliStatus, type ConnectAgent, AGENT_SPECS, CONNECT_AGENTS } from './agentConnect';
import type { EntryRead, EntryStatus } from './agentEntries';

type AgentStatus = { entry?: EntryStatus; cli?: CliStatus };

export type SidebarAgentUpdates = Partial<Record<ConnectAgent, AgentStatus>>;

/** What the host has heard so far; a field stays unset until first reported (as the context keys did). */
export type SidebarStatus = {
	mcp?: NonNullable<SidebarStateMessage['mcp']>;
	agents: SidebarAgentUpdates;
	agentRule?: NonNullable<SidebarStateMessage['agentRule']>;
	installedSkills?: readonly string[];
};

/** `none`: no workspace folder; the old `workspaceFolderCount == 0`. */
export type SidebarFolder = 'none' | 'trusted' | 'untrusted';

/** Per-field merge: a field absent from an agent's update keeps its stored value. */
export const mergeSidebarStatus = (
	status: SidebarStatus,
	updates: SidebarAgentUpdates,
): SidebarStatus => {
	const agents = { ...status.agents };
	for (const agent of CONNECT_AGENTS) {
		const update = updates[agent];
		if (update !== undefined) {
			agents[agent] = { ...agents[agent], ...update };
		}
	}
	return { ...status, agents };
};

/**
 * 13a restart hint: the agents whose Connect this window started and whose entry this update turns
 * current from none or stale, in `CONNECT_AGENTS` order.
 */
export const newlyConnectedAgents = ({
	status,
	updates,
	connectStarted,
}: {
	status: SidebarStatus;
	updates: SidebarAgentUpdates;
	connectStarted: ReadonlySet<ConnectAgent>;
}): ConnectAgent[] =>
	CONNECT_AGENTS.filter((agent) => {
		const stored = status.agents[agent]?.entry;
		return (
			connectStarted.has(agent) &&
			(stored === 'none' || stored === 'stale') &&
			updates[agent]?.entry === 'current'
		);
	});

/** One refresh's updates: every agent's CLI, and its entry only when its read did not fail. */
export const agentUpdatesFromReads = (
	reads: readonly (EntryRead | undefined)[],
	clis: readonly (CliStatus | undefined)[],
): SidebarAgentUpdates =>
	Object.fromEntries(
		CONNECT_AGENTS.map((agent, index) => {
			const read = reads[index];
			// A failed read leaves out `entry`, so the merge keeps the stored one.
			const entry = read === undefined || 'failed' in read ? {} : { entry: read.status };
			return [agent, { cli: clis[index] ?? 'missing', ...entry }];
		}),
	);

// The 12b / 12d / 12e welcome-line `when` clauses, as one rule (12e-D2: a missing CLI shows a row
// only for an agent with an install page).
const agentRowStatus = (
	agent: ConnectAgent,
	{ entry, cli }: AgentStatus,
): SidebarAgentRow['status'] | undefined => {
	if (entry === 'current' || entry === 'stale') {
		return entry;
	}
	if (entry !== 'none') {
		return undefined;
	}
	if (cli === 'found') {
		return 'found';
	}
	return cli === 'missing' && AGENT_SPECS[agent].installUrl !== undefined ? 'missing' : undefined;
};

const agentRows = (status: SidebarStatus): SidebarAgentRow[] =>
	CONNECT_AGENTS.flatMap((agent) => {
		const rowStatus = agentRowStatus(agent, status.agents[agent] ?? {});
		if (rowStatus === undefined) {
			return [];
		}
		const { label, installUrl } = AGENT_SPECS[agent];
		return rowStatus === 'missing' && installUrl !== undefined
			? [{ agent, label, status: rowStatus, installUrl }]
			: [{ agent, label, status: rowStatus }];
	});

// 12f-D11: a supported agent with no row is named once its CLI check came back missing; before the
// first check nothing is named, so the line never flickers in and out. An agent with an install
// page never is: a missing CLI is its Install row (none while its entry read failed).
const moreAgentLabels = (status: SidebarStatus): string[] =>
	CONNECT_AGENTS.filter((agent) => {
		const agentStatus = status.agents[agent] ?? {};
		return (
			agentStatus.cli === 'missing' &&
			AGENT_SPECS[agent].installUrl === undefined &&
			agentRowStatus(agent, agentStatus) === undefined
		);
	}).map((agent) => AGENT_SPECS[agent].label);

/** The one rule from the host's status to the posted sidebar state. */
export const sidebarState = ({
	folder,
	status,
	version,
}: {
	folder: SidebarFolder;
	status: SidebarStatus;
	version: string;
}): SidebarStateMessage => {
	const trusted = folder === 'trusted';
	return {
		type: 'sidebar:state',
		version,
		mcp: folder === 'none' ? null : (status.mcp ?? null),
		agents: trusted ? agentRows(status) : [],
		copySetup: trusted,
		moreAgents: trusted ? moreAgentLabels(status) : [],
		agentRule: trusted ? (status.agentRule ?? null) : null,
		installedSkills: trusted ? [...(status.installedSkills ?? [])] : [],
	};
};

/**
 * The panel empty state's agent line (13p), from the same status the sidebar reads. `null` before
 * activate reports the MCP registration and outside a trusted folder. `editor` means registered in
 * this editor, never connected; `connected` holds the agents whose user-config entry is current.
 * ponytail: the line follows the last agent refresh, so it can lag one refresh: with a failed MCP
 * registration a current CLI entry shows only after the first refresh ("No agent connected yet."
 * for a moment), and after a switch to another trusted folder the previous folder's agents show
 * until that folder's refresh lands. Upgrade path: hold `null` until the refresh for the current
 * folder lands.
 */
export const panelAgentStatus = ({
	folder,
	status,
	editorName,
}: {
	folder: SidebarFolder;
	status: SidebarStatus;
	editorName: string;
}): PanelAgentStatus => {
	if (status.mcp === undefined || folder !== 'trusted') {
		return null;
	}
	const editor =
		status.mcp === 'registered' && editorName.length >= 1 && editorName.length <= 64
			? editorName
			: null;
	const connected = CONNECT_AGENTS.filter((agent) => status.agents[agent]?.entry === 'current').map(
		(agent) => AGENT_SPECS[agent].label,
	);
	return { editor, connected };
};

/**
 * The command a sidebar action runs, and its args; `undefined` for an agent that is not an own key
 * of `AGENT_SPECS` or a skill not in `DESIGN_SKILLS`.
 */
export const actionCommand = (
	action: Exclude<SidebarAction, { type: 'sidebar:ready' }>,
): { command: string; args: readonly unknown[] } | undefined => {
	switch (action.type) {
		case 'sidebar:open':
			return { command: OPEN_ARTBOARD_COMMAND, args: [] };
		case 'sidebar:open-window':
			return { command: OPEN_IN_NEW_WINDOW_COMMAND, args: [] };
		case 'sidebar:copy-setup':
			return { command: COPY_AGENT_SETUP_COMMAND, args: [] };
		case 'sidebar:copy-rule':
			return { command: COPY_AGENT_RULE_COMMAND, args: [] };
		case 'sidebar:get-started':
			return { command: GET_STARTED_COMMAND, args: [] };
		case 'sidebar:connect': {
			// Own keys only: `__proto__` or `toString` names no agent.
			const agent = CONNECT_AGENTS.find((known) => known === action.agent);
			return agent === undefined ? undefined : { command: AGENT_SPECS[agent].commandId, args: [] };
		}
		case 'sidebar:install-skill': {
			const skill = designSkillById(action.skill);
			return skill === undefined
				? undefined
				: { command: INSTALL_DESIGN_SKILL_COMMAND, args: [skill.id] };
		}
	}
};
