import * as path from 'node:path';
import * as z from 'zod/mini';

import { DiskError } from '../disk/errors';
import { VIBEBOARD_DIR } from '../disk/layout';
import { isJsonRecord } from '../disk/parse';
import {
	VIBEBOARD_MCP_SERVER_NAME,
	VIBEBOARD_WORKSPACE_ROOT_ENV,
	VIBEBOARD_WORKSPACE_ROOTS_ENV,
} from '../mcp/mcpIdentity';
import { hasControlChars } from '../webview/frame/frameMessages';

export type ConnectAgent = 'claude' | 'codex';
export type EntryStatus = 'none' | 'current' | 'stale';
export type CliStatus = 'found' | 'missing';
type ClaudeScope = 'local' | 'user';
export type ClaudeRead = { status: EntryStatus; scopes: ClaudeScope[] } | { failed: string };
export type CodexRead = { status: EntryStatus } | { failed: string };
type AgentRead = ClaudeRead | CodexRead;

export const CLAUDE_CODE_ENTRY_CONTEXT_KEY = 'vibeboard.claudeCodeEntry';
export const CODEX_ENTRY_CONTEXT_KEY = 'vibeboard.codexEntry';
export const CLAUDE_CODE_CLI_CONTEXT_KEY = 'vibeboard.claudeCodeCli';
export const CODEX_CLI_CONTEXT_KEY = 'vibeboard.codexCli';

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

// ponytail: a CLAUDE_CONFIG_DIR / CODEX_HOME set only in the user's shell is not seen, and Claude
// Code's legacy ~/.claude/.config.json is not read; both read as none. Upgrade path: read the
// shell env, or mirror the legacy rule.
export const claudeConfigPath = ({
	env,
	home,
}: {
	env: NodeJS.Dict<string>;
	home: string;
}): string => path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');

export const codexConfigPath = ({
	env,
	home,
}: {
	env: NodeJS.Dict<string>;
	home: string;
}): string => path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml');

/** @internal Normalizes a path for matching: `/` separators, upper-case drive, no trailing `/`. */
export const projectKey = (filePath: string): string => {
	const slashed = filePath.replaceAll('\\', '/').replace(/^[a-z]:/, (drive) => drive.toUpperCase());
	const isRoot = slashed === '/' || /^[A-Z]:\/$/.test(slashed);
	return !isRoot && slashed.endsWith('/') ? slashed.slice(0, -1) : slashed;
};

type EntryKind = 'missing' | 'symlink' | 'file' | 'other';

// The folder Claude Code keys a local entry under (probed with 2.1.326): the git root, a linked
// worktree's main repo root, or the folder itself outside git. A path read from a .git file is
// keyed as written, never realpath'd.
export const findProjectRoot = async ({
	folder,
	entryKind,
	readText,
}: {
	folder: string;
	entryKind: (filePath: string) => Promise<EntryKind>;
	readText: (filePath: string) => Promise<string | undefined>;
}): Promise<string> => {
	let directory = folder;
	for (;;) {
		const gitPath = path.join(directory, '.git');
		const kind = await entryKind(gitPath);
		if (kind !== 'missing') {
			if (kind !== 'file') {
				return directory;
			}
			const gitFile = (await readText(gitPath))?.trim() ?? '';
			if (!gitFile.startsWith('gitdir:')) {
				return directory;
			}
			const gitDir = path.resolve(directory, gitFile.slice('gitdir:'.length).trim());
			const commonDir = await readText(path.join(gitDir, 'commondir'));
			if (commonDir === undefined) {
				return directory;
			}
			const common = path.resolve(gitDir, commonDir.trim());
			return path.basename(common) === '.git' ? path.dirname(common) : common;
		}
		const parent = path.dirname(directory);
		if (parent === directory) {
			return folder;
		}
		directory = parent;
	}
};

const stdioEntrySchema = z.object({
	type: z.optional(z.literal('stdio')),
	command: z.string(),
	args: z.array(z.string()),
	env: z.optional(z.record(z.string(), z.string())),
});

const isStablePath = (value: string, home: string): boolean =>
	projectKey(value) === projectKey(stableServerPath(home));

// A literal `~` in args is stale, rightly: node does not expand it. `command` is not checked (a
// user may name an absolute node).
const claudeEntryStatus = (entry: unknown, home: string): EntryStatus => {
	const parsed = stdioEntrySchema.safeParse(entry);
	if (!parsed.success) {
		return 'stale';
	}
	const { args, env = {} } = parsed.data;
	const [serverArg] = args;
	return args.length === 1 &&
		serverArg !== undefined &&
		isStablePath(serverArg, home) &&
		!(VIBEBOARD_WORKSPACE_ROOT_ENV in env) &&
		!(VIBEBOARD_WORKSPACE_ROOTS_ENV in env)
		? 'current'
		: 'stale';
};

const vibeboardEntry = (servers: unknown): unknown =>
	isJsonRecord(servers) ? servers[VIBEBOARD_MCP_SERVER_NAME] : undefined;

export const claudeEntryFromText = ({
	text,
	projectRoot,
	home,
}: {
	text: string | undefined;
	projectRoot: string;
	home: string;
}): ClaudeRead => {
	if (text === undefined) {
		return { status: 'none', scopes: [] };
	}
	// Claude rewrites the file; a mid-write read must not flip the status.
	if (text.trim().length === 0) {
		return { failed: 'empty file' };
	}
	let root: unknown;
	try {
		root = JSON.parse(text) as unknown;
	} catch {
		// The parse message quotes the file, so it is never logged.
		return { failed: 'invalid JSON' };
	}
	if (!isJsonRecord(root)) {
		return { status: 'none', scopes: [] };
	}
	const userEntry = vibeboardEntry(root.mcpServers);
	const projects = isJsonRecord(root.projects) ? root.projects : {};
	// ponytail: mirrors Claude Code 2.1.326's keying (probed 2026-12-01): only the first key that
	// matches the project root; a subfolder or worktree key is ignored, as Claude ignores it.
	// Upgrade path: probe again and follow.
	const rootKey = projectKey(projectRoot);
	const localKey = Object.keys(projects).find((key) => projectKey(key) === rootKey);
	const project = localKey === undefined ? undefined : projects[localKey];
	const localEntry = isJsonRecord(project) ? vibeboardEntry(project.mcpServers) : undefined;
	const scopes: ClaudeScope[] = [];
	if (localEntry !== undefined) {
		scopes.push('local');
	}
	if (userEntry !== undefined) {
		scopes.push('user');
	}
	// The local entry hides the user one.
	const decidingEntry = localEntry ?? userEntry;
	return {
		status: decidingEntry === undefined ? 'none' : claudeEntryStatus(decidingEntry, home),
		scopes,
	};
};

const CODEX_HEADER = new RegExp(
	`^\\[\\s*mcp_servers\\.("${VIBEBOARD_MCP_SERVER_NAME}"|${VIBEBOARD_MCP_SERVER_NAME})\\s*\\]\\s*(#.*)?$`,
);
const CODEX_SUBTABLE_PREFIXES = [
	`[mcp_servers.${VIBEBOARD_MCP_SERVER_NAME}.`,
	`[mcp_servers."${VIBEBOARD_MCP_SERVER_NAME}".`,
];
const TOML_STRING = /"((?:[^"\\]|\\.)*)"|'([^']*)'/g;

const tomlStrings = (line: string): string[] =>
	[...line.matchAll(TOML_STRING)].map(
		([, basic, literal]) => basic?.replaceAll('\\\\', '\\') ?? literal ?? '',
	);

// ponytail: a line scan, not a TOML parser. Inline-table and dotted-key forms read as none, and
// cwd / enabled keys are not read. Upgrade path: a TOML parser if users hit it.
export const codexEntryFromText = ({
	text,
	home,
}: {
	text: string | undefined;
	home: string;
}): CodexRead => {
	if (text === undefined) {
		return { status: 'none' };
	}
	let found = false;
	let inBlock = false;
	let hasStablePath = false;
	let hasFolderEnv = false;
	for (const rawLine of text.split('\n')) {
		const line = rawLine.trim();
		if (line.startsWith('#')) {
			continue;
		}
		if (CODEX_HEADER.test(line)) {
			found = true;
			inBlock = true;
			continue;
		}
		if (line.startsWith('[')) {
			inBlock = CODEX_SUBTABLE_PREFIXES.some((prefix) => line.startsWith(prefix)) && inBlock;
			continue;
		}
		if (!inBlock) {
			continue;
		}
		if (line.includes(VIBEBOARD_WORKSPACE_ROOT_ENV)) {
			hasFolderEnv = true;
		}
		if (tomlStrings(line).some((value) => isStablePath(value, home))) {
			hasStablePath = true;
		}
	}
	if (!found) {
		return { status: 'none' };
	}
	return { status: hasStablePath && !hasFolderEnv ? 'current' : 'stale' };
};

type ReadThroughCache = (args: {
	agent: ConnectAgent;
	key: string;
	read: () => Promise<AgentRead>;
}) => Promise<AgentRead>;

/**
 * One remembered read per agent, reused while its key (config stamp, project root) is unchanged,
 * so a window focus does not re-parse a large config; a failed read is never kept.
 */
export const createReadCache = (): ReadThroughCache => {
	const last = new Map<ConnectAgent, { key: string; read: AgentRead }>();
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

const AGENT_LABEL: Record<ConnectAgent, string> = { claude: 'Claude Code', codex: 'Codex' };

export const configReadFailedLine = ({
	agent,
	reason,
}: {
	agent: ConnectAgent;
	reason: string;
}): string => `agentConnect.read: the ${AGENT_LABEL[agent]} config could not be read (${reason}).`;

// Never typed into a terminal: a quote would end the argument, a newline would run the command.
const UNSAFE_PATH_CHARS = /['‘’‚‛]/;

// ponytail: fish reads \\ and \' inside single quotes as escapes, so a Windows path in fish breaks;
// upgrade path: per-shell quoting.
export const terminalPathArg = (filePath: string): string | undefined =>
	UNSAFE_PATH_CHARS.test(filePath) || hasControlChars(filePath) ? undefined : `'${filePath}'`;

// `; ` works in POSIX shells, fish and PowerShell (ponytail: not cmd.exe). No `--`: Windows
// PowerShell can drop it before an npm .ps1 shim, and no argument starts with `-`.
export const connectCommand = ({
	agent,
	status,
	scopes,
	pathArg,
}: {
	agent: ConnectAgent;
	status: EntryStatus;
	scopes: readonly ClaudeScope[];
	pathArg: string;
}): string => {
	const name = VIBEBOARD_MCP_SERVER_NAME;
	if (agent === 'claude') {
		return [
			...scopes.map((scope) => `claude mcp remove --scope ${scope} ${name}`),
			`claude mcp add --scope user ${name} node ${pathArg}`,
		].join('; ');
	}
	const add = `codex mcp add ${name} node ${pathArg}`;
	return status === 'none' ? add : `codex mcp remove ${name}; ${add}`;
};

export const NO_TRUSTED_FOLDER_MESSAGE = 'Open a trusted folder to connect an agent to Vibeboard.';
/** @internal */
export const UNSAFE_PATH_MESSAGE =
	'Your home folder path cannot be typed into a terminal command. Add the server by hand: see "Use with any agent" in the Vibeboard README.';
/** @internal */
export const SERVER_MISSING_MESSAGE =
	'Vibeboard could not install its server in ~/.vibeboard/server. Check the Output panel: Vibeboard.';
/** @internal */
export const configReadFailedMessage = (agent: ConnectAgent): string =>
	`Vibeboard could not read the ${AGENT_LABEL[agent]} config. Check the Output panel: Vibeboard.`;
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
// ponytail: a PATH entry on a slow or unreachable mount (a UNC share, /mnt/c under WSL) slows every
// focus refresh; upgrade path: cache the result and rescan only on terminal close or a Connect.
export const findOnPath = async ({
	name,
	pathEnv,
	pathExt,
	platform,
	isRunnable,
}: {
	name: 'claude' | 'codex';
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
