import { type McpServer } from '@modelcontextprotocol/server';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod/mini';

import { InvalidRootError, NoWorkspaceError, logStderr } from '../disk/errors';
import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from './mcpIdentity';

// 15b: each NO_WORKSPACE cause says what to fix; mcpErrorBody appends the common ending.
/** @internal */
export const NO_CLIENT_ROOTS_MESSAGE =
	'No project folder came from your editor. Ask the user to open the project folder in the editor window you are connected to, then call list_artboards again.';
/** @internal */
export const NO_FALLBACK_FOLDER_MESSAGE = `No project folder is set. Start your agent in the project folder, or set ${VIBEBOARD_WORKSPACE_ROOT_ENV} (one absolute path) or ${VIBEBOARD_WORKSPACE_ROOTS_ENV} (a JSON array of absolute paths) in the vibeboard server env, then call list_artboards again.`;
/** @internal */
export const FALLBACK_DISABLED_MESSAGE = `${VIBEBOARD_WORKSPACE_ROOTS_ENV} is [], which turns off every fallback folder, ${VIBEBOARD_WORKSPACE_ROOT_ENV} included. Connect from an editor that shares its folders through MCP roots, start a CLI agent in the project folder with the variable unset, or set it to a JSON array of absolute paths, then call list_artboards again.`;
/** @internal */
export const MALFORMED_ROOTS_MESSAGE = `${VIBEBOARD_WORKSPACE_ROOTS_ENV} must be a JSON array of absolute folder paths. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.`;
/** @internal */
export const MALFORMED_ROOT_MESSAGE = `${VIBEBOARD_WORKSPACE_ROOT_ENV} must be one absolute folder path. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.`;
/** @internal */
export const WORKSPACE_CHANGED_MESSAGE =
	"The editor's project folders changed while this call waited, so it did not run. Call list_artboards again and check the project and page before any edit.";

// Windows isAbsolute also accepts a single leading slash, resolving against
// the server's current drive. Require a drive, a UNC share or a long path instead.
/** @internal */
export const absoluteFolder = (value: unknown, paths = path): value is string =>
	typeof value === 'string' &&
	!value.includes('\0') &&
	!/\p{Cs}/u.test(value) &&
	paths.isAbsolute(value) &&
	(paths.sep !== '\\' || paths.parse(value).root.length > 1);

// A set but malformed ROOTS never falls back to ROOT: serving the wrong folder is worse than none.
const parseRootsJson = (raw: string): string[] => {
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed) || !parsed.every((folder: unknown) => absoluteFolder(folder))) {
			throw new Error('expected a JSON array of absolute folder paths');
		}
		return parsed;
	} catch (error: unknown) {
		logStderr(`${VIBEBOARD_WORKSPACE_ROOTS_ENV} parse`, error);
		throw new NoWorkspaceError({ message: MALFORMED_ROOTS_MESSAGE, cause: error });
	}
};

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
			throw new NoWorkspaceError({ message: FALLBACK_DISABLED_MESSAGE });
		}
		return { roots: parsed, source: `env ${VIBEBOARD_WORKSPACE_ROOTS_ENV}` };
	}
	const root = env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	if (typeof root === 'string' && root.length > 0) {
		if (!absoluteFolder(root)) {
			throw new NoWorkspaceError({ message: MALFORMED_ROOT_MESSAGE });
		}
		return { roots: [root], source: `env ${VIBEBOARD_WORKSPACE_ROOT_ENV}` };
	}
	// ponytail: any client without roots that starts the server in a non-home folder (a GUI host's
	// install folder) gets .vibeboard/ there, and a versioned install folder loses those designs on
	// the client's next update (the README tells GUI-client users to set the env); case-insensitive
	// home paths (macOS, Windows) compare unequal. Upgrade path: a per-client allowlist or case fold.
	if (absoluteFolder(cwd) && resolve(cwd) !== resolve(home) && dirname(cwd) !== cwd) {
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
		const matchedRoot = absoluteFolder(rootPath)
			? roots.find((root) => resolve(root) === resolve(rootPath))
			: undefined;
		if (matchedRoot === undefined) {
			throw new InvalidRootError(roots);
		}
		return matchedRoot;
	}
	const firstRoot = roots[0];
	if (firstRoot === undefined) {
		throw new NoWorkspaceError({ message: NO_CLIENT_ROOTS_MESSAGE });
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

// Cursor's shared MCP client sends native absolute paths in uri. The SDK's default
// listRoots schema rejects those before we can read them. Validate the entire reply
// through the SDK's explicit result schema and keep the original folder order.
// Unknown keys are dropped (z.object's default).
const metadata = z.optional(z.record(z.string(), z.unknown()));
const rootsResult = z.object({
	roots: z.array(z.object({ uri: z.string(), name: z.optional(z.string()), _meta: metadata })),
	_meta: metadata,
});

// The URL parser repairs malformed Unicode and normalizes dot segments and drive
// letters. Reject URIs it would change before they can select another folder.
const localFilePath = (uri: string): string => {
	const start = uri.indexOf('/', 'file://'.length);
	if (start < 0 || /[\p{Cs}\p{Cc}?#\\]/u.test(uri)) {
		throw new Error('Invalid file URI for a workspace folder.');
	}
	const url = new URL(uri);
	if (decodeURIComponent(uri.slice(start)) !== decodeURIComponent(url.pathname)) {
		throw new Error('Workspace file URI changed during parsing.');
	}
	return fileURLToPath(url);
};

// A file:// entry is a URI; anything else is a native path, kept exactly as sent.
const clientFolder = ({ uri }: { uri: string }): string => {
	const folder = uri.startsWith('file://') ? localFilePath(uri) : uri;
	if (!absoluteFolder(folder)) {
		throw new Error('Expected a local file URI or absolute folder path.');
	}
	return folder;
};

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
			logRootsSource(
				`from fallback: none (NO_WORKSPACE: ${error instanceof Error ? error.message : String(error)})`,
			);
			throw error;
		}
	}
	let paths: string[];
	try {
		// roots/list has no successor in the 2026-07-28 protocol era (no server-to-client requests);
		// on such a connection it throws, so every call answers NO_WORKSPACE. Today's stdio
		// handshake is 2025-era.
		const result = await server.server.request({ method: 'roots/list' }, rootsResult, {
			timeout: CLIENT_ROOTS_TIMEOUT_MS,
		});
		paths = result.roots.map(clientFolder);
	} catch (error: unknown) {
		logStderr('roots/list', error);
		logRootsSource('from client: rejected (NO_WORKSPACE)');
		throw new NoWorkspaceError({ message: NO_CLIENT_ROOTS_MESSAGE, cause: error });
	}
	if (paths.length === 0) {
		logRootsSource('from client: none (NO_WORKSPACE)');
		throw new NoWorkspaceError({ message: NO_CLIENT_ROOTS_MESSAGE });
	}
	logRootsSource(`from client: ${JSON.stringify(paths)}`);
	return paths;
};

// The lookup promise is its own identity: list_changed or a newer lookup retires it.
const assertCurrent = (server: McpServer, lookup: Promise<string[]>): void => {
	if (clientRootsByServer.get(server) !== lookup) {
		logRootsSource('lookup superseded: this call was refused (NO_WORKSPACE)');
		throw new NoWorkspaceError({ message: WORKSPACE_CHANGED_MESSAGE });
	}
};

/**
 * The folders a tool may act on: the client's MCP roots when it declares roots, else the env roots,
 * else the server's working folder. Call the returned getter inside the disk queue: it refuses
 * when the lookup was retired while this call waited.
 */
export const allowedWorkspaceRoots = async (server: McpServer): Promise<() => string[]> => {
	let clientRoots = clientRootsByServer.get(server);
	if (clientRoots === undefined) {
		server.server.setNotificationHandler('notifications/roots/list_changed', () => {
			clientRootsByServer.delete(server);
		});
		// A failure is never kept, so the next call asks again; a retired failure gets the
		// workspace-changed advice and leaves the newer lookup alone.
		const fetched: Promise<string[]> = fetchClientRoots(server).catch((error: unknown) => {
			assertCurrent(server, fetched);
			clientRootsByServer.delete(server);
			throw error;
		});
		clientRootsByServer.set(server, fetched);
		clientRoots = fetched;
	}
	const lookup = clientRoots;
	const roots = await lookup;
	return () => {
		assertCurrent(server, lookup);
		return roots;
	};
};
