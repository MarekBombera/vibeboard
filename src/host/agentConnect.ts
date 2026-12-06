import * as path from 'node:path';

import {
	CONNECT_CLAUDE_CODE_COMMAND,
	CONNECT_CODEX_COMMAND,
	CONNECT_COPILOT_COMMAND,
	CONNECT_GEMINI_COMMAND,
	CONNECT_GROK_COMMAND,
	CONNECT_OPENCODE_COMMAND,
	CONNECT_QWEN_COMMAND,
} from '../commands/commandIds';
import { DiskError } from '../disk/errors';
import { VIBEBOARD_DIR } from '../disk/layout';
import { isJsonRecord } from '../disk/parse';
import { VIBEBOARD_MCP_SERVER_NAME, VIBEBOARD_WORKSPACE_ROOT_ENV } from '../mcp/mcpIdentity';
import { hasControlChars } from '../webview/frame/frameMessages';
import type { ClaudeScope, EntryFormat, EntryStatus } from './agentEntries';

export type ConnectAgent = 'claude' | 'codex' | 'gemini' | 'copilot' | 'qwen' | 'opencode' | 'grok';
export type CliStatus = 'found' | 'missing';

// The stable copy lives outside the versioned extension folder, so an agent entry survives updates.
export const STABLE_SERVER_SEGMENTS = [VIBEBOARD_DIR, 'server'] as const;

export const stableServerRoot = (home: string): string =>
	path.join(home, ...STABLE_SERVER_SEGMENTS);

// .cjs: a ~/package.json with "type": "module" cannot turn the copy into ESM.
export const STABLE_SERVER_FILES = [
	{ source: ['dist', 'mcp.js'], target: ['dist', 'mcp.cjs'] },
	{ source: ['skills', 'vibeboard', 'SKILL.md'], target: ['skills', 'vibeboard', 'SKILL.md'] },
] as const;

/** The one owner of the stable server path. */
export const stableServerPath = (home: string): string =>
	path.join(stableServerRoot(home), 'dist', 'mcp.cjs');

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

const versionParts = (version: string): number[] | undefined =>
	VERSION_PATTERN.exec(version.trim())
		?.slice(1)
		.map((part) => Number(part));

// ponytail: a prerelease (0.6.0-beta.1) does not match, so it is overwritten; upgrade path: semver
// prerelease order.
export const isNewerVersion = ({
	installed,
	bundled,
}: {
	installed: string | undefined;
	bundled: string;
}): boolean => {
	const installedParts = installed === undefined ? undefined : versionParts(installed);
	const bundledParts = versionParts(bundled);
	if (installedParts === undefined || bundledParts === undefined) {
		return false;
	}
	for (const [index, part] of installedParts.entries()) {
		const bundledPart = bundledParts[index] ?? 0;
		if (part !== bundledPart) {
			return part > bundledPart;
		}
	}
	return false;
};

export const STABLE_SERVER_SYMLINK_LINE =
	'stableServer.sync: ~/.vibeboard/server, or a path in it, is a symlink; leaving it unchanged.';

export const newerStableServerLine = ({
	installed,
	bundled,
}: {
	installed: string;
	bundled: string;
}): string =>
	`stableServer.sync: ~/.vibeboard/server has version ${installed.trim()}, newer than ${bundled}; leaving it unchanged.`;

type ReadThroughCache<Read> = (args: {
	agent: ConnectAgent;
	key: string;
	read: () => Promise<Read>;
}) => Promise<Read>;

/**
 * One remembered read per agent, reused while its key (config stamp, project root) is unchanged,
 * so a window focus does not re-parse a large config; a failed read is never kept.
 */
export const createReadCache = <Read extends object>(): ReadThroughCache<Read> => {
	const last = new Map<ConnectAgent, { key: string; read: Read }>();
	return async ({ agent, key, read }) => {
		const cached = last.get(agent);
		if (cached?.key === key) {
			return cached.read;
		}
		const fresh = await read();
		if ('failed' in fresh) {
			last.delete(agent);
		} else {
			last.set(agent, { key, read: fresh });
		}
		return fresh;
	};
};

/** Why a config read failed: an errno code or an error name, never the message (it may quote the file). */
export const readFailureReason = (error: unknown): string => {
	if (error instanceof DiskError) {
		const { cause } = error;
		if (isJsonRecord(cause) && typeof cause.code === 'string') {
			return cause.code;
		}
		return error.code;
	}
	if (typeof error === 'object' && error !== null) {
		if ('code' in error && typeof error.code === 'string') {
			return error.code;
		}
		if ('name' in error && typeof error.name === 'string') {
			return error.name;
		}
	}
	return 'unknown';
};

type AgentSpec = {
	label: string;
	cliName: string;
	commandId: string;
	/** `exists` only for OpenCode, whose add target depends on which file exists (D6); await it. */
	configPath: (args: {
		env: NodeJS.Dict<string>;
		home: string;
		exists: (filePath: string) => Promise<boolean>;
	}) => string | Promise<string>;
	terminalName: string;
	/** Only an agent with one shows a sidebar row while its CLI is missing (12e-D2). */
	installUrl?: string;
	format: EntryFormat;
	/** Starts the server from the project folder (live test L3); undefined: no such command. */
	listCommand: string | undefined;
	command: (args: {
		status: EntryStatus;
		scopes: readonly ClaudeScope[];
		pathArg: string;
	}) => string;
};

// Every agent but Claude Code (per-scope removes) and OpenCode (no remove, D8).
const removeThenAdd =
	({ remove, add }: { remove: string; add: string }): AgentSpec['command'] =>
	({ status, pathArg }) =>
		status === 'none' ? `${add} ${pathArg}` : `${remove}; ${add} ${pathArg}`;

// ponytail: a config env (CLAUDE_CONFIG_DIR, CODEX_HOME, GEMINI_CLI_HOME, ...) set only in the
// user's shell is not seen, and Claude Code's legacy ~/.claude/.config.json is not read; both read
// as none. Only user-scope entries are read: a project entry of a new agent (.gemini/settings.json,
// .grok/config.toml, ...) still wins over the one Connect adds (D3). Upgrade path: read the shell
// env, mirror the legacy rule, read and remove project entries.
// `command`: the exact strings Step 1 of 12e probed. `; ` works in POSIX shells, fish and
// PowerShell (ponytail: not cmd.exe). No bare `--`: Windows PowerShell can drop it before an npm
// .ps1 shim; OpenCode needs one, so it is typed quoted (D5).
/** Every per-agent fact: the view, `package.json` and the commands follow this table. */
export const AGENT_SPECS: Record<ConnectAgent, AgentSpec> = {
	claude: {
		label: 'Claude Code',
		cliName: 'claude',
		commandId: CONNECT_CLAUDE_CODE_COMMAND,
		configPath: ({ env, home }) => path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json'),
		terminalName: 'Vibeboard: Connect Claude Code',
		installUrl: 'https://code.claude.com/docs/en/setup',
		format: 'claude',
		listCommand: undefined,
		command: ({ scopes, pathArg }) =>
			[
				...scopes.map((scope) => `claude mcp remove --scope ${scope} ${VIBEBOARD_MCP_SERVER_NAME}`),
				`claude mcp add --scope user ${VIBEBOARD_MCP_SERVER_NAME} node ${pathArg}`,
			].join('; '),
	},
	codex: {
		label: 'Codex',
		cliName: 'codex',
		commandId: CONNECT_CODEX_COMMAND,
		configPath: ({ env, home }) =>
			path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml'),
		terminalName: 'Vibeboard: Connect Codex',
		installUrl: 'https://learn.chatgpt.com/docs/codex/cli',
		format: 'toml',
		listCommand: undefined,
		command: removeThenAdd({
			remove: `codex mcp remove ${VIBEBOARD_MCP_SERVER_NAME}`,
			add: `codex mcp add ${VIBEBOARD_MCP_SERVER_NAME} node`,
		}),
	},
	gemini: {
		label: 'Gemini CLI',
		cliName: 'gemini',
		commandId: CONNECT_GEMINI_COMMAND,
		// GEMINI_CLI_HOME replaces the home folder, not the .gemini folder.
		configPath: ({ env, home }) =>
			path.join(env.GEMINI_CLI_HOME || home, '.gemini', 'settings.json'),
		terminalName: 'Vibeboard: Connect Gemini CLI',
		format: 'mcpServersJsonc',
		// Starts the server only in a folder the user trusted in Gemini.
		listCommand: 'gemini mcp list',
		command: removeThenAdd({
			remove: `gemini mcp remove --scope user ${VIBEBOARD_MCP_SERVER_NAME}`,
			add: `gemini mcp add --scope user ${VIBEBOARD_MCP_SERVER_NAME} node`,
		}),
	},
	copilot: {
		label: 'Copilot CLI',
		cliName: 'copilot',
		commandId: CONNECT_COPILOT_COMMAND,
		configPath: ({ env, home }) =>
			path.join(env.COPILOT_HOME || path.join(home, '.copilot'), 'mcp-config.json'),
		terminalName: 'Vibeboard: Connect Copilot CLI',
		format: 'mcpServersJsonc',
		// `copilot mcp list` does not start the server. A session (1.0.121) declares no roots and starts
		// it in its launch folder: classified cwd (F-85 V4).
		listCommand: undefined,
		// Its add fails when the entry exists, so a stale or current entry is removed first.
		command: removeThenAdd({
			remove: `copilot mcp remove ${VIBEBOARD_MCP_SERVER_NAME}`,
			add: `copilot mcp add ${VIBEBOARD_MCP_SERVER_NAME} node`,
		}),
	},
	qwen: {
		label: 'Qwen Code',
		cliName: 'qwen',
		commandId: CONNECT_QWEN_COMMAND,
		configPath: ({ env, home }) =>
			path.join(env.QWEN_HOME || path.join(home, '.qwen'), 'settings.json'),
		terminalName: 'Vibeboard: Connect Qwen Code',
		format: 'mcpServersJsonc',
		// Its list client sends no roots, so this proves the start folder only.
		listCommand: 'qwen mcp list',
		command: removeThenAdd({
			remove: `qwen mcp remove --scope user ${VIBEBOARD_MCP_SERVER_NAME}`,
			add: `qwen mcp add --scope user ${VIBEBOARD_MCP_SERVER_NAME} node`,
		}),
	},
	opencode: {
		label: 'OpenCode',
		cliName: 'opencode',
		commandId: CONNECT_OPENCODE_COMMAND,
		// The file its `mcp add` writes (D6). ponytail: with both files present, a stale entry in
		// opencode.jsonc wins at runtime while this reads opencode.json; upgrade path: read both,
		// prefer .jsonc.
		configPath: async ({ env, home, exists }) => {
			const folder = path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'opencode');
			const json = path.join(folder, 'opencode.json');
			return (await exists(json)) ? json : path.join(folder, 'opencode.jsonc');
		},
		terminalName: 'Vibeboard: Connect OpenCode',
		format: 'opencodeJsonc',
		listCommand: 'opencode mcp list',
		// No `mcp remove`, and its add replaces the entry (D8). Without `--` it adds nothing.
		command: ({ pathArg }) => `opencode mcp add ${VIBEBOARD_MCP_SERVER_NAME} '--' node ${pathArg}`,
	},
	grok: {
		label: 'Grok Build CLI',
		cliName: 'grok',
		commandId: CONNECT_GROK_COMMAND,
		configPath: ({ env, home }) =>
			path.join(env.GROK_HOME || path.join(home, '.grok'), 'config.toml'),
		terminalName: 'Vibeboard: Connect Grok Build CLI',
		format: 'toml',
		// `grok mcp list` does not start the server.
		listCommand: `grok mcp doctor ${VIBEBOARD_MCP_SERVER_NAME}`,
		command: removeThenAdd({
			remove: `grok mcp remove --scope user ${VIBEBOARD_MCP_SERVER_NAME}`,
			add: `grok mcp add ${VIBEBOARD_MCP_SERVER_NAME} node`,
		}),
	},
};

/** Every agent, in `AGENT_SPECS` order (the sidebar's row order). */
export const CONNECT_AGENTS = Object.keys(AGENT_SPECS) as ConnectAgent[];

export const configReadFailedLine = ({
	agent,
	reason,
}: {
	agent: ConnectAgent;
	reason: string;
}): string =>
	`agentConnect.read: the ${AGENT_SPECS[agent].label} config could not be read (${reason}).`;

// Never typed into a terminal: a quote would end the argument, a newline would run the command.
const UNSAFE_PATH_CHARS = /['‘’‚‛]/;

// ponytail: fish reads \\ and \' inside single quotes as escapes, so a Windows path in fish breaks;
// upgrade path: per-shell quoting.
export const terminalPathArg = (filePath: string): string | undefined =>
	UNSAFE_PATH_CHARS.test(filePath) || hasControlChars(filePath) ? undefined : `'${filePath}'`;

export const NO_TRUSTED_FOLDER_MESSAGE = 'Open a trusted folder to connect an agent to Vibeboard.';
/** @internal */
export const UNSAFE_PATH_MESSAGE =
	'Your home folder path cannot be typed into a terminal command. Add the server by hand: see "Use with any agent" in the Vibeboard README.';
/** @internal */
export const SERVER_MISSING_MESSAGE =
	'Vibeboard could not install its server in ~/.vibeboard/server. Check the Output panel: Vibeboard.';
/** @internal */
export const configReadFailedMessage = (agent: ConnectAgent): string =>
	`Vibeboard could not read the ${AGENT_SPECS[agent].label} config. Check the Output panel: Vibeboard.`;
export const CONNECT_FAILED_MESSAGE =
	'Vibeboard could not open the connect terminal. Check the Output panel: Vibeboard.';
export const COPIED_SETUP_MESSAGE =
	"Vibeboard MCP setup copied. Paste it into your agent's MCP config.";
export const COPY_FAILED_MESSAGE =
	'Vibeboard could not copy the MCP setup. Check the Output panel: Vibeboard.';

export const connectRefusal = ({
	agent,
	hasTrustedFolder,
	pathArg,
	serverExists,
	configReadFailed,
}: {
	agent: ConnectAgent;
	hasTrustedFolder: boolean;
	pathArg: string | undefined;
	serverExists: boolean;
	configReadFailed: boolean;
}): string | undefined => {
	if (!hasTrustedFolder) {
		return NO_TRUSTED_FOLDER_MESSAGE;
	}
	if (pathArg === undefined) {
		return UNSAFE_PATH_MESSAGE;
	}
	if (!serverExists) {
		return SERVER_MISSING_MESSAGE;
	}
	return configReadFailed ? configReadFailedMessage(agent) : undefined;
};

/**
 * 13a: the line that marks the agent rule in a rule file (the sidebar's Found).
 * @internal
 */
export const AGENT_RULE_MARKER = '<!-- vibeboard-agent-rule -->';

/** The rule Copy rule puts on the clipboard (plus a trailing newline); the extension never writes it. */
export const AGENT_RULE_TEXT = `${AGENT_RULE_MARKER}
**Vibeboard.** UI mockups, wireframes, prototypes and design variants for this repo go on the Vibeboard canvas (the Vibeboard panel) through the \`vibeboard\` MCP tools. "Artboard", "board", "canvas" and "frame" in a design request mean Vibeboard; building UI in the app's code is not a design request. If those tools are listed by name only, load them. If they are not available, say "Vibeboard is not connected to this agent" and stop; never substitute a scratch HTML file or a code block. Pass this rule to subagents.`;

// ponytail: only these two, at the first trusted folder's root. GEMINI.md, QWEN.md,
// .github/copilot-instructions.md, .cursor/rules/ and parent folders are not read, so a rule kept
// only there shows Not found. Upgrade path: a rule file per agent in AGENT_SPECS.
export const AGENT_RULE_FILES = ['AGENTS.md', 'CLAUDE.md'] as const;

/** One rule file's read: its text, `undefined` when absent, or why it failed. */
export type AgentRuleRead = string | undefined | { failed: string };

/** `undefined` keeps the stored status: a failed read never flips Found to Not found. */
export const agentRuleStatus = (
	reads: readonly AgentRuleRead[],
): 'found' | 'missing' | undefined => {
	if (reads.some((read) => typeof read === 'string' && read.includes(AGENT_RULE_MARKER))) {
		return 'found';
	}
	return reads.some((read) => typeof read === 'object') ? undefined : 'missing';
};

export const agentRuleReadFailedLine = ({
	file,
	reason,
}: {
	file: string;
	reason: string;
}): string => `agentRule.read: ${file} could not be read (${reason}).`;

export const COPIED_RULE_MESSAGE =
	'Vibeboard agent rule copied. Paste it into AGENTS.md or CLAUDE.md at the root of the open folder.';
export const COPY_RULE_FAILED_MESSAGE =
	'Vibeboard could not copy the agent rule. Check the Output panel: Vibeboard.';

/** The one-time hint after a Connect this window started turns the entry current. */
export const restartHintMessage = (agent: ConnectAgent): string => {
	const { label } = AGENT_SPECS[agent];
	return `${label} is connected to Vibeboard. Restart any ${label} session that is already running so it loads Vibeboard.`;
};

// The folder stays: GUI clients without roots start servers in / or their own folder, and a client
// with roots ignores it.
export const copySetupText = ({
	serverPath,
	folder,
}: {
	serverPath: string;
	folder: string;
}): string =>
	JSON.stringify(
		{
			mcpServers: {
				[VIBEBOARD_MCP_SERVER_NAME]: {
					command: 'node',
					args: [serverPath],
					env: { [VIBEBOARD_WORKSPACE_ROOT_ENV]: folder },
				},
			},
		},
		null,
		2,
	);

const DEFAULT_PATH_EXT = '.COM;.EXE;.BAT;.CMD';

// No shell spawned, no CLI run (D3). On Windows only name + PATHEXT is tried: npm puts an
// extensionless shell shim beside codex.cmd, and X_OK means only "exists" there.
// ponytail: one lookup per agent per refresh, seven CLIs: up to one `access` per PATH entry per
// missing CLI (times PATHEXT on Windows), and a PATH entry on a slow or unreachable mount (a UNC
// share, /mnt/c under WSL) slows every focus refresh; upgrade path: cache the result and rescan
// only on terminal close or a Connect.
export const findOnPath = async ({
	name,
	pathEnv,
	pathExt,
	platform,
	isRunnable,
}: {
	name: string;
	pathEnv: string;
	pathExt: string | undefined;
	platform: NodeJS.Platform;
	isRunnable: (filePath: string) => Promise<boolean>;
}): Promise<boolean> => {
	const isWindows = platform === 'win32';
	const pathApi = isWindows ? path.win32 : path.posix;
	const extensions = (pathExt || DEFAULT_PATH_EXT).split(';').filter((ext) => ext.length > 0);
	for (const entry of pathEnv.split(isWindows ? ';' : ':')) {
		if (entry.length === 0 || !pathApi.isAbsolute(entry)) {
			continue;
		}
		const candidates = isWindows
			? extensions.map((ext) => pathApi.join(entry, name + ext))
			: [pathApi.join(entry, name)];
		for (const candidate of candidates) {
			if (await isRunnable(candidate)) {
				return true;
			}
		}
	}
	return false;
};
