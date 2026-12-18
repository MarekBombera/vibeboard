import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { parseSidebarAction, parseSidebarState } from './sidebarMessages';

const validState = {
	type: 'sidebar:state',
	version: '0.5.0',
	mcp: 'registered',
	agents: [
		{ agent: 'claude', label: 'Claude Code', status: 'current' },
		{
			agent: 'codex',
			label: 'Codex',
			status: 'missing',
			installUrl: 'https://learn.chatgpt.com/docs/codex/cli',
		},
	],
	copySetup: true,
	moreAgents: ['Qwen Code', 'OpenCode'],
	agentRule: 'missing',
	installedSkills: ['impeccable'],
};

const row = (agent: string): Record<string, unknown> => ({
	agent,
	label: agent,
	status: 'found',
});

// `https://` plus padding: exactly `length` characters.
const installUrl = (length: number): string => `https://${'a'.repeat(length - 8)}`;

const missingRow = (url: string): Record<string, unknown> => ({
	...row('claude'),
	status: 'missing',
	installUrl: url,
});

test('a valid state parses', () => {
	assert.equal(parseSidebarState(validState).success, true);
	assert.equal(
		parseSidebarState({
			...validState,
			mcp: null,
			agents: [],
			copySetup: false,
			moreAgents: [],
			agentRule: null,
		}).success,
		true,
	);
});

test('one bad field rejects the whole state', () => {
	const rejected = [
		{ ...validState, extra: 1 },
		{ ...validState, agents: [{ ...row('claude'), status: 'connected' }] },
		{
			...validState,
			agents: [{ ...row('claude'), status: 'missing', installUrl: 'http://example.com' }],
		},
		{
			...validState,
			agents: [{ ...row('claude'), installUrl: 'https://code.claude.com/docs/en/setup' }],
		},
		{ ...validState, agents: Array.from({ length: 17 }, (_, index) => row(`agent${index}`)) },
		{ ...validState, agents: [row('claude'), { ...row('claude'), label: 'Claude again' }] },
		{ ...validState, version: '1'.repeat(33) },
		{ ...validState, agents: [row('a'.repeat(33))] },
		{ ...validState, agents: [{ ...row('claude'), label: 'L'.repeat(65) }] },
		{ ...validState, moreAgents: ['Qwen Code', ''] },
		{ ...validState, moreAgents: ['Qwen Code', 'Qwen Code'] },
		{ ...validState, moreAgents: ['Qwen Code', 7] },
		{ ...validState, moreAgents: Array.from({ length: 17 }, (_, index) => `Agent ${index}`) },
		{ ...validState, moreAgents: undefined },
		{ ...validState, agents: [missingRow(installUrl(201))] },
		{ ...validState, moreAgents: ['L'.repeat(65)] },
		{ ...validState, agentRule: 'present' },
		{ ...validState, agentRule: undefined },
		{ ...validState, installedSkills: undefined },
		{ ...validState, installedSkills: ['impeccable', 'impeccable'] },
		{ ...validState, installedSkills: ['a'.repeat(33)] },
	];
	for (const state of rejected) {
		assert.equal(parseSidebarState(state).success, false, JSON.stringify(state));
	}
	const atTheCaps = [
		{ ...validState, agents: Array.from({ length: 16 }, (_, index) => row(`agent${index}`)) },
		{ ...validState, version: '1'.repeat(32) },
		{ ...validState, agents: [{ ...row('a'.repeat(32)), label: 'L'.repeat(64) }] },
		{ ...validState, moreAgents: Array.from({ length: 16 }, (_, index) => `Agent ${index}`) },
		{ ...validState, agents: [missingRow(installUrl(200))] },
		{ ...validState, moreAgents: ['L'.repeat(64)] },
	];
	for (const state of atTheCaps) {
		assert.equal(parseSidebarState(state).success, true, JSON.stringify(state));
	}
});

test('actions are strict', () => {
	assert.equal(parseSidebarAction({ type: 'sidebar:ready' }).success, true);
	assert.equal(parseSidebarAction({ type: 'sidebar:connect', agent: 'claude' }).success, true);
	assert.equal(parseSidebarAction({ type: 'sidebar:connect' }).success, false);
	assert.equal(parseSidebarAction({ type: 'sidebar:open', extra: true }).success, false);
	assert.equal(parseSidebarAction({ type: 'sidebar:open-window' }).success, true);
	assert.equal(parseSidebarAction({ type: 'sidebar:open-window', extra: true }).success, false);
	assert.equal(parseSidebarAction({ type: 'sidebar:copy-rule' }).success, true);
	assert.equal(parseSidebarAction({ type: 'sidebar:copy-rule', text: 'x' }).success, false);
	assert.equal(parseSidebarAction({ type: 'sidebar:get-started' }).success, true);
	assert.equal(parseSidebarAction({ type: 'sidebar:get-started', extra: 1 }).success, false);
	const install = (skill: string, extra = {}) =>
		parseSidebarAction({ type: 'sidebar:install-skill', skill, ...extra }).success;
	assert.equal(install('impeccable'), true);
	assert.equal(install('a'.repeat(32)), true);
	assert.equal(install(''), false);
	assert.equal(install('a'.repeat(33)), false);
	assert.equal(install('impeccable', { command: 'rm -rf /' }), false);
	assert.equal(parseSidebarAction({ type: 'sidebar:nope' }).success, false);
});
