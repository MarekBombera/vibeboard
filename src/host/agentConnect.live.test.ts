import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import { access, constants, readFile, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, test } from 'vite-plus/test';

import {
	AGENT_SPECS,
	type ConnectAgent,
	findOnPath,
	stableServerPath,
	terminalPathArg,
} from './agentConnect';
import { type EntryRead, projectKey, readEntry } from './agentEntries';

// 12e Step 5 (D7): every agent's real Connect command against its real CLI, in every shell of the
// OS. Skipped unless VIBEBOARD_LIVE_AGENTS=1, so `pnpm test` and Verify never run it; the
// agent-connect workflow does.
const LIVE = process.env.VIBEBOARD_LIVE_AGENTS === '1';
const REQUIRE_ALL = process.env.VIBEBOARD_LIVE_REQUIRE_ALL === '1';
const LIVE_COMMAND_TIMEOUT_MS = 60_000;
const LIVE_TEST_TIMEOUT_MS = 180_000;
// Hooks get Vitest's 10 s default otherwise; the cleanup of ~35 temp homes can take longer on Windows.
const LIVE_HOOK_TIMEOUT_MS = 60_000;
const isWindows = process.platform === 'win32';

// A stand-in server for third-party clients (Step 1's probe), so its hand-built JSON-RPC is the
// recorded exception to rule 09. No require: the temp home has no node_modules, and the file is
// a .cjs. It logs to probe.log beside itself, since a client may not pass env through.
const PROBE_SERVER = String.raw`const { appendFileSync } = process.getBuiltinModule('node:fs');
const { join } = process.getBuiltinModule('node:path');
const log = (event, data = {}) =>
  appendFileSync(join(__dirname, 'probe.log'), JSON.stringify({ event, ...data }) + '\n');
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
log('start', { cwd: process.cwd() });
let clientRoots = false;
const onMessage = (msg) => {
  if (msg.id === 'probe-roots' && !msg.method) return log('roots-reply', { result: msg.result });
  if (msg.method === 'initialize') {
    clientRoots = Boolean(msg.params?.capabilities?.roots);
    return send({ id: msg.id, result: {
      protocolVersion: msg.params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'vibeboard-probe', version: '0.0.0' },
    } });
  }
  if (msg.method === 'notifications/initialized') {
    if (clientRoots) send({ id: 'probe-roots', method: 'roots/list' });
    return;
  }
  if (msg.id === undefined) return;
  if (msg.method === 'tools/list') return send({ id: msg.id, result: { tools: [] } });
  if (msg.method === 'ping') return send({ id: msg.id, result: {} });
  send({ id: msg.id, error: { code: -32601, message: 'Method not found' } });
};
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, end).trim();
    buffer = buffer.slice(end + 1);
    if (line) onMessage(JSON.parse(line));
  }
});
process.on('exit', () => log('exit'));
`;

type Shell = { name: string; file: string; args: (command: string) => string[] };

const posixShell = (name: string): Shell => ({
	name,
	file: name,
	args: (command) => ['-c', command],
});

const SHELLS: [Shell, Shell] = isWindows
	? [
			{
				name: 'pwsh',
				file: 'pwsh',
				args: (command) => ['-NoProfile', '-NonInteractive', '-Command', command],
			},
			{
				name: 'powershell',
				file: 'powershell.exe',
				args: (command) => [
					'-NoProfile',
					'-NonInteractive',
					'-EncodedCommand',
					Buffer.from(command, 'utf16le').toString('base64'),
				],
			},
		]
	: [posixShell('bash'), posixShell('zsh')];
const [FIRST_SHELL] = SHELLS;

type Spec = (typeof AGENT_SPECS)[keyof typeof AGENT_SPECS];
type Case = { home: string; project: string; env: Record<string, string>; pathArg: string };
type Run = {
	command: string;
	code: number | null;
	signal: string | null;
	stdout: string;
	stderr: string;
};

let root = '';

const isRunnable = async (filePath: string): Promise<boolean> =>
	access(filePath, constants.X_OK).then(
		async () => (await stat(filePath)).isFile(),
		() => false,
	);

const onPath = async (name: string): Promise<boolean> =>
	findOnPath({
		name,
		pathEnv: process.env.PATH ?? '',
		pathExt: process.env.PATHEXT,
		platform: process.platform,
		isRunnable,
	});

/** Skips a case whose shell or CLI is missing; a missing CLI fails instead under REQUIRE_ALL. */
const need = async ({
	clis,
	shell,
	skip,
}: {
	clis: Spec[];
	shell: Shell;
	skip: (note: string) => void;
}): Promise<void> => {
	if (!(await onPath(shell.name))) {
		skip(`${shell.name} is not on PATH`);
	}
	for (const spec of clis) {
		if (await onPath(spec.cliName)) {
			continue;
		}
		assert.ok(!REQUIRE_ALL, `${spec.cliName} is not on PATH (VIBEBOARD_LIVE_REQUIRE_ALL=1)`);
		skip(`${spec.cliName} is not on PATH`);
	}
};

const tempFolder = (prefix: string): string =>
	fs.realpathSync.native(fs.mkdtempSync(path.join(root, prefix)));

// The child env is an allowlist (never process.env overlaid): no CLAUDE_CONFIG_DIR, GH_TOKEN or
// GITHUB_TOKEN reaches a CLI, and every home folder it may use is in the temp home. CODEX_HOME is set
// to the temp home's `.codex`: on Windows Codex finds its home without USERPROFILE (audit F-73).
const childEnv = (home: string): Record<string, string> => {
	const inherited = [
		'PATH',
		'CI',
		...(isWindows ? ['SystemRoot', 'windir', 'ComSpec', 'PATHEXT'] : []),
	];
	const homeFolders = {
		APPDATA: path.join(home, 'AppData', 'Roaming'),
		LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
		TEMP: path.join(home, 'tmp'),
		TMP: path.join(home, 'tmp'),
		XDG_CONFIG_HOME: path.join(home, '.config'),
		XDG_DATA_HOME: path.join(home, '.local', 'share'),
		XDG_CACHE_HOME: path.join(home, '.cache'),
		XDG_STATE_HOME: path.join(home, '.local', 'state'),
		CODEX_HOME: path.join(home, '.codex'),
	};
	for (const folder of Object.values(homeFolders)) {
		fs.mkdirSync(folder, { recursive: true });
	}
	return {
		...Object.fromEntries(
			inherited.flatMap((name) => {
				const value = process.env[name];
				return value === undefined ? [] : [[name, value]];
			}),
		),
		TERM: 'dumb',
		HOME: home,
		USERPROFILE: home,
		...(isWindows ? { HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2) } : {}),
		...homeFolders,
	};
};

/** A fresh temp home and project per case, with the probe at the stable server path. */
const freshCase = (): Case => {
	const home = tempFolder('home-');
	const serverPath = stableServerPath(home);
	fs.mkdirSync(path.dirname(serverPath), { recursive: true });
	fs.writeFileSync(serverPath, PROBE_SERVER);
	const pathArg = terminalPathArg(serverPath);
	assert.ok(pathArg !== undefined, serverPath);
	return { home, project: tempFolder('project-'), env: childEnv(home), pathArg };
};

const pathExists = (filePath: string): Promise<boolean> =>
	stat(filePath).then(
		() => true,
		() => false,
	);

const configFile = async (spec: Spec, live: Case): Promise<string> =>
	spec.configPath({ env: live.env, home: live.home, exists: pathExists });

const readConfig = async (spec: Spec, live: Case): Promise<EntryRead> => {
	const file = await configFile(spec, live);
	return readEntry({
		format: spec.format,
		text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined,
		home: live.home,
		projectRoot: live.project,
	});
};

const statusOf = (read: EntryRead): string =>
	'failed' in read ? `failed (${read.failed})` : read.status;

const report = (runs: Run[]): string =>
	runs
		.map(
			(run) =>
				`$ ${run.command}\nexit ${run.code ?? run.signal}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`,
		)
		.join('\n');

// stdin closed, as a typed command in a terminal the user never answers would see no input.
const runIn = async ({
	shell,
	live,
	command,
	env = live.env,
}: {
	shell: Shell;
	live: Case;
	command: string;
	env?: Record<string, string>;
}): Promise<Run> => {
	const run = await new Promise<Run>((resolve) => {
		const child = spawn(shell.file, shell.args(command), {
			cwd: live.project,
			env,
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: LIVE_COMMAND_TIMEOUT_MS,
		});
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (chunk: Buffer) => {
			stdout += chunk.toString();
		});
		child.stderr.on('data', (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		child.on('error', (error) => {
			resolve({ command, code: null, signal: error.message, stdout, stderr });
		});
		child.on('close', (code, signal) => {
			resolve({ command, code, signal, stdout, stderr });
		});
	});
	// A kill is the timeout (or a crash): the case fails. A non-zero exit alone does not (a remove
	// of a missing entry exits 1 in Copilot and Grok); the reader decides.
	assert.equal(run.signal, null, report([run]));
	return run;
};

const assertStatus = async ({
	spec,
	live,
	expected,
	runs,
}: {
	spec: Spec;
	live: Case;
	expected: string;
	runs: Run[];
}): Promise<EntryRead> => {
	const read = await readConfig(spec, live);
	assert.equal(statusOf(read), expected, report(runs));
	return read;
};

/** L1's setup and assertions: none, the typed add, current. */
const connectFresh = async ({
	spec,
	shell,
	live,
	runs,
}: {
	spec: Spec;
	shell: Shell;
	live: Case;
	runs: Run[];
}): Promise<void> => {
	await assertStatus({ spec, live, expected: 'none', runs });
	const command = spec.command({ status: 'none', scopes: [], pathArg: live.pathArg });
	runs.push(await runIn({ shell, live, command }));
	await assertStatus({ spec, live, expected: 'current', runs });
};

type ProbeEvent = { event: string; cwd?: string; result?: { roots?: { uri: string }[] } };

// The server logs `exit` last; a client that kills it never lets it, hence the cap.
// ponytail: up to 6 s of polling per L3 case; upgrade path: have the probe log on SIGTERM too.
const probeEvents = async (live: Case): Promise<ProbeEvent[]> => {
	const logFile = path.join(path.dirname(stableServerPath(live.home)), 'probe.log');
	const read = (): ProbeEvent[] =>
		fs.existsSync(logFile)
			? fs
					.readFileSync(logFile, 'utf8')
					.split('\n')
					.filter((line) => line.length > 0)
					.map((line) => JSON.parse(line) as ProbeEvent)
			: [];
	for (
		let waited = 0;
		waited < 6000 && !read().some(({ event }) => event === 'exit');
		waited += 200
	) {
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	return read();
};

// What a leak would change, not the mtime: a running agent rewrites its own config at any time.
// Per real config: the reader's result and whether the text names this run's temp root.
const realConfigRead = async (spec: (typeof AGENT_SPECS)[ConnectAgent]): Promise<string> => {
	const home = os.homedir();
	const file = await spec.configPath({ env: process.env, home, exists: pathExists });
	// A missing file reads `none`; any other read error (EBUSY while an agent holds it) is `failed`.
	const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) =>
		error.code === 'ENOENT' ? undefined : error,
	);
	const read =
		text instanceof Error
			? { failed: String(text.code) }
			: readEntry({ format: spec.format, text, home, projectRoot: process.cwd() });
	const namesRoot = typeof text === 'string' && text.includes(path.basename(root));
	return `${file}: ${JSON.stringify(read)}, names the run root: ${namesRoot}`;
};

// A read that lands mid-write of a running agent reads `failed`: read that config once more.
const realConfigReads = async (): Promise<string[]> =>
	Promise.all(
		Object.values(AGENT_SPECS).map(async (spec) => {
			const first = await realConfigRead(spec);
			return first.includes('"failed"') ? realConfigRead(spec) : first;
		}),
	);

describe.skipIf(!LIVE)(
	'agent connect against the real CLIs',
	{ timeout: LIVE_TEST_TIMEOUT_MS },
	() => {
		let realBefore: string[] = [];

		beforeAll(async () => {
			root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'vibeboard-live-')));
			realBefore = await realConfigReads();
		}, LIVE_HOOK_TIMEOUT_MS);

		afterAll(async () => {
			try {
				// The run is safe by hand on a dev machine: no CLI touched the real configs.
				assert.deepEqual(await realConfigReads(), realBefore);
			} finally {
				// Best effort: on Windows a server a CLI left running can still hold its folder.
				await fs.promises
					.rm(root, { recursive: true, force: true, maxRetries: 5 })
					.catch(() => undefined);
			}
		}, LIVE_HOOK_TIMEOUT_MS);

		for (const [agent, spec] of Object.entries(AGENT_SPECS)) {
			describe(spec.label, () => {
				for (const shell of SHELLS) {
					test(`L1 none to current (${shell.name})`, async ({ skip }) => {
						await need({ clis: [spec], shell, skip });
						await connectFresh({ spec, shell, live: freshCase(), runs: [] });
					});

					test(`L2 stale to current (${shell.name})`, async ({ skip }) => {
						await need({ clis: [spec], shell, skip });
						const live = freshCase();
						const runs: Run[] = [];
						const stalePath = path.join(
							live.home,
							'.cursor',
							'extensions',
							'bombic.vibeboard-0.0.1',
							'dist',
							'mcp.js',
						);
						const staleArg = terminalPathArg(stalePath);
						assert.ok(staleArg !== undefined, stalePath);
						const addStale = spec.command({ status: 'none', scopes: [], pathArg: staleArg });
						runs.push(await runIn({ shell, live, command: addStale }));
						const read = await assertStatus({ spec, live, expected: 'stale', runs });
						const scopes = 'failed' in read ? [] : read.scopes;
						const reconnect = spec.command({ status: 'stale', scopes, pathArg: live.pathArg });
						runs.push(await runIn({ shell, live, command: reconnect }));
						await assertStatus({ spec, live, expected: 'current', runs });
					});
				}

				// No list command: Claude Code and Codex (12d), Copilot (its list starts no server).
				const { listCommand } = spec;
				test.skipIf(listCommand === undefined)(
					`L3 start folder (${FIRST_SHELL.name})`,
					async ({ skip }) => {
						assert.ok(listCommand !== undefined);
						await need({ clis: [spec], shell: FIRST_SHELL, skip });
						const live = freshCase();
						const runs: Run[] = [];
						await connectFresh({ spec, shell: FIRST_SHELL, live, runs });
						// An untrusted folder disables Gemini's MCP servers (Step 1).
						const env =
							agent === 'gemini' ? { ...live.env, GEMINI_CLI_TRUST_WORKSPACE: 'true' } : live.env;
						runs.push(await runIn({ shell: FIRST_SHELL, live, command: listCommand, env }));
						const events = await probeEvents(live);
						const roots = events.find(({ event }) => event === 'roots-reply')?.result?.roots;
						const folders =
							roots === undefined
								? events.flatMap(({ event, cwd }) => (event === 'start' && cwd ? [cwd] : []))
								: roots.map(({ uri }) => fileURLToPath(uri));
						assert.ok(
							folders.map(projectKey).includes(projectKey(live.project)),
							`${report(runs)}\nprobe.log: ${JSON.stringify(events)}`,
						);
					},
				);
			});
		}

		// Grok also reads ~/.claude.json (Step 1 item 8): its command must leave that file alone.
		test(`L5 Grok next to Claude Code (${FIRST_SHELL.name})`, async ({ skip }) => {
			const { claude, grok } = AGENT_SPECS;
			await need({ clis: [claude, grok], shell: FIRST_SHELL, skip });
			const live = freshCase();
			const runs: Run[] = [];
			await connectFresh({ spec: claude, shell: FIRST_SHELL, live, runs });
			const claudeFile = await configFile(claude, live);
			const claudeBefore = fs.readFileSync(claudeFile);
			await connectFresh({ spec: grok, shell: FIRST_SHELL, live, runs });
			assert.ok(fs.readFileSync(claudeFile).equals(claudeBefore), report(runs));
		});
	},
);
