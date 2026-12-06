import * as path from 'node:path';
import * as z from 'zod/mini';

import { isJsonRecord } from '../disk/parse';
import {
	VIBEBOARD_MCP_SERVER_NAME,
	VIBEBOARD_WORKSPACE_ROOT_ENV,
	VIBEBOARD_WORKSPACE_ROOTS_ENV,
} from '../mcp/mcpIdentity';
import { stableServerPath } from './agentConnect';

export type EntryStatus = 'none' | 'current' | 'stale';
export type ClaudeScope = 'local' | 'user';
export type EntryFormat = 'claude' | 'toml' | 'mcpServersJsonc' | 'opencodeJsonc';
type ClaudeRead = { status: EntryStatus; scopes: ClaudeScope[] } | { failed: string };
/** Every reader but Claude's: no scopes. */
type StatusRead = { status: EntryStatus } | { failed: string };
/** Every format's read, as `readEntry` gives it: the Claude shape, `scopes: []` for the others. */
export type EntryRead = ClaudeRead;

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
const isCurrentServer = ({
	args,
	env = {},
	home,
}: {
	args: readonly string[];
	env?: Record<string, string>;
	home: string;
}): boolean => {
	const [serverArg] = args;
	return (
		args.length === 1 &&
		serverArg !== undefined &&
		isStablePath(serverArg, home) &&
		!(VIBEBOARD_WORKSPACE_ROOT_ENV in env) &&
		!(VIBEBOARD_WORKSPACE_ROOTS_ENV in env)
	);
};

const claudeEntryStatus = (entry: unknown, home: string): EntryStatus => {
	const parsed = stdioEntrySchema.safeParse(entry);
	return parsed.success && isCurrentServer({ ...parsed.data, home }) ? 'current' : 'stale';
};

const vibeboardEntry = (servers: unknown): unknown =>
	isJsonRecord(servers) ? servers[VIBEBOARD_MCP_SERVER_NAME] : undefined;

// An agent rewrites its file; a mid-write read must not flip the status.
const parseConfigJson = (text: string): { root: unknown } | { failed: string } => {
	if (text.trim().length === 0) {
		return { failed: 'empty file' };
	}
	try {
		return { root: JSON.parse(text) as unknown };
	} catch {
		// The parse message quotes the file, so it is never logged.
		return { failed: 'invalid JSON' };
	}
};

// Two linear passes (audit F-82: one lookahead over comments backtracked exponentially on a
// `//////` line and matched a `]` inside a comment). Each keeps strings; the first drops comments,
// the second a comma whose next non-space character closes. An unterminated string or `/*` runs
// to the end and is kept as is, so the parse still fails without a rescan per position (F-84).
const JSONC_COMMENT = /("(?:[^"\\]|\\.)*"?)|\/\/[^\n]*|\/\*(?:[\s\S]*?\*\/|[\s\S]*)/g;
const JSONC_TRAILING_COMMA = /("(?:[^"\\]|\\.)*"?)|,(?=\s*[}\]])/g;
const isClosedBlock = (token: string): boolean => token.length >= 4 && token.endsWith('*/');
const LEADING_BOM = /^\uFEFF/;

// ponytail: comments and trailing commas only, not JSON5 (single quotes, unquoted keys read
// failed, D4). Upgrade path: type remove then add on a failed read.
/** @internal Drops a BOM, comments and trailing commas outside strings; strings stay byte for byte. */
export const stripJsonComments = (text: string): string =>
	text
		.replace(LEADING_BOM, '')
		// A comment becomes a space, so `1/**/2` cannot join into a valid `12`.
		.replace(
			JSONC_COMMENT,
			(token, jsonString?: string) =>
				jsonString ?? (token.startsWith('/*') && !isClosedBlock(token) ? token : ' '),
		)
		.replace(JSONC_TRAILING_COMMA, (_token, jsonString?: string) => jsonString ?? '');

// No `type` check: Copilot writes `type: "local"`; keys such as `tools` are ignored.
const mcpServersEntrySchema = z.object({
	command: z.string(),
	args: z.array(z.string()),
	env: z.optional(z.record(z.string(), z.string())),
	cwd: z.optional(z.string()),
});

/** @internal Gemini CLI, Qwen Code and Copilot CLI: `mcpServers.vibeboard`, always JSONC. */
export const mcpServersEntryFromText = ({
	text,
	home,
}: {
	text: string | undefined;
	home: string;
}): StatusRead => {
	if (text === undefined) {
		return { status: 'none' };
	}
	const parsed = parseConfigJson(stripJsonComments(text));
	if ('failed' in parsed) {
		return parsed;
	}
	const entry = isJsonRecord(parsed.root) ? vibeboardEntry(parsed.root.mcpServers) : undefined;
	if (entry === undefined) {
		return { status: 'none' };
	}
	const server = mcpServersEntrySchema.safeParse(entry);
	return {
		status:
			server.success && isCurrentServer({ ...server.data, home }) && !server.data.cwd
				? 'current'
				: 'stale',
	};
};

const opencodeEntrySchema = z.object({
	command: z.array(z.string()),
	environment: z.optional(z.record(z.string(), z.string())),
});

// `enabled` is not read: an entry the user switched off stays theirs (as the TOML reader).
/** @internal OpenCode: `mcp.vibeboard`, always JSONC (it writes trailing commas into `.json`). */
export const opencodeEntryFromText = ({
	text,
	home,
}: {
	text: string | undefined;
	home: string;
}): StatusRead => {
	if (text === undefined) {
		return { status: 'none' };
	}
	const parsed = parseConfigJson(stripJsonComments(text));
	if ('failed' in parsed) {
		return parsed;
	}
	const entry = isJsonRecord(parsed.root) ? vibeboardEntry(parsed.root.mcp) : undefined;
	if (entry === undefined) {
		return { status: 'none' };
	}
	const server = opencodeEntrySchema.safeParse(entry);
	if (!server.success) {
		return { status: 'stale' };
	}
	const [, ...args] = server.data.command;
	return {
		status: isCurrentServer({ args, env: server.data.environment, home }) ? 'current' : 'stale',
	};
};

/** @internal */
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
	const parsed = parseConfigJson(text);
	if ('failed' in parsed) {
		return parsed;
	}
	const { root } = parsed;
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
// The closing quote is optional, so an unterminated string runs to the line end once instead of
// a rescan from every later quote (audit F-86, as F-84); its value is dropped.
const TOML_STRING = /"((?:[^"\\]|\\.)*)("?)|'([^']*)'/g;

const tomlStrings = (line: string): string[] =>
	[...line.matchAll(TOML_STRING)].flatMap(([, basic, closed, literal]) => {
		if (basic === undefined) {
			return [literal ?? ''];
		}
		return closed === '' ? [] : [basic.replaceAll('\\\\', '\\')];
	});

// ponytail: a line scan, not a TOML parser. Inline-table and dotted-key forms read as none, and
// cwd / enabled keys are not read. Upgrade path: a TOML parser if users hit it.
/** @internal */
export const tomlEntryFromText = ({
	text,
	home,
}: {
	text: string | undefined;
	home: string;
}): StatusRead => {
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

const STATUS_READERS: Record<
	Exclude<EntryFormat, 'claude'>,
	(args: { text: string | undefined; home: string }) => StatusRead
> = {
	toml: tomlEntryFromText,
	mcpServersJsonc: mcpServersEntryFromText,
	opencodeJsonc: opencodeEntryFromText,
};

/** The one format-to-reader dispatch; `text` undefined means the config file is missing. */
export const readEntry = ({
	format,
	text,
	home,
	projectRoot,
}: {
	format: EntryFormat;
	text: string | undefined;
	home: string;
	projectRoot: string;
}): EntryRead => {
	if (format === 'claude') {
		return claudeEntryFromText({ text, projectRoot, home });
	}
	const read = STATUS_READERS[format]({ text, home });
	return 'failed' in read ? read : { status: read.status, scopes: [] };
};
