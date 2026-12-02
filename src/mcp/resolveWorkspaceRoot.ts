import { type McpServer } from '@modelcontextprotocol/server';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { InvalidRootError, NoWorkspaceError, logStderr } from '../disk/errors';
import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from './mcpIdentity';

const MALFORMED_ROOTS_MESSAGE = `${VIBEBOARD_WORKSPACE_ROOTS_ENV} must be a JSON array of folder paths. Fix the vibeboard MCP server env.`;

// A set but malformed ROOTS never falls back to ROOT: serving the wrong folder is worse than none.
const parseRootsJson = (raw: string): string[] => {
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (
			!Array.isArray(parsed) ||
			!parsed.every((item: unknown): item is string => typeof item === 'string' && item.length > 0)
		) {
			throw new Error('expected a JSON array of non-empty strings');
		}
		return parsed;
	} catch (error: unknown) {
		logStderr(`${VIBEBOARD_WORKSPACE_ROOTS_ENV} parse`, error);
		throw new NoWorkspaceError({ message: MALFORMED_ROOTS_MESSAGE, cause: error });
	}
};

/** @internal */
export const NO_FALLBACK_FOLDER_MESSAGE = `No workspace folder is available. Start your agent in your project folder, or set ${VIBEBOARD_WORKSPACE_ROOT_ENV} in the vibeboard server env.`;

type FallbackSource =
	| `env ${typeof VIBEBOARD_WORKSPACE_ROOTS_ENV}`
	| `env ${typeof VIBEBOARD_WORKSPACE_ROOT_ENV}`
	| 'working folder';

/** @internal */
export const fallbackWorkspaceRoots = ({
	env,
	cwd,
	home,
}: {
	env: NodeJS.Dict<string>;
	cwd: string;
	home: string;
}): { roots: string[]; source: FallbackSource } => {
	const rootsRaw = env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	if (rootsRaw !== undefined && rootsRaw.length > 0) {
		const parsed = parseRootsJson(rootsRaw);
		if (parsed.length === 0) {
			throw new NoWorkspaceError();
		}
		return { roots: parsed, source: `env ${VIBEBOARD_WORKSPACE_ROOTS_ENV}` };
	}
	const root = env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	if (typeof root === 'string' && root.length > 0) {
		return { roots: [root], source: `env ${VIBEBOARD_WORKSPACE_ROOT_ENV}` };
	}
	// ponytail: any client without roots that starts the server in a non-home folder (a GUI host's
	// install folder) gets .vibeboard/ there, and a versioned install folder loses those designs on
	// the client's next update (the README tells GUI-client users to set the env); case-insensitive
	// home paths (macOS, Windows) compare unequal. Upgrade path: a per-client allowlist or case fold.
	if (isAbsolute(cwd) && resolve(cwd) !== resolve(home) && dirname(cwd) !== cwd) {
		return { roots: [cwd], source: 'working folder' };
	}
	throw new NoWorkspaceError({ message: NO_FALLBACK_FOLDER_MESSAGE });
};

// A start folder deleted since (a removed worktree) makes process.cwd() throw; '' is then refused as
// relative, so the agent gets NO_WORKSPACE with its hint instead of a generic failure.
const currentFolder = (): string => {
	try {
		return process.cwd();
	} catch {
		return '';
	}
};

const realHome = (): string => {
	try {
		return realpathSync(homedir());
	} catch {
		return homedir();
	}
};

export const resolveWorkspaceRoot = ({
	roots,
	rootPath,
}: {
	roots: string[];
	rootPath?: string;
}): string => {
	if (rootPath !== undefined) {
		// Relative paths would resolve against the MCP process cwd, not a workspace folder.
		const matchedRoot = isAbsolute(rootPath)
			? roots.find((root) => resolve(root) === resolve(rootPath))
			: undefined;
		if (matchedRoot === undefined) {
			throw new InvalidRootError(roots);
		}
		return matchedRoot;
	}
	const firstRoot = roots[0];
	if (firstRoot === undefined) {
		throw new NoWorkspaceError();
	}
	return firstRoot;
};

// Long enough for a busy editor, short enough that a client that never answers costs one wait.
const CLIENT_ROOTS_TIMEOUT_MS = 5000;

// Per connection (one McpServer per connection). A rejection is never kept: the next call asks
// again.
const clientRootsByServer = new WeakMap<McpServer, Promise<string[]>>();

const logRootsSource = (source: string): void => {
	process.stderr.write(`vibeboard MCP: workspace roots ${source}\n`);
};

// The SDK already rejects a whole roots/list result that holds a non-file:// URI.
const fileRootPaths = (uris: readonly string[]): string[] =>
	uris.flatMap((uri) => {
		try {
			return [fileURLToPath(uri)];
		} catch (error) {
			logStderr('roots/list file URI', error);
			return [];
		}
	});

// A client that declares roots is the authority on its folders: no folders, or no answer, is
// NO_WORKSPACE, never the env roots (with Cursor's shared server those are another window's).
const fetchClientRoots = async (server: McpServer): Promise<string[]> => {
	if (server.server.getClientCapabilities()?.roots === undefined) {
		try {
			// process.cwd() is already a real path; the home folder may be a link.
			const { roots, source } = fallbackWorkspaceRoots({
				env: process.env,
				cwd: currentFolder(),
				home: realHome(),
			});
			logRootsSource(`from ${source} (client has no roots capability): ${JSON.stringify(roots)}`);
			return roots;
		} catch (error) {
			logRootsSource('from fallback: none (NO_WORKSPACE)');
			throw error;
		}
	}
	let roots: readonly { uri: string }[];
	try {
		// listRoots is deprecated for the 2026-07-28 protocol era (no server-to-client requests);
		// on such a connection it throws, so every call answers NO_WORKSPACE. Today's stdio
		// handshake is 2025-era.
		({ roots } = await server.server.listRoots(undefined, { timeout: CLIENT_ROOTS_TIMEOUT_MS }));
	} catch (error) {
		logStderr('roots/list', error);
		throw new NoWorkspaceError({ cause: error });
	}
	const paths = fileRootPaths(roots.map(({ uri }) => uri));
	if (paths.length === 0) {
		logRootsSource('from client: none (NO_WORKSPACE)');
		throw new NoWorkspaceError();
	}
	logRootsSource(`from client: ${JSON.stringify(paths)}`);
	return paths;
};

/**
 * The folders a tool may act on: the client's MCP roots when it declares roots, else the env roots,
 * else the server's working folder.
 */
export const allowedWorkspaceRoots = async (server: McpServer): Promise<string[]> => {
	let clientRoots = clientRootsByServer.get(server);
	if (clientRoots === undefined) {
		server.server.setNotificationHandler('notifications/roots/list_changed', () => {
			clientRootsByServer.delete(server);
		});
		const fetched = fetchClientRoots(server);
		clientRootsByServer.set(server, fetched);
		fetched.catch(() => {
			if (clientRootsByServer.get(server) === fetched) {
				clientRootsByServer.delete(server);
			}
		});
		clientRoots = fetched;
	}
	return await clientRoots;
};
