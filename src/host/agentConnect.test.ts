import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import { DiskError } from '../disk/errors';
import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from '../mcp/mcpIdentity';
import {
	NO_TRUSTED_FOLDER_MESSAGE,
	SERVER_MISSING_MESSAGE,
	UNSAFE_PATH_MESSAGE,
	claudeConfigPath,
	claudeEntryFromText,
	codexConfigPath,
	codexEntryFromText,
	configReadFailedLine,
	configReadFailedMessage,
	connectCommand,
	connectRefusal,
	copySetupText,
	createReadCache,
	findOnPath,
	findProjectRoot,
	isNewerVersion,
	projectKey,
	readFailureReason,
	stableServerPath,
	terminalPathArg,
} from './agentConnect';

const HOME = '/home/u';
const STABLE = stableServerPath(HOME);
const VERSIONED = '/home/u/.cursor/extensions/bombic.vibeboard-0.5.0/dist/mcp.js';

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

const entry = (args: unknown, extra: Record<string, unknown> = {}) => ({
	type: 'stdio',
	command: 'node',
	args,
	env: {},
	...extra,
});

// Either read shape, so a test can reach `.status` directly.
type ReadView = { status?: string; scopes?: string[]; failed?: string };

const claude = (config: unknown, projectRoot = '/work/app', home = HOME): ReadView =>
	claudeEntryFromText({ text: JSON.stringify(config), projectRoot, home });

test('Claude: no file or a non-record root is none; empty or invalid JSON fails', () => {
	assert.deepEqual(claudeEntryFromText({ text: undefined, projectRoot: '/w', home: HOME }), {
		status: 'none',
		scopes: [],
	});
	for (const text of ['{}', 'null', '[]']) {
		assert.deepEqual(claudeEntryFromText({ text, projectRoot: '/w', home: HOME }), {
			status: 'none',
			scopes: [],
		});
	}
	assert.deepEqual(claudeEntryFromText({ text: ' \n', projectRoot: '/w', home: HOME }), {
		failed: 'empty file',
	});
	assert.deepEqual(claudeEntryFromText({ text: '{"a":', projectRoot: '/w', home: HOME }), {
		failed: 'invalid JSON',
	});
});

test('Claude user entry: the add shape is current; versioned path or folder env is stale', () => {
	assert.deepEqual(claude({ mcpServers: { vibeboard: entry([STABLE]) } }), {
		status: 'current',
		scopes: ['user'],
	});
	assert.deepEqual(claude({ mcpServers: { vibeboard: entry([VERSIONED]) } }), {
		status: 'stale',
		scopes: ['user'],
	});
	for (const envName of [VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV]) {
		assert.equal(
			claude({ mcpServers: { vibeboard: entry([STABLE], { env: { [envName]: '/work/app' } }) } })
				.status,
			'stale',
			envName,
		);
	}
});

test('Claude: the local entry decides and both scopes are listed', () => {
	const readmeEra = entry([VERSIONED], { env: { [VIBEBOARD_WORKSPACE_ROOT_ENV]: '/work/app' } });
	assert.deepEqual(
		claude({
			mcpServers: { vibeboard: entry([STABLE]) },
			projects: { '/work/app': { mcpServers: { vibeboard: readmeEra } } },
		}),
		{ status: 'stale', scopes: ['local', 'user'] },
	);
	assert.deepEqual(
		claude({
			mcpServers: { vibeboard: entry([VERSIONED]) },
			projects: { '/work/app': { mcpServers: { vibeboard: entry([STABLE]) } } },
		}),
		{ status: 'current', scopes: ['local', 'user'] },
	);
});

test('Claude: only the project root key counts, never a subfolder, sibling or other folder', () => {
	const local = (key: string) => ({
		projects: { [key]: { mcpServers: { vibeboard: entry([STABLE]) } } },
	});
	assert.deepEqual(claude(local('/other')), { status: 'none', scopes: [] });
	assert.deepEqual(claude(local('/work/app/sub')), { status: 'none', scopes: [] });
	assert.deepEqual(claude(local('/work/app2')), { status: 'none', scopes: [] });
	assert.deepEqual(claude(local('/work/app')), { status: 'current', scopes: ['local'] });
	assert.equal(claude(local('C:\\work\\app'), 'c:\\work\\app').status, 'current');
	assert.equal(claude(local('C:/work/app'), 'c:\\work\\app').status, 'current');
});

test('Claude: a malformed unrelated project never hides the entry', () => {
	for (const other of [{ mcpServers: null }, 'text']) {
		assert.deepEqual(
			claude({
				mcpServers: { vibeboard: entry([STABLE]) },
				projects: { '/other': other, '/work/app': { mcpServers: { vibeboard: entry([STABLE]) } } },
			}),
			{ status: 'current', scopes: ['local', 'user'] },
		);
	}
});

test('Claude: a wrong-shaped entry is stale; Windows slashes match, a literal ~ does not', () => {
	assert.equal(claude({ mcpServers: { vibeboard: entry(STABLE) } }).status, 'stale');
	assert.equal(claude({ mcpServers: { vibeboard: entry([STABLE, 'extra']) } }).status, 'stale');
	assert.equal(
		claude({ mcpServers: { vibeboard: { type: 'http', command: 'node', args: [STABLE] } } }).status,
		'stale',
	);
	const windowsHome = 'C:\\Users\\u';
	assert.equal(
		claude(
			{ mcpServers: { vibeboard: entry(['c:/Users/u/.vibeboard/server/dist/mcp.cjs']) } },
			'/w',
			windowsHome,
		).status,
		'current',
	);
	assert.equal(
		claude(
			{ mcpServers: { vibeboard: entry(['~/.vibeboard/server/dist/mcp.cjs']) } },
			'/w',
			windowsHome,
		).status,
		'stale',
	);
});

const fakeTree = (files: Record<string, string>) => ({
	entryKind: async (filePath: string) => {
		const value = files[filePath];
		if (value === undefined) {
			return 'missing' as const;
		}
		return value === 'dir' ? ('other' as const) : ('file' as const);
	},
	readText: async (filePath: string) => {
		const value = files[filePath];
		return value === undefined || value === 'dir' ? undefined : value;
	},
});

test('findProjectRoot follows Claude Code keying', async () => {
	const root = (folder: string, files: Record<string, string>) =>
		findProjectRoot({ folder, ...fakeTree(files) });
	assert.equal(await root('/w/app', { '/w/app/.git': 'dir' }), '/w/app');
	assert.equal(await root('/w/app/sub', { '/w/app/.git': 'dir' }), '/w/app');
	assert.equal(await root('/w/app', {}), '/w/app');
	assert.equal(
		await root('/wt', {
			'/wt/.git': 'gitdir: /main/.git/worktrees/wt\n',
			'/main/.git/worktrees/wt/commondir': '../..\n',
		}),
		'/main',
	);
	assert.equal(
		await root('/wt', {
			'/wt/.git': 'gitdir: /x/repo.git/worktrees/wt',
			'/x/repo.git/worktrees/wt/commondir': '../..',
		}),
		'/x/repo.git',
	);
	assert.equal(
		await root('/w/wt/sub', {
			'/w/wt/.git': 'gitdir: ../main/.git/worktrees/wt',
			'/w/main/.git/worktrees/wt/commondir': '../..',
		}),
		'/w/main',
	);
	assert.equal(await root('/w/sm', { '/w/sm/.git': 'gitdir: /w/.git/modules/sm' }), '/w/sm');
	assert.equal(await root('/w/odd', { '/w/odd/.git': 'not a gitdir line' }), '/w/odd');
	await assert.rejects(
		findProjectRoot({
			folder: '/w',
			entryKind: async () => {
				throw new Error('EACCES');
			},
			readText: async () => undefined,
		}),
	);
});

const codex = (text: string | undefined, home = HOME): string | undefined => {
	const read: ReadView = codexEntryFromText({ text, home });
	return read.status;
};

test('Codex: none, current, stale', () => {
	assert.equal(codex(undefined), 'none');
	assert.equal(codex(''), 'none');
	assert.equal(
		codex(`[mcp_servers.vibeboard]\ncommand = "node"\nargs = ["${STABLE}"]\n`),
		'current',
	);
	assert.equal(
		codex(`[mcp_servers.vibeboard]\ncommand = "node"\nargs = ["${VERSIONED}"]\n`),
		'stale',
	);
	assert.equal(
		codex(
			`[mcp_servers.vibeboard]\nargs = ["${STABLE}"]\n[mcp_servers.vibeboard.env]\n${VIBEBOARD_WORKSPACE_ROOT_ENV} = "/w"\n`,
		),
		'stale',
	);
	assert.equal(
		codex(
			`[mcp_servers.vibeboard]\nargs = ["${VERSIONED}"]\n[mcp_servers.other]\nargs = ["${STABLE}"]\n`,
		),
		'stale',
	);
	assert.equal(codex(`[mcp_servers.vibeboard]\nargs = [\n  "${STABLE}",\n]\n`), 'current');
});

test('Codex: Windows paths in either quote style; quoted header with a comment; commented header', () => {
	const windowsHome = 'C:\\Users\\u';
	assert.equal(
		codex(
			'[mcp_servers.vibeboard]\nargs = ["C:\\\\Users\\\\u\\\\.vibeboard\\\\server\\\\dist\\\\mcp.cjs"]\n',
			windowsHome,
		),
		'current',
	);
	assert.equal(
		codex(
			"[mcp_servers.vibeboard]\nargs = ['C:/Users/u/.vibeboard/server/dist/mcp.cjs']\n",
			windowsHome,
		),
		'current',
	);
	assert.equal(codex(`[mcp_servers."vibeboard"]  # mine\nargs = ["${STABLE}"]\n`), 'current');
	assert.equal(codex(`# [mcp_servers.vibeboard]\n# args = ["${STABLE}"]\n`), 'none');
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

test('config paths honor the env; an empty value counts as unset', () => {
	assert.equal(claudeConfigPath({ env: {}, home: HOME }), join(HOME, '.claude.json'));
	assert.equal(
		claudeConfigPath({ env: { CLAUDE_CONFIG_DIR: '' }, home: HOME }),
		join(HOME, '.claude.json'),
	);
	assert.equal(
		claudeConfigPath({ env: { CLAUDE_CONFIG_DIR: '/c' }, home: HOME }),
		join('/c', '.claude.json'),
	);
	assert.equal(codexConfigPath({ env: {}, home: HOME }), join(HOME, '.codex', 'config.toml'));
	assert.equal(
		codexConfigPath({ env: { CODEX_HOME: '' }, home: HOME }),
		join(HOME, '.codex', 'config.toml'),
	);
	assert.equal(
		codexConfigPath({ env: { CODEX_HOME: '/x' }, home: HOME }),
		join('/x', 'config.toml'),
	);
});

test('projectKey', () => {
	assert.equal(projectKey('C:\\work\\app\\'), 'C:/work/app');
	assert.equal(projectKey('c:/work/app'), 'C:/work/app');
	assert.equal(projectKey('/'), '/');
	assert.equal(projectKey('C:\\'), 'C:/');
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
