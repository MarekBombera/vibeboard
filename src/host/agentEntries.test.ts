import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { test } from 'vite-plus/test';

import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from '../mcp/mcpIdentity';
import { stableServerPath } from './agentConnect';
import {
	claudeEntryFromText,
	findProjectRoot,
	mcpServersEntryFromText,
	opencodeEntryFromText,
	projectKey,
	readEntry,
	stripJsonComments,
	tomlEntryFromText,
} from './agentEntries';

const HOME = '/home/u';
const STABLE = stableServerPath(HOME);
const VERSIONED = '/home/u/.cursor/extensions/bombic.vibeboard-0.5.0/dist/mcp.js';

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
	const read: ReadView = tomlEntryFromText({ text, home });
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

test('projectKey', () => {
	assert.equal(projectKey('C:\\work\\app\\'), 'C:/work/app');
	assert.equal(projectKey('c:/work/app'), 'C:/work/app');
	assert.equal(projectKey('/'), '/');
	assert.equal(projectKey('C:\\'), 'C:/');
});

test('stripJsonComments: comments and trailing commas go, strings stay byte for byte', () => {
	const text =
		'\uFEFF// head\n{ /* a */ "url": "http://x", "s": "a // b", "q": "\\"/*\\"", "c": "x,}",\n' +
		'  "list": [1, 2, /* end */ ],\n  "o": { "k": 1, // tail\n },\n}';
	assert.deepEqual(JSON.parse(stripJsonComments(text)), {
		url: 'http://x',
		s: 'a // b',
		q: '"/*"',
		c: 'x,}',
		list: [1, 2],
		o: { k: 1 },
	});
	assert.ok(stripJsonComments(text).includes('"q": "\\"/*\\""'));
	assert.throws(() => JSON.parse(stripJsonComments('{"a": 1 /* open')));
	assert.throws(() => JSON.parse(stripJsonComments('{"a": 1/**/2}')));
	assert.throws(() => JSON.parse(stripJsonComments('{"a": 1,, }')));
	assert.throws(() => JSON.parse(stripJsonComments("{'a': 1}")));
});

test('stripJsonComments: a comma before a comment holding a bracket stays; a slash banner is linear (F-82)', () => {
	assert.deepEqual(JSON.parse(stripJsonComments('{ "a": 1, // see [docs] }\n "b": 2 }')), {
		a: 1,
		b: 2,
	});
	const banner = `{ "a": 1,\n${'/'.repeat(5000)}\n "b": 2 }`;
	const started = performance.now();
	assert.deepEqual(JSON.parse(stripJsonComments(banner)), { a: 1, b: 2 });
	// Loose on purpose: linear takes milliseconds, the old regex hung past 30 s.
	assert.ok(performance.now() - started < 5000);
});

// Sized so a quadratic regression takes tens of seconds; linear takes milliseconds.
test('stripJsonComments: an unterminated string or block comment stays broken, in linear time (F-84)', () => {
	const started = performance.now();
	assert.throws(() => JSON.parse(stripJsonComments(`{ "a": "${'\\"'.repeat(160_000)}`)));
	assert.throws(() => JSON.parse(stripJsonComments(`{ "a": 1 } /*${' /* x'.repeat(160_000)}`)));
	assert.throws(() => JSON.parse(stripJsonComments('{ "a": 1 } /*/')));
	assert.ok(performance.now() - started < 5000);
});

test('stripJsonComments: any JSON value survives, with or without comments (F-87)', () => {
	fc.assert(
		fc.property(fc.jsonValue(), (value) => {
			const text = JSON.stringify(value, null, 2);
			const commented = `// head\n${text.replaceAll(',\n', ', /* c */\n')} // tail`;
			// The plain parse, not `value`: `-0` serializes as `0` (audit F-88).
			const expected: unknown = JSON.parse(text);
			assert.deepEqual(JSON.parse(stripJsonComments(text)), expected);
			assert.deepEqual(JSON.parse(stripJsonComments(commented)), expected);
		}),
	);
});

const servers = (server: string): string =>
	`{\n  "mcpServers": {\n    "vibeboard": ${server}\n  }\n}`;
const mcpServers = (text: string | undefined, { home = HOME } = {}): ReadView =>
	mcpServersEntryFromText({ text, home });

test('mcpServers: none, failed, current on each recorded shape', () => {
	for (const text of [undefined, '{}', 'null', '[1]', '{"mcpServers": []}', '{"mcpServers": {}}']) {
		assert.deepEqual(mcpServers(text), { status: 'none' }, String(text));
	}
	for (const text of ['', ' \n', '{"mcpServers":', '{"a": 1,,}', "{'mcpServers': {}}"]) {
		assert.ok('failed' in mcpServersEntryFromText({ text, home: HOME }), text);
	}
	assert.deepEqual(mcpServers('\uFEFF// c\n{}'), { status: 'none' });
	// Step 1: Gemini, Qwen (a later write adds "$version"), Copilot (tools, type "local").
	const gemini = servers(
		`{\n      "command": "node",\n      "args": [\n        "${STABLE}"\n      ]\n    }`,
	);
	const qwen = `{\n  "mcpServers": {\n    "vibeboard": {\n      "command": "node",\n      "args": [\n        "${STABLE}"\n      ]\n    }\n  },\n  "$version": 4\n}`;
	const copilot = `${servers(`{\n      "tools": [\n        "*"\n      ],\n      "type": "local",\n      "command": "node",\n      "args": [\n        "${STABLE}"\n      ]\n    }`)}\n`;
	for (const text of [gemini, qwen, copilot, `// mine\n${gemini.replace('}\n}', '},\n}')}`]) {
		assert.deepEqual(mcpServers(text), { status: 'current' }, text);
	}
	assert.deepEqual(mcpServers(servers(`{"command": "node", "args": ["${STABLE}"], "cwd": ""}`)), {
		status: 'current',
	});
});

test('mcpServers: every other vibeboard entry is stale; Windows backslashes match', () => {
	const stale = [
		`{"command": "node", "args": ["${VERSIONED}"]}`,
		`{"command": "node", "args": ["${STABLE}", "x"]}`,
		`{"command": "node", "args": ["${STABLE}"], "env": {"${VIBEBOARD_WORKSPACE_ROOT_ENV}": "/w"}}`,
		`{"command": "node", "args": ["${STABLE}"], "env": {"${VIBEBOARD_WORKSPACE_ROOTS_ENV}": "[]"}}`,
		`{"command": "node", "args": ["${STABLE}"], "cwd": "/w"}`,
		'null',
		'"node"',
		'{"url": "http://localhost:3000/mcp"}',
		'{"command": "node", "args": ["~/.vibeboard/server/dist/mcp.cjs"]}',
	];
	for (const server of stale) {
		assert.deepEqual(mcpServers(servers(server)), { status: 'stale' }, server);
	}
	assert.deepEqual(
		mcpServers(
			servers(
				'{"command": "node", "args": ["C:\\\\Users\\\\u\\\\.vibeboard\\\\server\\\\dist\\\\mcp.cjs"]}',
			),
			{ home: 'C:\\Users\\u' },
		),
		{ status: 'current' },
	);
});

const opencodeServer = (server: string): string =>
	`{\n  "$schema": "https://opencode.ai/config.json",\n  "mcp": {\n    "vibeboard": ${server}\n  }\n}`;
const opencode = (text: string | undefined): ReadView =>
	opencodeEntryFromText({ text, home: HOME });

test('OpenCode: none, failed, current on the recorded shapes, stale otherwise', () => {
	for (const text of [undefined, '{}', '{"mcp": "x"}', '{"mcp": {}}', '[]']) {
		assert.deepEqual(opencode(text), { status: 'none' }, String(text));
	}
	for (const text of ['', '{"mcp":', "{'mcp': {}}"]) {
		assert.ok('failed' in opencodeEntryFromText({ text, home: HOME }), text);
	}
	const current = `{\n      "type": "local",\n      "command": [\n        "node",\n        "${STABLE}"\n      ]\n    }`;
	// Step 1: the fresh `.jsonc`, the trailing comma written into `.json`, and add over a commented file.
	assert.deepEqual(opencode(opencodeServer(current)), { status: 'current' });
	assert.deepEqual(opencode(`${opencodeServer(current).replace(/\n}$/, ',\n}')}\n`), {
		status: 'current',
	});
	assert.deepEqual(
		opencode(
			`// user comment\n{\n  "$schema": "https://opencode.ai/config.json",\n  /* block */\n  "mcp": {\n    "vibeboard": ${current},\n    "other": { "type": "remote", "url": "http://a//b" }, // trailing\n  },\n}\n`,
		),
		{ status: 'current' },
	);
	assert.deepEqual(
		opencode(
			opencodeServer(`{"type": "local", "command": ["node", "${STABLE}"], "enabled": false}`),
		),
		{ status: 'current' },
	);
	const stale = [
		`{"type": "local", "command": ["node", "${VERSIONED}"]}`,
		`{"type": "local", "command": ["${STABLE}"]}`,
		`{"type": "local", "command": ["node", "${STABLE}", "x"]}`,
		`{"type": "local", "command": "node"}`,
		`{"type": "local", "command": ["node", "${STABLE}"], "environment": {"${VIBEBOARD_WORKSPACE_ROOT_ENV}": "/w"}}`,
		'{"type": "remote", "url": "http://localhost:3000/mcp"}',
		'null',
	];
	for (const server of stale) {
		assert.deepEqual(opencode(opencodeServer(server)), { status: 'stale' }, server);
	}
});

test('Grok: the recorded config.toml reads through the TOML reader', () => {
	const installer = '[cli]\ninstaller = "internal"\n';
	const grok = (args: string): string =>
		`${installer}\n[mcp_servers.vibeboard]\ncommand = "node"\nargs = ["${args}"]\nenabled = true\n`;
	assert.equal(codex(undefined), 'none');
	assert.equal(codex(installer), 'none');
	assert.equal(codex(grok(STABLE)), 'current');
	assert.equal(codex(grok(STABLE).replaceAll('\n', '\r\n')), 'current');
	assert.equal(codex(grok(VERSIONED)), 'stale');
});

// Sized so a quadratic regression takes tens of seconds; linear takes milliseconds.
test('TOML: an unterminated string is dropped, in linear time (F-86)', () => {
	const started = performance.now();
	const open = `[mcp_servers.vibeboard]\nargs = ["${'\\"'.repeat(160_000)}\n`;
	assert.equal(codex(open), 'stale');
	assert.equal(codex(`[mcp_servers.vibeboard]\nargs = ["${STABLE}", "open\n`), 'current');
	assert.equal(codex(`[mcp_servers.vibeboard]\nargs = ["${STABLE}\n`), 'stale');
	assert.ok(performance.now() - started < 5000);
});

test("readEntry gives each format its reader's result, with scopes: [] for all but Claude", () => {
	const claudeText = JSON.stringify({ mcpServers: { vibeboard: entry([STABLE]) } });
	assert.deepEqual(
		readEntry({ format: 'claude', text: claudeText, home: HOME, projectRoot: '/w' }),
		claudeEntryFromText({ text: claudeText, projectRoot: '/w', home: HOME }),
	);
	const tomlText = `[mcp_servers.vibeboard]\nargs = ["${STABLE}"]\n`;
	assert.deepEqual(readEntry({ format: 'toml', text: tomlText, home: HOME, projectRoot: '/w' }), {
		...tomlEntryFromText({ text: tomlText, home: HOME }),
		scopes: [],
	});
	assert.deepEqual(readEntry({ format: 'toml', text: tomlText, home: HOME, projectRoot: '/w' }), {
		status: 'current',
		scopes: [],
	});
	// A comment: the mcpServers format reads JSONC.
	const jsoncText = `// c\n${servers(`{"command": "node", "args": ["${STABLE}"]}`)}`;
	assert.deepEqual(
		readEntry({ format: 'mcpServersJsonc', text: jsoncText, home: HOME, projectRoot: '/w' }),
		{ status: 'current', scopes: [] },
	);
	const opencodeText = `// c\n${opencodeServer(`{"type": "local", "command": ["node", "${STABLE}"]}`)}`;
	assert.deepEqual(
		readEntry({ format: 'opencodeJsonc', text: opencodeText, home: HOME, projectRoot: '/w' }),
		{ ...opencodeEntryFromText({ text: opencodeText, home: HOME }), scopes: [] },
	);
	assert.deepEqual(
		readEntry({ format: 'opencodeJsonc', text: opencodeText, home: HOME, projectRoot: '/w' }),
		{ status: 'current', scopes: [] },
	);
});
