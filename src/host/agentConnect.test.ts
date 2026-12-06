import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import { DiskError } from '../disk/errors';
import { VIBEBOARD_WORKSPACE_ROOT_ENV } from '../mcp/mcpIdentity';
import {
	type ConnectAgent,
	AGENT_SPECS,
	NO_TRUSTED_FOLDER_MESSAGE,
	SERVER_MISSING_MESSAGE,
	UNSAFE_PATH_MESSAGE,
	configReadFailedLine,
	configReadFailedMessage,
	connectRefusal,
	copySetupText,
	createReadCache,
	findOnPath,
	isNewerVersion,
	readFailureReason,
	stableServerPath,
	terminalPathArg,
} from './agentConnect';

const HOME = '/home/u';
const AGENTS = Object.keys(AGENT_SPECS) as ConnectAgent[];
const NEW_AGENTS: ConnectAgent[] = ['gemini', 'copilot', 'qwen', 'opencode', 'grok'];
// Only OpenCode asks; a file that exists is a test input there.
const configPath =
	(agent: ConnectAgent) =>
	({ env, existing = [] }: { env: NodeJS.Dict<string>; existing?: string[] }) =>
		AGENT_SPECS[agent].configPath({
			env,
			home: HOME,
			exists: async (filePath) => existing.includes(filePath),
		});
const connectCommand = ({
	agent,
	...args
}: Parameters<typeof AGENT_SPECS.claude.command>[0] & { agent: ConnectAgent }) =>
	AGENT_SPECS[agent].command(args);

test('isNewerVersion compares numerically and trims; anything unparsable is not newer', () => {
	assert.equal(isNewerVersion({ installed: '0.5.1', bundled: '0.5.0' }), true);
	assert.equal(isNewerVersion({ installed: '0.5.0', bundled: '0.5.0' }), false);
	assert.equal(isNewerVersion({ installed: '0.4.9', bundled: '0.5.0' }), false);
	assert.equal(isNewerVersion({ installed: '0.10.0', bundled: '0.9.0' }), true);
	assert.equal(isNewerVersion({ installed: '0.5.1\n', bundled: '0.5.0' }), true);
	for (const installed of [undefined, '', 'garbage', '0.6.0-beta.1']) {
		assert.equal(isNewerVersion({ installed, bundled: '0.5.0' }), false, String(installed));
	}
	assert.equal(isNewerVersion({ installed: '0.5.1', bundled: 'dev' }), false);
});

test('stableServerPath', () => {
	assert.equal(stableServerPath('/home/u'), join('/home/u', '.vibeboard/server/dist/mcp.cjs'));
});

test('readFailureReason never returns a message; configReadFailedLine', () => {
	assert.equal(readFailureReason({ code: 'EACCES' }), 'EACCES');
	assert.equal(
		readFailureReason(new DiskError({ cause: Object.assign(new Error('x'), { code: 'EACCES' }) })),
		'EACCES',
	);
	assert.equal(readFailureReason(new DiskError()), 'DISK_ERROR');
	assert.equal(readFailureReason(new SyntaxError('quotes the file')), 'SyntaxError');
	assert.equal(readFailureReason('text'), 'unknown');
	assert.equal(
		configReadFailedLine({ agent: 'claude', reason: 'EACCES' }),
		'agentConnect.read: the Claude Code config could not be read (EACCES).',
	);
	assert.equal(
		configReadFailedLine({ agent: 'codex', reason: 'invalid JSON' }),
		'agentConnect.read: the Codex config could not be read (invalid JSON).',
	);
});

test('configReadFailedLine and connectRefusal name each new agent', () => {
	const labels = ['Gemini CLI', 'Copilot CLI', 'Qwen Code', 'OpenCode', 'Grok Build CLI'];
	for (const [index, agent] of NEW_AGENTS.entries()) {
		const label = labels[index];
		assert.equal(
			configReadFailedLine({ agent, reason: 'invalid JSON' }),
			`agentConnect.read: the ${label} config could not be read (invalid JSON).`,
		);
		assert.equal(
			connectRefusal({
				agent,
				hasTrustedFolder: true,
				pathArg: "'/p'",
				serverExists: true,
				configReadFailed: true,
			}),
			`Vibeboard could not read the ${label} config. Check the Output panel: Vibeboard.`,
		);
	}
});

test('terminalPathArg quotes, and refuses quotes and control characters', () => {
	assert.equal(terminalPathArg('/home/u/x'), "'/home/u/x'");
	for (const unsafe of ["/home/o'neil", '/home/o\u2019neil', '/home/u\nrm']) {
		assert.equal(terminalPathArg(unsafe), undefined, unsafe);
	}
});

test('connectCommand: Claude removes each listed scope then adds; Codex replaces unless none', () => {
	const pathArg = "'/p'";
	assert.equal(
		connectCommand({ agent: 'claude', status: 'none', scopes: [], pathArg }),
		"claude mcp add --scope user vibeboard node '/p'",
	);
	for (const status of ['stale', 'current'] as const) {
		assert.equal(
			connectCommand({ agent: 'claude', status, scopes: ['local', 'user'], pathArg }),
			"claude mcp remove --scope local vibeboard; claude mcp remove --scope user vibeboard; claude mcp add --scope user vibeboard node '/p'",
		);
	}
	assert.equal(
		connectCommand({ agent: 'claude', status: 'stale', scopes: ['local'], pathArg }),
		"claude mcp remove --scope local vibeboard; claude mcp add --scope user vibeboard node '/p'",
	);
	assert.equal(
		connectCommand({ agent: 'claude', status: 'stale', scopes: ['user'], pathArg }),
		"claude mcp remove --scope user vibeboard; claude mcp add --scope user vibeboard node '/p'",
	);
	assert.equal(
		connectCommand({ agent: 'codex', status: 'none', scopes: [], pathArg }),
		"codex mcp add vibeboard node '/p'",
	);
	for (const status of ['stale', 'current'] as const) {
		assert.equal(
			connectCommand({ agent: 'codex', status, scopes: [], pathArg }),
			"codex mcp remove vibeboard; codex mcp add vibeboard node '/p'",
		);
	}
});

test('new agents: the Step 1 strings; remove first unless none; OpenCode adds alone (D8)', () => {
	const pathArg = "'/p'";
	const commands: Record<string, { add: string; remove?: string }> = {
		gemini: {
			add: "gemini mcp add --scope user vibeboard node '/p'",
			remove: 'gemini mcp remove --scope user vibeboard',
		},
		copilot: { add: "copilot mcp add vibeboard node '/p'", remove: 'copilot mcp remove vibeboard' },
		qwen: {
			add: "qwen mcp add --scope user vibeboard node '/p'",
			remove: 'qwen mcp remove --scope user vibeboard',
		},
		opencode: { add: "opencode mcp add vibeboard '--' node '/p'" },
		grok: {
			add: "grok mcp add vibeboard node '/p'",
			remove: 'grok mcp remove --scope user vibeboard',
		},
	};
	for (const agent of NEW_AGENTS) {
		const { add, remove } = commands[agent] ?? { add: '' };
		assert.equal(connectCommand({ agent, status: 'none', scopes: [], pathArg }), add, agent);
		for (const status of ['stale', 'current'] as const) {
			assert.equal(
				connectCommand({ agent, status, scopes: [], pathArg }),
				remove === undefined ? add : `${remove}; ${add}`,
				`${agent} ${status}`,
			);
		}
	}
});

test('connectRefusal returns the first failure in order', () => {
	const expected = [
		NO_TRUSTED_FOLDER_MESSAGE,
		UNSAFE_PATH_MESSAGE,
		SERVER_MISSING_MESSAGE,
		configReadFailedMessage('codex'),
	];
	for (let mask = 0; mask < 16; mask += 1) {
		const failures = [0, 1, 2, 3].map((bit) => (mask & (1 << bit)) !== 0);
		const refusal = connectRefusal({
			agent: 'codex',
			hasTrustedFolder: !failures[0],
			pathArg: failures[1] ? undefined : "'/p'",
			serverExists: !failures[2],
			configReadFailed: failures[3] === true,
		});
		const first = failures.indexOf(true);
		assert.equal(refusal, first === -1 ? undefined : expected[first], String(mask));
	}
});

test('copySetupText is JSON with the server and folder', () => {
	const parsed = JSON.parse(copySetupText({ serverPath: '/s/mcp.cjs', folder: '/w' })) as {
		mcpServers: { vibeboard: { command: string; args: string[]; env: Record<string, string> } };
	};
	assert.deepEqual(parsed.mcpServers.vibeboard, {
		command: 'node',
		args: ['/s/mcp.cjs'],
		env: { [VIBEBOARD_WORKSPACE_ROOT_ENV]: '/w' },
	});
});

test('config paths honor their env override; an empty value counts as unset', async () => {
	const cases: [ConnectAgent, string, string, string][] = [
		['claude', 'CLAUDE_CONFIG_DIR', join(HOME, '.claude.json'), join('/e', '.claude.json')],
		['codex', 'CODEX_HOME', join(HOME, '.codex', 'config.toml'), join('/e', 'config.toml')],
		[
			'gemini',
			'GEMINI_CLI_HOME',
			join(HOME, '.gemini', 'settings.json'),
			join('/e', '.gemini', 'settings.json'),
		],
		[
			'copilot',
			'COPILOT_HOME',
			join(HOME, '.copilot', 'mcp-config.json'),
			join('/e', 'mcp-config.json'),
		],
		['qwen', 'QWEN_HOME', join(HOME, '.qwen', 'settings.json'), join('/e', 'settings.json')],
		[
			'opencode',
			'XDG_CONFIG_HOME',
			join(HOME, '.config', 'opencode', 'opencode.jsonc'),
			join('/e', 'opencode', 'opencode.jsonc'),
		],
		['grok', 'GROK_HOME', join(HOME, '.grok', 'config.toml'), join('/e', 'config.toml')],
	];
	for (const [agent, envName, fallback, overridden] of cases) {
		assert.equal(await configPath(agent)({ env: {} }), fallback, agent);
		assert.equal(await configPath(agent)({ env: { [envName]: '' } }), fallback, agent);
		assert.equal(await configPath(agent)({ env: { [envName]: '/e' } }), overridden, agent);
	}
});

test('OpenCode reads opencode.json when it exists, else opencode.jsonc (D6)', async () => {
	const folder = join(HOME, '.config', 'opencode');
	const json = join(folder, 'opencode.json');
	assert.equal(await configPath('opencode')({ env: {}, existing: [json] }), json);
	assert.equal(
		await configPath('opencode')({ env: {}, existing: [join(folder, 'opencode.jsonc')] }),
		join(folder, 'opencode.jsonc'),
	);
	assert.equal(
		await configPath('opencode')({ env: { XDG_CONFIG_HOME: '/x' }, existing: [json] }),
		join('/x', 'opencode', 'opencode.jsonc'),
	);
});

type Manifest = {
	contributes: {
		commands: { command: string; title: string; category: string }[];
		viewsWelcome: { view: string; when?: string; contents: string }[];
	};
};

test('AGENT_SPECS matches package.json: command, Connect / Reconnect / set-up lines, order', () => {
	const manifest = JSON.parse(
		readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
	) as Manifest;
	const welcome = manifest.contributes.viewsWelcome.filter(({ view }) => view === 'vibeboard.home');
	const indexOf = (when: string, contents: string): number =>
		welcome.findIndex((line) => line.when === when && line.contents === contents);
	const trusted = 'workspaceFolderCount > 0 && isWorkspaceTrusted && ';
	let previous = -1;
	for (const agent of AGENTS) {
		const { label, commandId, entryContextKey, cliContextKey, terminalName } = AGENT_SPECS[agent];
		assert.equal(terminalName, `Vibeboard: Connect ${label}`);
		assert.ok(
			manifest.contributes.commands.some(
				({ command, title, category }) =>
					command === commandId && title === `Connect ${label}` && category === 'Vibeboard',
			),
			commandId,
		);
		const connect = indexOf(
			`${trusted}${entryContextKey} == none && ${cliContextKey} == found`,
			`${label} found.\n[Connect ${label}](command:${commandId})`,
		);
		const reconnect = indexOf(
			`${trusted}${entryContextKey} == stale`,
			`${label}: the Vibeboard entry is out of date.\n[Reconnect ${label}](command:${commandId})`,
		);
		const setUp = indexOf(
			`${trusted}${entryContextKey} == current`,
			`${label}: set up for Vibeboard.`,
		);
		for (const index of [connect, reconnect, setUp]) {
			assert.ok(index > previous, `${agent}: missing or out of order`);
		}
		previous = Math.max(connect, reconnect, setUp);
		const notFound = welcome.filter(({ when }) => when?.includes(`${cliContextKey} == missing`));
		assert.equal(notFound.length, NEW_AGENTS.includes(agent) ? 0 : 1, agent);
	}
	assert.ok(previous < welcome.findIndex(({ contents }) => contents.startsWith('Other agents:')));
});

const recorder = (runnable: readonly string[]) => {
	const calls: string[] = [];
	return {
		calls,
		isRunnable: async (filePath: string) => {
			calls.push(filePath);
			return runnable.includes(filePath);
		},
	};
};

test('findOnPath on POSIX skips empty and relative entries and stops at the first hit', async () => {
	const hit = recorder(['/b/claude']);
	assert.equal(
		await findOnPath({
			name: 'claude',
			pathEnv: '/a:/b:/c',
			pathExt: undefined,
			platform: 'darwin',
			...hit,
		}),
		true,
	);
	assert.deepEqual(hit.calls, ['/a/claude', '/b/claude']);
	assert.equal(
		await findOnPath({
			name: 'claude',
			pathEnv: '/a:/b',
			pathExt: undefined,
			platform: 'linux',
			...recorder([]),
		}),
		false,
	);
	const skip = recorder(['/b/claude']);
	assert.equal(
		await findOnPath({
			name: 'claude',
			pathEnv: ':relative/bin::/b',
			pathExt: undefined,
			platform: 'linux',
			...skip,
		}),
		true,
	);
	assert.deepEqual(skip.calls, ['/b/claude']);
});

test('findOnPath on Windows tries only PATHEXT names', async () => {
	const args = { name: 'codex' as const, pathEnv: 'C:\\a;C:\\b', platform: 'win32' as const };
	assert.equal(
		await findOnPath({ ...args, pathExt: '.EXE;.CMD', ...recorder(['C:\\b\\codex.CMD']) }),
		true,
	);
	assert.equal(
		await findOnPath({ ...args, pathExt: '.EXE;.CMD', ...recorder(['C:\\b\\codex']) }),
		false,
	);
	for (const pathExt of [undefined, '']) {
		const fallback = recorder([]);
		await findOnPath({ ...args, pathExt, ...fallback });
		assert.equal(fallback.calls[0], 'C:\\a\\codex.COM');
		assert.equal(fallback.calls.length, 8);
	}
});

test('createReadCache reuses a read while its key holds, per agent, and never keeps a failure', async () => {
	const cache = createReadCache();
	let calls = 0;
	const read = (result: { status: 'current' } | { failed: string }) => async () => {
		calls += 1;
		return result;
	};
	assert.deepEqual(await cache({ agent: 'claude', key: 'a', read: read({ status: 'current' }) }), {
		status: 'current',
	});
	await cache({ agent: 'claude', key: 'a', read: read({ status: 'current' }) });
	assert.equal(calls, 1);
	await cache({ agent: 'codex', key: 'a', read: read({ status: 'current' }) });
	await cache({ agent: 'claude', key: 'b', read: read({ status: 'current' }) });
	assert.equal(calls, 3);
	await cache({ agent: 'claude', key: 'c', read: read({ failed: 'empty file' }) });
	await cache({ agent: 'claude', key: 'c', read: read({ failed: 'empty file' }) });
	assert.equal(calls, 5);
});
