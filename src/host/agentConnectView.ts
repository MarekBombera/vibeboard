import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

import {
	CONNECT_CLAUDE_CODE_COMMAND,
	CONNECT_CODEX_COMMAND,
	COPY_AGENT_SETUP_COMMAND,
} from '../commands/commandIds';
import { isErrno } from '../disk/errors';
import { layoutEntryKind, readUtf8IfExists } from '../disk/layoutFs';
import type { PanelPorts } from '../panel/openArtboardPanel';
import {
	type ClaudeRead,
	type CliStatus,
	type CodexRead,
	type ConnectAgent,
	CLAUDE_CODE_CLI_CONTEXT_KEY,
	CLAUDE_CODE_ENTRY_CONTEXT_KEY,
	CODEX_CLI_CONTEXT_KEY,
	CODEX_ENTRY_CONTEXT_KEY,
	CONNECT_FAILED_MESSAGE,
	COPIED_SETUP_MESSAGE,
	COPY_FAILED_MESSAGE,
	NO_TRUSTED_FOLDER_MESSAGE,
	claudeConfigPath,
	claudeEntryFromText,
	codexConfigPath,
	codexEntryFromText,
	configReadFailedLine,
	connectCommand,
	connectRefusal,
	copySetupText,
	createReadCache,
	findOnPath,
	findProjectRoot,
	readFailureReason,
	stableServerPath,
	terminalPathArg,
} from './agentConnect';
import { firstWorkspaceFolder, logDiskError } from './hostFs';
import { syncStableServer } from './stableServer';

type ConnectState = {
	extensionUri: vscode.Uri;
	outputChannel: vscode.OutputChannel;
	ports: PanelPorts;
};

const AGENTS: Record<
	ConnectAgent,
	{ entryKey: string; cliKey: string; cliName: 'claude' | 'codex'; terminalName: string }
> = {
	claude: {
		entryKey: CLAUDE_CODE_ENTRY_CONTEXT_KEY,
		cliKey: CLAUDE_CODE_CLI_CONTEXT_KEY,
		cliName: 'claude',
		terminalName: 'Vibeboard: Connect Claude Code',
	},
	codex: {
		entryKey: CODEX_ENTRY_CONTEXT_KEY,
		cliKey: CODEX_CLI_CONTEXT_KEY,
		cliName: 'codex',
		terminalName: 'Vibeboard: Connect Codex',
	},
};

let state: ConnectState | undefined;
// Last started wins: a refresh that finishes after a newer one started sets nothing.
let refreshGeneration = 0;
const connectTerminals = new Set<vscode.Terminal>();

/** Syncs the stable server copy; logs a failure, never shows it or rethrows. */
export const installStableServer = async ({
	extensionUri,
	outputChannel,
}: {
	extensionUri: vscode.Uri;
	outputChannel: vscode.OutputChannel;
}): Promise<void> => {
	try {
		await syncStableServer({
			extensionRoot: extensionUri.fsPath,
			home: homedir(),
			bundled: process.env.VIBEBOARD_VERSION ?? '0.0.0',
			log: (line) => {
				outputChannel.appendLine(line);
			},
		});
	} catch (error: unknown) {
		logDiskError({ scope: 'stableServer.sync', error, outputChannel });
	}
};

const trustedFolder = (): vscode.WorkspaceFolder | undefined =>
	vscode.workspace.isTrusted ? firstWorkspaceFolder() : undefined;

// Plain readFile, not readUtf8IfExists: a config a dotfile manager symlinked must still read.
const readConfigText = async (filePath: string): Promise<string | undefined> => {
	try {
		return await readFile(filePath, 'utf8');
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return undefined;
		}
		throw error;
	}
};

const realFolder = async (folderPath: string): Promise<string> => {
	try {
		return await realpath(folderPath);
	} catch {
		return folderPath;
	}
};

const readText = (filePath: string): Promise<string | undefined> =>
	readUtf8IfExists({ filePath, relativePath: path.basename(filePath) });

// stat follows a link, as readFile does.
// ponytail: a rewrite within one mtime tick that keeps the size reads as unchanged until the next
// write. Upgrade path: hash the text (still cheaper than the parse).
const configStamp = async (filePath: string): Promise<string> => {
	try {
		const { mtimeMs, size } = await stat(filePath);
		return `${mtimeMs}:${size}`;
	} catch (error: unknown) {
		if (isErrno(error, 'ENOENT')) {
			return 'missing';
		}
		throw error;
	}
};

const cachedRead = createReadCache();

const readAgent = async (
	agent: ConnectAgent,
	folder: vscode.WorkspaceFolder,
): Promise<ClaudeRead | CodexRead> => {
	const home = homedir();
	try {
		const configPath =
			agent === 'codex'
				? codexConfigPath({ env: process.env, home })
				: claudeConfigPath({ env: process.env, home });
		const projectRoot =
			agent === 'codex'
				? ''
				: await findProjectRoot({
						folder: await realFolder(folder.uri.fsPath),
						entryKind: layoutEntryKind,
						readText,
					});
		return await cachedRead({
			agent,
			key: [configPath, await configStamp(configPath), projectRoot, home].join('\0'),
			read: async () => {
				const text = await readConfigText(configPath);
				return agent === 'codex'
					? codexEntryFromText({ text, home })
					: claudeEntryFromText({ text, projectRoot, home });
			},
		});
	} catch (error: unknown) {
		return { failed: readFailureReason(error) };
	}
};

const isRunnable = async (filePath: string): Promise<boolean> => {
	try {
		await access(filePath, constants.X_OK);
		return (await stat(filePath)).isFile();
	} catch {
		return false;
	}
};

// D3: a PATH lookup, never a shell or the CLI itself.
// ponytail: a CLI reached only through a shell alias or function, or installed after the editor
// started into a folder that was not yet on PATH, reads as missing ("connect anyway" still works:
// a new terminal loads the fresh shell PATH). Upgrade path: ask the login shell
// (`$SHELL -ilc 'command -v claude'`) when PATH misses.
const cliStatus = async (agent: ConnectAgent): Promise<CliStatus> =>
	(await findOnPath({
		name: AGENTS[agent].cliName,
		// Node's process.env ignores key case on Windows, so a `Path` key is found.
		pathEnv: process.env.PATH ?? '',
		pathExt: process.env.PATHEXT,
		platform: process.platform,
		isRunnable,
	}))
		? 'found'
		: 'missing';

const setContext = async (key: string, value: string): Promise<void> => {
	await vscode.commands.executeCommand('setContext', key, value);
};

// A failed read keeps the key as it was; the config's contents never reach the log.
const applyRead = async ({
	agent,
	read,
	outputChannel,
}: {
	agent: ConnectAgent;
	read: ClaudeRead | CodexRead;
	outputChannel: vscode.OutputChannel;
}): Promise<void> => {
	if ('failed' in read) {
		outputChannel.appendLine(configReadFailedLine({ agent, reason: read.failed }));
		return;
	}
	await setContext(AGENTS[agent].entryKey, read.status);
};

const refreshOnce = async (current: ConnectState): Promise<void> => {
	const folder = trustedFolder();
	if (folder === undefined) {
		return;
	}
	refreshGeneration += 1;
	const generation = refreshGeneration;
	const agents: ConnectAgent[] = ['claude', 'codex'];
	const [reads, clis] = await Promise.all([
		Promise.all(agents.map((agent) => readAgent(agent, folder))),
		Promise.all(agents.map(cliStatus)),
	]);
	if (generation !== refreshGeneration) {
		return;
	}
	await Promise.all(
		agents.flatMap((agent, index) => {
			const read = reads[index];
			return [
				read === undefined
					? Promise.resolve()
					: applyRead({ agent, read, outputChannel: current.outputChannel }),
				setContext(AGENTS[agent].cliKey, clis[index] ?? 'missing'),
			];
		}),
	);
};

/** Re-reads both agents' entries and CLIs into the sidebar context keys; a no-op before register. */
export const refreshAgentConnect = (): void => {
	const current = state;
	if (current === undefined) {
		return;
	}
	void refreshOnce(current).catch((error: unknown) => {
		logDiskError({ scope: 'agentConnect.refresh', error, outputChannel: current.outputChannel });
	});
};

// ponytail: a sync that hangs (a slow network home) makes Connect wait with no feedback; upgrade
// path: a progress notification.
const connect = async (current: ConnectState, agent: ConnectAgent): Promise<void> => {
	const folder = trustedFolder();
	const serverPath = stableServerPath(homedir());
	const pathArg = terminalPathArg(serverPath);
	let serverExists = true;
	let read: ClaudeRead | CodexRead | undefined;
	if (folder !== undefined && pathArg !== undefined) {
		// The same sync as activate: a first install, or a Connect before activate's sync
		// finished, still gets the copy.
		await installStableServer(current);
		// stat follows a link: a user who linked mcp.cjs to their own build still has a server, and
		// a dangling link has none. Any stat failure reads as missing.
		serverExists = (await stat(serverPath).catch(() => undefined))?.isFile() === true;
		if (serverExists) {
			read = await readAgent(agent, folder);
		}
	}
	const configReadFailed = read !== undefined && 'failed' in read;
	if (read !== undefined && 'failed' in read) {
		current.outputChannel.appendLine(configReadFailedLine({ agent, reason: read.failed }));
	}
	const refusal = connectRefusal({
		agent,
		hasTrustedFolder: folder !== undefined,
		pathArg,
		serverExists,
		configReadFailed,
	});
	if (refusal !== undefined) {
		void vscode.window.showErrorMessage(refusal);
		return;
	}
	// connectRefusal covered each of these; the check narrows the types.
	if (folder === undefined || pathArg === undefined || read === undefined || 'failed' in read) {
		return;
	}
	await setContext(AGENTS[agent].entryKey, read.status);
	// Claude resolves the same project root from any folder inside the repo.
	const terminal = vscode.window.createTerminal({
		name: AGENTS[agent].terminalName,
		cwd: folder.uri,
	});
	connectTerminals.add(terminal);
	terminal.show();
	// Typed, never run: the user reads it and presses Enter.
	terminal.sendText(
		connectCommand({
			agent,
			status: read.status,
			scopes: 'scopes' in read ? read.scopes : [],
			pathArg,
		}),
		false,
	);
};

const runConnect = (current: ConnectState, agent: ConnectAgent): void => {
	void connect(current, agent).catch((error: unknown) => {
		logDiskError({ scope: 'agentConnect.connect', error, outputChannel: current.outputChannel });
		void vscode.window.showErrorMessage(CONNECT_FAILED_MESSAGE);
	});
};

// No sync or copy check: the snippet names the path, which exists once the extension activated.
const copySetup = async (current: ConnectState): Promise<void> => {
	const folder = trustedFolder();
	if (folder === undefined) {
		void vscode.window.showErrorMessage(NO_TRUSTED_FOLDER_MESSAGE);
		return;
	}
	try {
		await current.ports.writeClipboard(
			copySetupText({ serverPath: stableServerPath(homedir()), folder: folder.uri.fsPath }),
		);
	} catch (error: unknown) {
		logDiskError({ scope: 'agentConnect.copy', error, outputChannel: current.outputChannel });
		void vscode.window.showErrorMessage(COPY_FAILED_MESSAGE);
		return;
	}
	void vscode.window.showInformationMessage(COPIED_SETUP_MESSAGE);
};

// ponytail: without shell integration the status updates only on terminal close, the home view
// shown again, or a window refocus; upgrade path: a timed refresh while a connect terminal is open.
export const registerAgentConnect = ({
	context,
	outputChannel,
	ports,
}: {
	context: vscode.ExtensionContext;
	outputChannel: vscode.OutputChannel;
	ports: PanelPorts;
}): void => {
	const current: ConnectState = { extensionUri: context.extensionUri, outputChannel, ports };
	state = current;
	context.subscriptions.push(
		vscode.window.onDidChangeWindowState(({ focused }) => {
			if (focused) {
				refreshAgentConnect();
			}
		}),
		vscode.window.onDidEndTerminalShellExecution(({ terminal }) => {
			if (connectTerminals.has(terminal)) {
				refreshAgentConnect();
			}
		}),
		vscode.window.onDidCloseTerminal((terminal) => {
			if (connectTerminals.delete(terminal)) {
				refreshAgentConnect();
			}
		}),
		vscode.commands.registerCommand(CONNECT_CLAUDE_CODE_COMMAND, () => {
			runConnect(current, 'claude');
		}),
		vscode.commands.registerCommand(CONNECT_CODEX_COMMAND, () => {
			runConnect(current, 'codex');
		}),
		vscode.commands.registerCommand(COPY_AGENT_SETUP_COMMAND, () => {
			void copySetup(current);
		}),
		{
			dispose: () => {
				if (state === current) {
					state = undefined;
				}
				connectTerminals.clear();
			},
		},
	);
};
