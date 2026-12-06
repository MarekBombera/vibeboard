import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	CONNECT_CLAUDE_CODE_COMMAND,
	COPY_AGENT_SETUP_COMMAND,
	OPEN_ARTBOARD_COMMAND,
	OPEN_IN_NEW_WINDOW_COMMAND,
} from '../commands/commandIds';
import { parseSidebarState } from '../webview/sidebar/sidebarMessages';
import {
	type SidebarFolder,
	type SidebarStatus,
	actionCommand,
	agentUpdatesFromReads,
	mergeSidebarStatus,
	sidebarState,
} from './sidebarHome';

const stateFor = (folder: SidebarFolder, status: SidebarStatus) => {
	const state = sidebarState({ folder, status, version: '0.5.0' });
	// Whatever the rule builds must pass the sidebar's own strict parse.
	assert.equal(parseSidebarState(state).success, true);
	return state;
};

const rowsFor = (agents: SidebarStatus['agents']) =>
	stateFor('trusted', { mcp: 'registered', agents }).agents;

test('no folder: no MCP row, no agents, no copy setup', () => {
	const state = stateFor('none', {
		mcp: 'registered',
		agents: { claude: { entry: 'current', cli: 'found' } },
	});
	assert.equal(state.mcp, null);
	assert.deepEqual(state.agents, []);
	assert.equal(state.copySetup, false);
});

test('untrusted: the MCP row shows, no agents, no copy setup', () => {
	const state = stateFor('untrusted', {
		mcp: 'unavailable',
		agents: { claude: { entry: 'current', cli: 'found' } },
	});
	assert.equal(state.mcp, 'unavailable');
	assert.deepEqual(state.agents, []);
	assert.equal(state.copySetup, false);
});

test('trusted, MCP not yet reported: no MCP row, copy setup shows', () => {
	const state = stateFor('trusted', { agents: {} });
	assert.equal(state.mcp, null);
	assert.equal(state.copySetup, true);
	assert.equal(state.version, '0.5.0');
});

test('entry unset hides the row even when the CLI is found', () => {
	assert.deepEqual(rowsFor({ claude: { cli: 'found' } }), []);
});

test('stale wins over a found CLI; a found row has no installUrl', () => {
	assert.deepEqual(
		rowsFor({ claude: { entry: 'stale', cli: 'found' }, codex: { entry: 'none', cli: 'found' } }),
		[
			{ agent: 'claude', label: 'Claude Code', status: 'stale' },
			{ agent: 'codex', label: 'Codex', status: 'found' },
		],
	);
});

test('a missing CLI: a row with its installUrl only for an agent that has one (12e-D2)', () => {
	assert.deepEqual(
		rowsFor({
			claude: { entry: 'none', cli: 'missing' },
			codex: { entry: 'none', cli: 'missing' },
			gemini: { entry: 'none', cli: 'missing' },
		}),
		[
			{
				agent: 'claude',
				label: 'Claude Code',
				status: 'missing',
				installUrl: 'https://code.claude.com/docs/en/setup',
			},
			{
				agent: 'codex',
				label: 'Codex',
				status: 'missing',
				installUrl: 'https://learn.chatgpt.com/docs/codex/cli',
			},
		],
	);
});

test('entry none with the CLI unset: no row', () => {
	assert.deepEqual(rowsFor({ codex: { entry: 'none' } }), []);
});

test('rows follow AGENT_SPECS order, not the status key order', () => {
	const rows = rowsFor({
		grok: { entry: 'current' },
		gemini: { entry: 'current' },
		claude: { entry: 'current' },
	});
	assert.deepEqual(
		rows.map(({ agent }) => agent),
		['claude', 'gemini', 'grok'],
	);
});

test('moreAgents: agents with no row and a missing CLI, in AGENT_SPECS order (12f-D11)', () => {
	const state = stateFor('trusted', {
		agents: {
			grok: { entry: 'none', cli: 'missing' },
			// A missing CLI with an install page is a row, so never listed.
			claude: { entry: 'none', cli: 'missing' },
			// Rows of their own: an entry, or a found CLI.
			gemini: { entry: 'current', cli: 'missing' },
			copilot: { entry: 'none', cli: 'found' },
			qwen: { entry: 'none', cli: 'missing' },
			// Before the first CLI check: not listed.
			opencode: { entry: 'none' },
		},
	});
	assert.deepEqual(state.moreAgents, ['Qwen Code', 'Grok Build CLI']);
});

test('moreAgents never names an agent with an install page, even while its entry read failed', () => {
	const state = stateFor('trusted', { agents: { claude: { cli: 'missing' } } });
	assert.deepEqual(state.agents, []);
	assert.deepEqual(state.moreAgents, []);
});

test.each(['none', 'untrusted'] as const)('moreAgents is empty when the folder is %s', (folder) => {
	const state = stateFor(folder, { agents: { qwen: { entry: 'none', cli: 'missing' } } });
	assert.deepEqual(state.moreAgents, []);
});

test('an entry-only update keeps the stored CLI; other agents stay as they were', () => {
	const before: SidebarStatus = {
		mcp: 'registered',
		agents: { claude: { entry: 'none', cli: 'found' }, codex: { entry: 'current', cli: 'found' } },
	};
	const after = mergeSidebarStatus(before, { claude: { entry: 'current' } });
	assert.deepEqual(after, {
		mcp: 'registered',
		agents: {
			claude: { entry: 'current', cli: 'found' },
			codex: { entry: 'current', cli: 'found' },
		},
	});
	// A new object: the stored status is never mutated.
	assert.deepEqual(before.agents.claude, { entry: 'none', cli: 'found' });
});

test('actionCommand maps each action to its command id', () => {
	assert.equal(actionCommand({ type: 'sidebar:open' }), OPEN_ARTBOARD_COMMAND);
	assert.equal(actionCommand({ type: 'sidebar:open-window' }), OPEN_IN_NEW_WINDOW_COMMAND);
	assert.equal(actionCommand({ type: 'sidebar:copy-setup' }), COPY_AGENT_SETUP_COMMAND);
	assert.equal(
		actionCommand({ type: 'sidebar:connect', agent: 'claude' }),
		CONNECT_CLAUDE_CODE_COMMAND,
	);
});

test.each(['__proto__', 'toString', 'nope'])('sidebar:connect for %s runs nothing', (agent) => {
	assert.equal(actionCommand({ type: 'sidebar:connect', agent }), undefined);
});

test('a refresh: a failed read keeps the stored entry but still sets the CLI', () => {
	const stored: SidebarStatus = { agents: { claude: { entry: 'current', cli: 'found' } } };
	const updates = agentUpdatesFromReads([{ failed: 'bad JSON' }], ['missing']);
	assert.deepEqual(updates.claude, { cli: 'missing' });
	assert.deepEqual(mergeSidebarStatus(stored, updates).agents.claude, {
		entry: 'current',
		cli: 'missing',
	});
});

test('a refresh: a good read sets entry and CLI, each on its own agent', () => {
	const updates = agentUpdatesFromReads(
		[
			{ status: 'stale', scopes: ['user'] },
			{ status: 'current', scopes: [] },
		],
		['found', 'missing'],
	);
	assert.deepEqual(updates.claude, { entry: 'stale', cli: 'found' });
	assert.deepEqual(updates.codex, { entry: 'current', cli: 'missing' });
});
