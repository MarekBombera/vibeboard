import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { isJsonRecord } from '../disk/parse';
import { applyFindReplaceEdits, type FindReplaceEdit } from '../disk/patchEdits';
import { readAgentInstructions } from '../mcp/agentInstructions';
import { VIBEBOARD_WORKSPACE_ROOT_ENV } from '../mcp/mcpIdentity';
import type { BenchFlowId } from './benchFlows';

// 14a benchmark: per-agent launch (config files, command line, child env) and one parser from
// stdout event lines to the record's numbers. Field names are the ones the Step 2 probe saw
// (blueprint/reference/0.5.3/benchmark.md § CLI facts); a field a CLI does not report is null.

export type BenchAgent = 'claude' | 'codex' | 'grok';

export const BENCH_AGENTS: readonly BenchAgent[] = ['claude', 'codex', 'grok'];

export type BenchTokens = {
	inputUncached: number | null;
	cacheRead: number | null;
	cacheWrite: number | null;
	output: number | null;
};

export type BenchParsed = {
	// The CLI reached its final usage event (Claude Code and Grok `result`, Codex `turn.completed`).
	finished: boolean;
	model: string | null;
	turns: number | null;
	tokens: BenchTokens;
	toolCalls: Record<string, number>;
	toolErrors: { tool: string; code: string | null }[];
	htmlCharsPosted: number | null;
	toolResultChars: number | null;
	// set_artboard calls that copied a frame (`from`), 14c.
	copyCalls: number;
	nativeWriteSuspects: string[];
	contamination: string[];
};

const DESIGN_FLOWS: ReadonlySet<BenchFlowId> = new Set([
	'first-design',
	'breakpoint',
	'new-version',
]);

// Locked decisions: one model per cell, the same in every arm and later rerun.
export const benchModelFor = (
	agent: BenchAgent,
	flow: BenchFlowId,
): { model: string | null; effort: string } => {
	switch (agent) {
		case 'claude':
			return DESIGN_FLOWS.has(flow)
				? { model: 'claude-opus-5-5', effort: 'medium' }
				: { model: 'claude-sonnet-5-5', effort: 'high' };
		case 'codex':
			// The login's default model; its id comes from the session file (§ CLI facts).
			return { model: null, effort: 'medium' };
		case 'grok':
			return { model: 'grok-4.6', effort: 'high' };
	}
};

const DROPPED_ENV_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'CURSOR_API_KEY', 'XAI_API_KEY'];

// Real logins on purpose (§ Method), minus API keys so each CLI runs on its subscription.
const baseChildEnv = (): NodeJS.ProcessEnv =>
	Object.fromEntries(
		Object.entries(process.env).filter(
			([key]) => !key.startsWith('VIBEBOARD_') && !DROPPED_ENV_KEYS.includes(key),
		),
	);

const GROK_COMPAT_OFF = Object.fromEntries(
	['CLAUDE', 'CODEX', 'CURSOR'].flatMap((source) =>
		['SKILLS', 'RULES', 'AGENTS', 'MCPS', 'HOOKS', 'SESSIONS'].map((kind) => [
			`GROK_${source}_${kind}_ENABLED`,
			'0',
		]),
	),
);

const tomlString = (value: string): string => JSON.stringify(value);

export type BenchLaunch = { command: string; args: string[]; env: NodeJS.ProcessEnv };

// Writes the agent's config under `runDir` (outside the workspace) and returns its command line.
export const benchAgentLaunch = ({
	agent,
	flow,
	prompt,
	workspace,
	mcpPath,
	runDir,
}: {
	agent: BenchAgent;
	flow: BenchFlowId;
	prompt: string;
	workspace: string;
	mcpPath: string;
	runDir: string;
}): BenchLaunch => {
	const { model, effort } = benchModelFor(agent, flow);
	const env = baseChildEnv();
	mkdirSync(runDir, { recursive: true });
	switch (agent) {
		case 'claude': {
			const configPath = join(runDir, 'mcp.json');
			writeFileSync(
				configPath,
				JSON.stringify({
					mcpServers: {
						vibeboard: {
							type: 'stdio',
							command: 'node',
							args: [mcpPath],
							env: { [VIBEBOARD_WORKSPACE_ROOT_ENV]: workspace },
						},
					},
				}),
			);
			return {
				command: 'claude',
				args: [
					'-p',
					prompt,
					'--mcp-config',
					configPath,
					'--strict-mcp-config',
					'--setting-sources',
					'project,local',
					'--disable-slash-commands',
					'--tools',
					'Read,Grep,Glob,Edit,Write',
					'--permission-mode',
					'acceptEdits',
					'--allowedTools',
					'mcp__vibeboard__*,Read,Grep,Glob,Edit,Write',
					'--disallowedTools',
					'Bash,Task,WebFetch,WebSearch',
					'--model',
					model ?? '',
					'--effort',
					effort,
					'--output-format',
					'stream-json',
					'--verbose',
				],
				env,
			};
		}
		case 'codex': {
			const codexHome = join(runDir, 'codex-home');
			mkdirSync(codexHome, { recursive: true });
			symlinkSync(join(homedir(), '.codex', 'auth.json'), join(codexHome, 'auth.json'));
			writeFileSync(
				join(codexHome, 'config.toml'),
				[
					'approval_policy = "never"',
					`model_reasoning_effort = ${tomlString(effort)}`,
					'[mcp_servers.vibeboard]',
					'command = "node"',
					`args = [${tomlString(mcpPath)}]`,
					`env = { ${VIBEBOARD_WORKSPACE_ROOT_ENV} = ${tomlString(workspace)} }`,
					'default_tools_approval_mode = "approve"',
					'',
				].join('\n'),
			);
			return {
				command: 'codex',
				args: ['exec', '--json', '--sandbox', 'workspace-write', '-C', workspace, prompt],
				env: { ...env, CODEX_HOME: codexHome },
			};
		}
		case 'grok': {
			const home = join(runDir, 'home');
			const grokHome = join(runDir, 'grok-home');
			mkdirSync(home, { recursive: true });
			mkdirSync(grokHome, { recursive: true });
			symlinkSync(join(homedir(), '.grok', 'auth.json'), join(grokHome, 'auth.json'));
			writeFileSync(
				join(grokHome, 'config.toml'),
				[
					'[mcp_servers.vibeboard]',
					'command = "node"',
					`args = [${tomlString(mcpPath)}]`,
					`env = { ${VIBEBOARD_WORKSPACE_ROOT_ENV} = ${tomlString(workspace)} }`,
					'',
				].join('\n'),
			);
			return {
				command: 'grok',
				args: [
					'-p',
					prompt,
					'-m',
					model ?? '',
					'--effort',
					effort,
					'--output-format',
					'stream-json',
					'--no-memory',
					'--no-subagents',
					'--disable-web-search',
					'--allow',
					'Read',
					'--allow',
					'Grep',
					'--allow',
					'Edit',
					'--allow',
					'Write',
					'--allow',
					'MCPTool(vibeboard__*)',
					'--deny',
					'Bash',
					// An account-synced Notion server reaches even the isolated home; an asked-for call
					// ends a headless run, a denied one returns an error and the run goes on (§ CLI facts).
					'--deny',
					'MCPTool(Notion__*)',
				],
				env: { ...env, ...GROK_COMPAT_OFF, HOME: home, GROK_HOME: grokHome },
			};
		}
	}
};

// ---------- arms ----------

export type BenchArm = 'baseline' | 'native-read';

export const BENCH_ARMS: readonly BenchArm[] = ['baseline', 'native-read'];

// Applied in order to skills/vibeboard/SKILL.md for the native-read arm (spec § Native-read skill
// edits). Changing one is a new benchmark version.
export const BENCH_NATIVE_READ_EDITS: readonly FindReplaceEdit[] = [
	{
		find: '- Use the tools, not file edits: they check conflicts, take the workspace lock and keep the layout valid.',
		replace:
			'- Write with the tools, never file edits: they check conflicts, take the workspace lock and keep the layout valid. To read or search an artboard, open `.vibeboard/pages/<pageId>/artboards/<artboardId>.html` in the workspace folder with your own read and search tools, by that exact path, never a glob; `pageId` is `page.id` from any result.',
	},
	{
		find: '- Edit: `read_artboard` (a big frame in slices: pass `limit`, follow `nextOffset`), then `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] })`',
		replace:
			'- Edit: read the artboard file (above), or `read_artboard` when your reader cuts long lines (a big frame in slices: pass `limit`, follow `nextOffset`); skip the read when you just wrote it and still have its `hash`. Then `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] })` with `baseHash` from `list_artboards` or your last write,',
	},
	{
		find: '1. `read_artboard({ artboardId })` (skip the read when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned). If its `size`',
		replace:
			'1. Read the artboard file at its exact path with your own tools, or `read_artboard({ artboardId })` (skip the read when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned); take `baseHash` from `list_artboards` or that write. With `read_artboard`, if its `size`',
	},
];

// The Essentials passages must land in the first 4,096 characters of the instructions, the part
// every client is known to keep (agent-cost research).
const ESSENTIALS_BUDGET = 4_096;

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

export type BenchArmSetup = { mcpPath: string; mcpSha256: string; skillSha256: string };

// baseline runs the repo's dist/mcp.js; native-read a copy beside an edited skill, which the
// server reads from <bundleDir>/../skills/vibeboard/SKILL.md, so no server code changes.
export const benchArmSetup = ({
	arm,
	repoRoot,
	tmpDir,
}: {
	arm: BenchArm;
	repoRoot: string;
	tmpDir: string;
}): BenchArmSetup => {
	const repoMcp = join(repoRoot, 'dist', 'mcp.js');
	const mcpSha256 = sha256(readFileSync(repoMcp));
	if (arm === 'baseline') {
		return {
			mcpPath: repoMcp,
			mcpSha256,
			skillSha256: sha256(readAgentInstructions(repoRoot) ?? ''),
		};
	}
	const extRoot = join(tmpDir, 'ext');
	const skillDir = join(extRoot, 'skills', 'vibeboard');
	mkdirSync(join(extRoot, 'dist'), { recursive: true });
	mkdirSync(skillDir, { recursive: true });
	const mcpPath = join(extRoot, 'dist', 'mcp.js');
	copyFileSync(repoMcp, mcpPath);
	const edited = applyFindReplaceEdits(
		readFileSync(join(repoRoot, 'skills', 'vibeboard', 'SKILL.md'), 'utf8'),
		BENCH_NATIVE_READ_EDITS,
	);
	if (!edited.ok) {
		throw new Error(`native-read skill edit ${edited.index + 1} is ${edited.refusal}`);
	}
	writeFileSync(join(skillDir, 'SKILL.md'), edited.html);
	const instructions = readAgentInstructions(extRoot) ?? '';
	for (const { replace } of BENCH_NATIVE_READ_EDITS.slice(0, 2)) {
		const at = instructions.indexOf(replace);
		if (at === -1 || at + replace.length > ESSENTIALS_BUDGET) {
			throw new Error(`native-read Essentials passage ends past ${ESSENTIALS_BUDGET} (at ${at})`);
		}
	}
	return { mcpPath, mcpSha256, skillSha256: sha256(instructions) };
};

// ---------- parsing ----------

// One tool call, normalized across agents. Vibeboard tools are keyed `vibeboard.<tool>`.
type ToolEvent = {
	id: string;
	tool: string;
	args: Record<string, unknown>;
	resultText: string | null;
	isError: boolean;
};

const toolEvent = ({
	id,
	tool,
	args,
}: {
	id: string;
	tool: string;
	args: Record<string, unknown>;
}): ToolEvent => ({ id, tool, args, resultText: null, isError: false });

const record = (value: unknown): Record<string, unknown> => (isJsonRecord(value) ? value : {});

const numberOrNull = (value: unknown): number | null => (typeof value === 'number' ? value : null);

const stringOrEmpty = (value: unknown): string => (typeof value === 'string' ? value : '');

const parseLines = (lines: readonly string[]): Record<string, unknown>[] =>
	lines.flatMap((line) => {
		if (line.trim() === '') {
			return [];
		}
		try {
			const parsed: unknown = JSON.parse(line);
			return isJsonRecord(parsed) ? [parsed] : [];
		} catch {
			// ponytail: a non-JSON stdout line (a CLI warning) is skipped; the transcript keeps it.
			return [];
		}
	});

const parseJsonRecord = (text: string): Record<string, unknown> => {
	try {
		return record(JSON.parse(text) as unknown);
	} catch {
		return {};
	}
};

const textOfContent = (content: unknown): string => {
	if (typeof content === 'string') {
		return content;
	}
	if (!Array.isArray(content)) {
		return '';
	}
	return content
		.map((block) => {
			const text = record(block).text;
			return typeof text === 'string' ? text : stringOrEmpty(record(text).text);
		})
		.join('');
};

const sumTokens = (values: readonly BenchTokens[]): BenchTokens => {
	const add = (key: keyof BenchTokens): number | null =>
		values.length === 0 || values.some((value) => value[key] === null)
			? null
			: values.reduce((total, value) => total + (value[key] ?? 0), 0);
	return {
		inputUncached: add('inputUncached'),
		cacheRead: add('cacheRead'),
		cacheWrite: add('cacheWrite'),
		output: add('output'),
	};
};

const NULL_TOKENS: BenchTokens = {
	inputUncached: null,
	cacheRead: null,
	cacheWrite: null,
	output: null,
};

const CLAUDE_ALLOWED_TOOLS = new Set(['Read', 'Grep', 'Glob', 'Edit', 'Write']);

type AgentScan = {
	finished: boolean;
	model: string | null;
	turns: number | null;
	tokens: BenchTokens;
	tools: ToolEvent[];
	contamination: string[];
};

const scanClaude = (events: readonly Record<string, unknown>[]): AgentScan => {
	const scan: AgentScan = {
		finished: false,
		model: null,
		turns: null,
		tokens: NULL_TOKENS,
		tools: [],
		contamination: [],
	};
	const byId = new Map<string, ToolEvent>();
	for (const event of events) {
		const content = record(event.message).content;
		if (event.type === 'system' && event.subtype === 'init') {
			scan.model = typeof event.model === 'string' ? event.model : null;
			const skills = Array.isArray(event.skills) ? event.skills : [];
			if (skills.length > 0) {
				scan.contamination.push(`skills: ${skills.join(', ')}`);
			}
			for (const server of Array.isArray(event.mcp_servers) ? event.mcp_servers : []) {
				const name = stringOrEmpty(record(server).name);
				if (name !== 'vibeboard') {
					scan.contamination.push(`mcp server: ${name}`);
				}
			}
			for (const tool of Array.isArray(event.tools) ? event.tools : []) {
				const name = stringOrEmpty(tool);
				if (!CLAUDE_ALLOWED_TOOLS.has(name) && !name.startsWith('mcp__vibeboard__')) {
					scan.contamination.push(`tool: ${name}`);
				}
			}
		} else if (event.type === 'assistant' && Array.isArray(content)) {
			for (const block of content.map(record)) {
				if (block.type === 'tool_use') {
					const name = stringOrEmpty(block.name);
					const tool = toolEvent({
						id: stringOrEmpty(block.id),
						tool: name.startsWith('mcp__vibeboard__')
							? `vibeboard.${name.slice('mcp__vibeboard__'.length)}`
							: name,
						args: record(block.input),
					});
					byId.set(tool.id, tool);
					scan.tools.push(tool);
				}
			}
		} else if (event.type === 'user' && Array.isArray(content)) {
			for (const block of content.map(record)) {
				const tool = byId.get(stringOrEmpty(block.tool_use_id));
				if (block.type === 'tool_result' && tool !== undefined) {
					tool.resultText = textOfContent(block.content);
					tool.isError = block.is_error === true;
				}
			}
		} else if (event.type === 'result') {
			scan.finished = true;
			scan.turns = numberOrNull(event.num_turns);
			// Every model the session used (a small side model shows up here), each class apart.
			const perModel = Object.values(record(event.modelUsage)).map((usage) => {
				const fields = record(usage);
				return {
					inputUncached: numberOrNull(fields.inputTokens),
					cacheRead: numberOrNull(fields.cacheReadInputTokens),
					cacheWrite: numberOrNull(fields.cacheCreationInputTokens),
					output: numberOrNull(fields.outputTokens),
				};
			});
			scan.tokens = sumTokens(perModel);
		}
	}
	return scan;
};

const scanCodex = (events: readonly Record<string, unknown>[]): AgentScan => {
	const scan: AgentScan = {
		finished: false,
		model: null,
		turns: null,
		tokens: NULL_TOKENS,
		tools: [],
		contamination: [],
	};
	const perTurn: BenchTokens[] = [];
	for (const event of events) {
		const item = record(event.item);
		if (event.type === 'item.completed' && item.type === 'mcp_tool_call') {
			const tool = toolEvent({
				id: stringOrEmpty(item.id),
				tool: `${stringOrEmpty(item.server)}.${stringOrEmpty(item.tool)}`,
				args: record(item.arguments),
			});
			const error = record(item.error);
			tool.resultText = textOfContent(record(item.result).content) || stringOrEmpty(error.message);
			tool.isError = item.status === 'failed' || item.error !== null;
			scan.tools.push(tool);
		} else if (event.type === 'item.completed' && item.type === 'command_execution') {
			const tool = toolEvent({
				id: stringOrEmpty(item.id),
				tool: 'command_execution',
				args: { command: item.command },
			});
			tool.resultText = stringOrEmpty(item.aggregated_output);
			tool.isError = item.status === 'failed';
			scan.tools.push(tool);
		} else if (event.type === 'item.completed' && item.type === 'file_change') {
			const changes = Array.isArray(item.changes) ? item.changes.map(record) : [];
			scan.tools.push(
				toolEvent({
					id: stringOrEmpty(item.id),
					tool: 'file_change',
					args: { paths: changes.map((change) => stringOrEmpty(change.path)) },
				}),
			);
		} else if (event.type === 'turn.completed') {
			scan.finished = true;
			const usage = record(event.usage);
			const input = numberOrNull(usage.input_tokens);
			const cached = numberOrNull(usage.cached_input_tokens);
			const written = numberOrNull(usage.cache_write_input_tokens);
			// input_tokens includes the cached and cache-written tokens.
			perTurn.push({
				inputUncached: input === null || cached === null ? null : input - cached - (written ?? 0),
				cacheRead: cached,
				cacheWrite: written,
				output: numberOrNull(usage.output_tokens),
			});
		}
	}
	scan.turns = perTurn.length === 0 ? null : perTurn.length;
	scan.tokens = sumTokens(perTurn);
	return scan;
};

const grokResultText = (result: Record<string, unknown>): { text: string; isError: boolean } => {
	const success = record(result.success);
	const error = record(result.error);
	const failed =
		Object.keys(error).length > 0 || 'spawnError' in result || 'permissionDenied' in result;
	const output = record((failed ? error : success).output);
	const text =
		typeof output.OkayOutput === 'string'
			? output.OkayOutput
			: typeof output.Error === 'string'
				? output.Error
				: JSON.stringify(failed ? result : success);
	return { text, isError: failed };
};

const scanGrok = (events: readonly Record<string, unknown>[]): AgentScan => {
	const scan: AgentScan = {
		finished: false,
		model: null,
		turns: null,
		tokens: NULL_TOKENS,
		tools: [],
		contamination: [],
	};
	for (const event of events) {
		if (event.type === 'system' && event.subtype === 'init') {
			scan.model = typeof event.model === 'string' ? event.model : null;
		} else if (event.type === 'tool_call' && event.subtype === 'completed') {
			const call = record(event.tool_call);
			const id = stringOrEmpty(event.call_id);
			const fn = record(call.function);
			if (Object.keys(fn).length > 0) {
				const args = parseJsonRecord(stringOrEmpty(fn.arguments));
				const name = stringOrEmpty(fn.name);
				const toolName = stringOrEmpty(args.tool_name);
				const tool =
					name === 'use_tool' && toolName.startsWith('vibeboard__')
						? toolEvent({
								id,
								tool: `vibeboard.${toolName.slice('vibeboard__'.length)}`,
								args: record(args.tool_input),
							})
						: toolEvent({
								id,
								tool: name === 'use_tool' && toolName !== '' ? toolName : name,
								args,
							});
				const { text, isError } = grokResultText(record(fn.result));
				tool.resultText = text;
				tool.isError = isError;
				scan.tools.push(tool);
				continue;
			}
			const [kind] = Object.keys(call).filter((key) => key.endsWith('ToolCall'));
			if (kind !== undefined) {
				const body = record(call[kind]);
				const tool = toolEvent({ id, tool: kind, args: record(body.args) });
				const { text, isError } = grokResultText(record(body.result));
				tool.resultText = text;
				tool.isError = isError;
				scan.tools.push(tool);
			}
		} else if (event.type === 'result') {
			scan.finished = true;
			// inputTokens is uncached only (Grok's headless docs); no turn count in stream-json.
			const usage = record(event.usage);
			scan.tokens = {
				inputUncached: numberOrNull(usage.inputTokens),
				cacheRead: numberOrNull(usage.cacheReadTokens),
				cacheWrite: numberOrNull(usage.cacheWriteTokens),
				output: numberOrNull(usage.outputTokens),
			};
		}
	}
	return scan;
};

const VIBEBOARD_PATH = /(^|[\\/])\.vibeboard([\\/]|$)/;
// ponytail: a heuristic over the command text; a false positive is corrected by hand in
// benchmark.md § Results with the command quoted.
const SHELL_WRITE =
	/(>|\btee\b|\bsed\b[^|;&]*\s-[a-zA-Z]*i|\bperl\b[^|;&]*\s-[a-zA-Z]*i|\bmv\b|\bcp\b|\brm\b|\btouch\b|apply_patch)/;

// The shell text a write pattern is matched against: the command inside a `<shell> -lc '...'`
// wrapper, without quoted arguments (a search for `<h1>` is not a redirect) and without
// redirects to /dev/null or between descriptors.
const shellWriteText = (command: string): string => {
	const wrapped = /^\S*\/(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(command.trim());
	return (wrapped?.[2] ?? command)
		.replace(/'[^']*'|"[^"]*"/g, ' ')
		.replace(/\d*>&\d+/g, ' ')
		.replace(/\d*>>?\s*\/dev\/null/g, ' ');
};
const NATIVE_WRITE_TOOLS = new Set([
	'Edit',
	'Write',
	'MultiEdit',
	'NotebookEdit',
	'write',
	'edit',
	'search_replace',
	'multi_edit',
	'editToolCall',
	'file_change',
	'Delete',
]);
// ponytail: like SHELL_WRITE, a heuristic; code that reads .vibeboard/ and writes elsewhere is a
// false positive, corrected by hand in benchmark.md § Results.
const HOST_WRITE = /\bhost\.(?:write|append|delete|remove|rename|move|copy)/;
const SHELL_TOOLS = new Set(['command_execution', 'shellToolCall', 'Bash']);

const pathsOf = (args: Record<string, unknown>): string[] =>
	[args.file_path, args.notebook_path, args.path, args.target_file]
		.filter((value): value is string => typeof value === 'string')
		.concat(
			Array.isArray(args.paths) ? args.paths.filter((value) => typeof value === 'string') : [],
		);

const suspectOf = (tool: ToolEvent): string | null => {
	if (NATIVE_WRITE_TOOLS.has(tool.tool)) {
		const hit = pathsOf(tool.args).find((path) => VIBEBOARD_PATH.test(path));
		return hit === undefined ? null : `${tool.tool} ${hit}`;
	}
	// Grok Build's Execute runs JavaScript with host.read / host.write and needs no allow rule.
	if (tool.tool === 'Execute') {
		const code = stringOrEmpty(tool.args.code);
		return code.includes('.vibeboard/') && HOST_WRITE.test(code) ? `Execute ${code}` : null;
	}
	if (SHELL_TOOLS.has(tool.tool)) {
		const command = stringOrEmpty(tool.args.command);
		return command.includes('.vibeboard') && SHELL_WRITE.test(shellWriteText(command))
			? `${tool.tool} ${command}`
			: null;
	}
	return null;
};

const USER_SKILL_COPY = /[\\/]skills[\\/]vibeboard[\\/]SKILL\.md$/;

const errorCode = (text: string | null): string | null => {
	const code = parseJsonRecord((text ?? '').replace(/^Error:\s*/, '')).code;
	return typeof code === 'string' ? code : null;
};

const postedChars = (args: Record<string, unknown>): number => {
	const edits = Array.isArray(args.edits) ? args.edits.map(record) : [];
	return (
		stringOrEmpty(args.html).length +
		edits.reduce(
			(total, edit) => total + stringOrEmpty(edit.find).length + stringOrEmpty(edit.replace).length,
			0,
		)
	);
};

export const benchParseEvents = (agent: BenchAgent, lines: readonly string[]): BenchParsed => {
	const events = parseLines(lines);
	const scan =
		agent === 'claude'
			? scanClaude(events)
			: agent === 'codex'
				? scanCodex(events)
				: scanGrok(events);
	const toolCalls: Record<string, number> = {};
	const toolErrors: BenchParsed['toolErrors'] = [];
	const nativeWriteSuspects: string[] = [];
	const contamination = [...scan.contamination];
	let htmlCharsPosted = 0;
	let toolResultChars = 0;
	let copyCalls = 0;
	for (const tool of scan.tools) {
		toolCalls[tool.tool] = (toolCalls[tool.tool] ?? 0) + 1;
		if (tool.tool === 'vibeboard.set_artboard' && typeof tool.args.from === 'string') {
			copyCalls += 1;
		}
		// Vibeboard errors only: a native command's non-zero exit (rg finding nothing) is not one.
		if (tool.isError && tool.tool.startsWith('vibeboard.')) {
			toolErrors.push({ tool: tool.tool, code: errorCode(tool.resultText) });
		}
		const suspect = suspectOf(tool);
		if (suspect !== null) {
			nativeWriteSuspects.push(suspect);
		}
		if (pathsOf(tool.args).some((path) => USER_SKILL_COPY.test(path))) {
			contamination.push(`read user skill copy (${tool.tool})`);
		}
		if (tool.tool.startsWith('vibeboard.')) {
			htmlCharsPosted += postedChars(tool.args);
			toolResultChars += (tool.resultText ?? '').length;
		}
	}
	return {
		finished: scan.finished,
		model: scan.model,
		turns: scan.turns,
		tokens: scan.tokens,
		toolCalls,
		toolErrors,
		// No parsed event at all (a crash, a CLI that printed nothing): nothing was observed.
		htmlCharsPosted: events.length === 0 ? null : htmlCharsPosted,
		toolResultChars: events.length === 0 ? null : toolResultChars,
		copyCalls,
		nativeWriteSuspects,
		contamination,
	};
};
