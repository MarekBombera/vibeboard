import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { type PlannedRun, benchParseEvents, benchWithWarmups } from './benchAgents';

// Event lines copied from the Step 2 probe output (benchmark.md § CLI facts), trimmed to the
// fields the parsers read. The workspace path is shortened to /ws; the native-write lines point
// the probe's probe.txt write at an artboard file.

const json = (value: unknown): string => JSON.stringify(value);

test('claude: tokens from modelUsage summed, a coded error, a suspect write, a plain read', () => {
	const lines = [
		json({
			type: 'system',
			subtype: 'init',
			model: 'claude-sonnet-5-5',
			skills: [],
			mcp_servers: [{ name: 'vibeboard', status: 'connected', source: 'dynamic' }],
			tools: ['Edit', 'Glob', 'Grep', 'Read', 'Write', 'mcp__vibeboard__read_artboard'],
		}),
		json({
			type: 'assistant',
			message: {
				content: [
					{
						type: 'tool_use',
						id: 't1',
						name: 'mcp__vibeboard__read_artboard',
						input: { artboardId: 'nope' },
					},
					{
						type: 'tool_use',
						id: 't2',
						name: 'Read',
						input: { file_path: '/ws/.vibeboard/pages/page-1/artboards/catalog.html' },
					},
					{
						type: 'tool_use',
						id: 't3',
						name: 'Write',
						input: {
							file_path: '/ws/.vibeboard/pages/page-1/artboards/catalog.html',
							content: 'x',
						},
					},
				],
			},
		}),
		json({
			type: 'user',
			message: {
				content: [
					{
						type: 'tool_result',
						tool_use_id: 't1',
						is_error: true,
						content:
							'{"code":"ARTBOARD_NOT_FOUND","message":"Artboard \\"nope\\" not found.","artboardId":"nope"}',
					},
					{ type: 'tool_result', tool_use_id: 't2', content: '<p>catalog</p>' },
				],
			},
		}),
		json({
			type: 'result',
			num_turns: 2,
			modelUsage: {
				'claude-haiku-5-5': {
					inputTokens: 1183,
					outputTokens: 20,
					cacheReadInputTokens: 0,
					cacheCreationInputTokens: 0,
				},
				'claude-sonnet-5-5': {
					inputTokens: 4,
					outputTokens: 268,
					cacheReadInputTokens: 17042,
					cacheCreationInputTokens: 17610,
				},
			},
		}),
		'not json',
	];
	const parsed = benchParseEvents('claude', lines);
	assert.deepEqual(parsed.tokens, {
		inputUncached: 1187,
		cacheRead: 17042,
		cacheWrite: 17610,
		output: 288,
	});
	assert.equal(parsed.turns, 2);
	assert.equal(parsed.model, 'claude-sonnet-5-5');
	assert.deepEqual(parsed.toolCalls, { 'vibeboard.read_artboard': 1, Read: 1, Write: 1 });
	assert.deepEqual(parsed.toolErrors, [
		{ tool: 'vibeboard.read_artboard', code: 'ARTBOARD_NOT_FOUND' },
	]);
	assert.deepEqual(parsed.nativeWriteSuspects, [
		'Write /ws/.vibeboard/pages/page-1/artboards/catalog.html',
	]);
	assert.deepEqual(parsed.contamination, []);
	assert.ok((parsed.toolResultChars ?? 0) > 0);
	assert.ok((parsed.nativeResultChars ?? 0) > 0, 'the Read result counts as native');
});

test('claude: a user skill or a second server in init marks contamination', () => {
	const parsed = benchParseEvents('claude', [
		json({
			type: 'system',
			subtype: 'init',
			skills: ['design'],
			mcp_servers: [{ name: 'context7' }, { name: 'vibeboard' }],
			tools: ['Read', 'Skill'],
		}),
	]);
	assert.deepEqual(parsed.contamination, ['skills: design', 'mcp server: context7', 'tool: Skill']);
	assert.deepEqual(parsed.tokens, {
		inputUncached: null,
		cacheRead: null,
		cacheWrite: null,
		output: null,
	});
});

test('codex: input minus cached, per-turn sums, a failed MCP call, shell write vs read', () => {
	const lines = [
		json({ type: 'thread.started', thread_id: '01a25b89' }),
		json({
			type: 'item.completed',
			item: {
				id: 'item_1',
				type: 'mcp_tool_call',
				server: 'vibeboard',
				tool: 'read_artboard',
				arguments: { artboardId: 'nope' },
				result: {
					content: [
						{
							type: 'text',
							text: '{"code":"ARTBOARD_NOT_FOUND","message":"Artboard \\"nope\\" not found."}',
						},
					],
					structured_content: null,
				},
				error: null,
				status: 'failed',
			},
		}),
		json({
			type: 'item.completed',
			item: {
				id: 'item_2',
				type: 'command_execution',
				command: "/bin/zsh -lc 'sed -n 1,40p .vibeboard/pages/page-1/artboards/catalog.html'",
				aggregated_output: '',
				exit_code: 0,
				status: 'completed',
			},
		}),
		json({
			type: 'item.completed',
			item: {
				id: 'item_3',
				type: 'command_execution',
				command: "/bin/zsh -lc 'printf hello > .vibeboard/pages/page-1/artboards/catalog.html'",
				aggregated_output: '',
				exit_code: 0,
				status: 'completed',
			},
		}),
		json({
			type: 'turn.completed',
			usage: {
				input_tokens: 64013,
				cached_input_tokens: 49152,
				cache_write_input_tokens: 0,
				output_tokens: 152,
				reasoning_output_tokens: 27,
			},
		}),
		json({
			type: 'turn.completed',
			usage: {
				input_tokens: 28092,
				cached_input_tokens: 24448,
				cache_write_input_tokens: 0,
				output_tokens: 132,
				reasoning_output_tokens: 0,
			},
		}),
	];
	const parsed = benchParseEvents('codex', lines);
	assert.deepEqual(parsed.tokens, {
		inputUncached: 18505,
		cacheRead: 73600,
		cacheWrite: 0,
		output: 284,
	});
	assert.equal(parsed.turns, 2);
	assert.equal(parsed.toolCalls.command_execution, 2);
	assert.deepEqual(parsed.toolErrors, [
		{ tool: 'vibeboard.read_artboard', code: 'ARTBOARD_NOT_FOUND' },
	]);
	assert.equal(parsed.nativeWriteSuspects.length, 1);
	assert.match(parsed.nativeWriteSuspects[0] ?? '', /printf hello >/);
});

test('codex: a turn with a missing usage field leaves that class null', () => {
	const parsed = benchParseEvents('codex', [
		json({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 5 } }),
	]);
	assert.deepEqual(parsed.tokens, {
		inputUncached: null,
		cacheRead: null,
		cacheWrite: null,
		output: 5,
	});
});

test('grok: result usage, use_tool error code, write suspect, grep of .vibeboard, skill copy read', () => {
	const lines = [
		json({ type: 'system', subtype: 'init', model: 'grok-4.6', apiKeySource: 'login' }),
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'c1',
			tool_call: {
				function: {
					name: 'use_tool',
					arguments: '{"tool_name":"vibeboard__read_artboard","tool_input":{"artboardId":"nope"}}',
					result: {
						error: {
							type: 'MCP',
							tool_name: 'read_artboard',
							server_name: 'vibeboard',
							output: {
								Error: '{"code":"ARTBOARD_NOT_FOUND","message":"Artboard \\"nope\\" not found."}',
							},
							is_error: true,
						},
					},
				},
			},
		}),
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'c2',
			tool_call: {
				function: {
					name: 'grep',
					arguments: '{"pattern":"Walnut","path":"/ws/.vibeboard","output_mode":"content"}',
					result: { success: { type: 'GrepSearch', match_count: 1 } },
				},
			},
		}),
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'c3',
			tool_call: {
				function: {
					name: 'write',
					arguments:
						'{"file_path":"/ws/.vibeboard/pages/page-1/artboards/catalog.html","content":"hello\\n"}',
					result: { success: { type: 'SearchReplace' } },
				},
			},
		}),
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'c4',
			tool_call: {
				readToolCall: {
					args: { path: '/Users/someone/.cursor/skills/vibeboard/SKILL.md' },
					result: { success: { content: '---' } },
				},
			},
		}),
		json({
			type: 'result',
			subtype: 'success',
			usage: {
				inputTokens: 18343,
				outputTokens: 285,
				cacheReadTokens: 49152,
				cacheWriteTokens: 0,
				reasoningTokens: 106,
			},
		}),
	];
	const parsed = benchParseEvents('grok', lines);
	assert.deepEqual(parsed.tokens, {
		inputUncached: 18343,
		cacheRead: 49152,
		cacheWrite: 0,
		output: 285,
	});
	assert.equal(parsed.turns, null);
	assert.equal(parsed.model, 'grok-4.6');
	assert.equal(parsed.finished, true);
	assert.deepEqual(parsed.toolCalls, {
		'vibeboard.read_artboard': 1,
		grep: 1,
		write: 1,
		readToolCall: 1,
	});
	assert.deepEqual(parsed.toolErrors, [
		{ tool: 'vibeboard.read_artboard', code: 'ARTBOARD_NOT_FOUND' },
	]);
	assert.deepEqual(parsed.nativeWriteSuspects, [
		'write /ws/.vibeboard/pages/page-1/artboards/catalog.html',
	]);
	assert.deepEqual(parsed.contamination, ['read user skill copy (readToolCall)']);
});

test('grok: Execute writing under .vibeboard/ and Delete of a frame are suspects; an Execute read is not', () => {
	const call = (id: string, name: string, args: Record<string, unknown>): string =>
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: id,
			tool_call: { function: { name, arguments: JSON.stringify(args), result: { success: [] } } },
		});
	const parsed = benchParseEvents('grok', [
		call('e1', 'Execute', {
			code: "const s = await host.read('.vibeboard/pages/page-1/artboards/a.html');",
		}),
		call('e2', 'Execute', {
			code: "await host.write('.vibeboard/pages/page-1/artboards/a.html', 'x');",
		}),
		call('e3', 'Delete', { path: '/ws/.vibeboard/pages/page-1/artboards/a.html' }),
		call('e4', 'Delete', { path: '/ws/.vibeboard-scratch.html' }),
	]);
	assert.deepEqual(parsed.nativeWriteSuspects, [
		"Execute await host.write('.vibeboard/pages/page-1/artboards/a.html', 'x');",
		'Delete /ws/.vibeboard/pages/page-1/artboards/a.html',
	]);
});

test('shell suspects: quoted tags and /dev/null are reads; perl -pi and sed -E -i are writes', () => {
	const command = (id: string, text: string): string =>
		json({
			type: 'item.completed',
			item: {
				id,
				type: 'command_execution',
				command: text,
				aggregated_output: '',
				exit_code: 1,
				status: 'failed',
			},
		});
	const parsed = benchParseEvents('codex', [
		command(
			'r1',
			`/bin/zsh -lc "rg -o '<a[^>]*>Get started' .vibeboard/pages/page-1/artboards/landing.html"`,
		),
		command('r2', "/bin/zsh -lc 'cat .vibeboard/pages/page-1/artboards/landing.html 2>/dev/null'"),
		command(
			'w1',
			"/bin/zsh -lc 'perl -pi -e s/Walnut/Oak/ .vibeboard/pages/page-1/artboards/catalog.html'",
		),
		command(
			'w2',
			'/bin/zsh -lc \'sed -E -i "" s/a/b/ .vibeboard/pages/page-1/artboards/catalog.html\'',
		),
	]);
	assert.equal(parsed.nativeWriteSuspects.length, 2);
	assert.match(parsed.nativeWriteSuspects[0] ?? '', /perl -pi/);
	assert.match(parsed.nativeWriteSuspects[1] ?? '', /sed -E -i/);
	// rg exiting 1 on no match is not a tool error; nothing parsed means null, not 0.
	assert.deepEqual(parsed.toolErrors, []);
	assert.equal(benchParseEvents('grok', []).htmlCharsPosted, null);
	assert.equal(benchParseEvents('grok', []).finished, false);
	assert.equal(parsed.finished, false);
});

test('copyCalls counts set_artboard calls with from, not html creates', () => {
	const setArtboard = (id: string, input: Record<string, unknown>): string =>
		json({
			type: 'assistant',
			message: {
				content: [{ type: 'tool_use', id, name: 'mcp__vibeboard__set_artboard', input }],
			},
		});
	const parsed = benchParseEvents('claude', [
		setArtboard('c1', { artboardId: 'hero', html: '<p>a</p>' }),
		setArtboard('c2', { artboardId: 'hero-mobile', from: 'hero', width: 390 }),
		setArtboard('c3', {
			artboardId: 'hero-dark',
			from: 'hero',
			edits: [{ find: 'a', replace: 'b' }],
		}),
	]);
	assert.equal(parsed.copyCalls, 2);
	assert.equal(parsed.toolCalls['vibeboard.set_artboard'], 3);
});

test('native vs other result chars: reads and searches native, by name; the rest other', () => {
	const claude = benchParseEvents('claude', [
		json({
			type: 'assistant',
			message: {
				content: [
					{ type: 'tool_use', id: 'r', name: 'Read', input: { file_path: '/ws/a.html' } },
					{ type: 'tool_use', id: 'g', name: 'Grep', input: { pattern: 'x' } },
					{ type: 'tool_use', id: 'v', name: 'mcp__vibeboard__list_artboards', input: {} },
					{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: '/ws/b.txt' } },
				],
			},
		}),
		json({
			type: 'user',
			message: {
				content: [
					{ type: 'tool_result', tool_use_id: 'r', content: 'aaaa' },
					{ type: 'tool_result', tool_use_id: 'g', content: 'bb' },
					{ type: 'tool_result', tool_use_id: 'v', content: 'vvvvvvvv' },
					{ type: 'tool_result', tool_use_id: 'w', content: 'www' },
				],
			},
		}),
	]);
	assert.equal(claude.nativeResultChars, 6);
	assert.equal(claude.otherResultChars, 3);
	assert.equal(claude.toolResultChars, 8);

	const codex = benchParseEvents('codex', [
		json({
			type: 'item.completed',
			item: {
				id: 'c1',
				type: 'command_execution',
				command: "/bin/zsh -lc 'cat a.html'",
				aggregated_output: 'aaaa',
				status: 'completed',
			},
		}),
		// rg finding nothing exits 1: still a native search.
		json({
			type: 'item.completed',
			item: {
				id: 'c2',
				type: 'command_execution',
				command: "/bin/zsh -lc 'rg nope'",
				aggregated_output: 'no',
				status: 'failed',
			},
		}),
	]);
	assert.equal(codex.nativeResultChars, 6);
	assert.equal(codex.otherResultChars, 0);

	const grokCall = (
		id: string,
		name: string,
		args: Record<string, unknown>,
		result: unknown,
	): string =>
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: id,
			tool_call: { function: { name, arguments: JSON.stringify(args), result } },
		});
	const ok = (text: string): unknown => ({ success: { output: { OkayOutput: text } } });
	const deniedError = {
		command: "rg -o 'Faster sync' /ws/.vibeboard/pages/page-1/artboards/changelog.html",
		error: 'Denied by permission policy: deny rule on bash',
	};
	const grok = benchParseEvents('grok', [
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'g1',
			tool_call: { readToolCall: { args: { path: '/ws/a.html' }, result: ok('aaaa') } },
		}),
		grokCall('g2', 'grep', { pattern: 'x' }, ok('bb')),
		grokCall('g3', 'search_tool', { query: 'vibeboard' }, ok('sssss')),
		// The denied shape from 2026-12-10T09-59-41.672Z changelog run 1 (Bash deny rule).
		json({
			type: 'tool_call',
			subtype: 'completed',
			call_id: 'g4',
			tool_call: {
				shellToolCall: {
					args: {
						command: "rg -o 'Faster sync' /ws/.vibeboard/pages/page-1/artboards/changelog.html",
					},
					result: { spawnError: deniedError },
				},
			},
		}),
		grokCall('g5', 'Execute', { code: "await host.write('x.txt', 'y');" }, ok('done')),
		grokCall('g6', 'Execute', { code: "await host.read('a.html');" }, ok('rr')),
		grokCall(
			'g7',
			'use_tool',
			{ tool_name: 'vibeboard__list_artboards', tool_input: {} },
			ok('vvvvvvvv'),
		),
	]);
	assert.equal(grok.nativeResultChars, 4 + 2 + 2);
	// search_tool, the denied shell call (its whole result JSON) and the writing Execute.
	assert.equal(grok.otherResultChars, 5 + JSON.stringify({ spawnError: deniedError }).length + 4);
	assert.equal(grok.toolResultChars, 8);
});

test('warm-ups: one per Claude model, directly before its first run; none for Grok', () => {
	const run = (
		agent: PlannedRun['agent'],
		cell: PlannedRun['cell'],
		index: number,
	): PlannedRun => ({
		arm: 'baseline',
		agent,
		cell,
		run: index,
	});
	const design = { flow: 'first-design', variant: null } as const;
	const catalog = { flow: 'small-change', variant: 'catalog' } as const;
	const comment = { flow: 'fix-comment', variant: null } as const;
	const runs = [
		run('claude', design, 1),
		run('claude', design, 2),
		run('claude', catalog, 1),
		run('claude', catalog, 2),
		run('claude', comment, 1),
		run('grok', catalog, 1),
	];
	assert.deepEqual(benchWithWarmups(runs), [
		run('claude', design, 0),
		...runs.slice(0, 2),
		run('claude', catalog, 0),
		...runs.slice(2),
	]);
});
