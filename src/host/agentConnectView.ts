import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

import { COPY_AGENT_RULE_COMMAND, COPY_AGENT_SETUP_COMMAND } from '../commands/commandIds';
import { isErrno } from '../disk/errors';
import { layoutEntryKind, readUtf8IfExists } from '../disk/layoutFs';
import { VIBEBOARD_VERSION } from '../mcp/mcpIdentity';
import type { PanelPorts } from '../panel/openArtboardPanel';
import {
	type AgentRuleRead,
	type CliStatus,
	type ConnectAgent,
	AGENT_RULE_FILES,
	AGENT_RULE_TEXT,
	AGENT_SPECS,
	CONNECT_AGENTS,
	CONNECT_FAILED_MESSAGE,
	COPIED_RULE_MESSAGE,
	COPIED_SETUP_MESSAGE,
	COPY_FAILED_MESSAGE,
	COPY_RULE_FAILED_MESSAGE,
	NO_TRUSTED_FOLDER_MESSAGE,
	agentRuleReadFailedLine,
	agentRuleStatus,
	configReadFailedLine,
	connectRefusal,
	copySetupText,
	createReadCache,
	findOnPath,
	readFailureReason,
	restartHintMessage,
	stableServerPath,
	terminalPathArg,
} from './agentConnect';
import { type EntryRead, findProjectRoot, readEntry } from './agentEntries';
import { installedDesignSkills } from './designSkillStatus';
import { logDiskError, trustedFolder } from './hostFs';
import { agentUpdatesFromReads } from './sidebarHome';
import {
	setSidebarAgentRule,
	setSidebarAgents,
	setSidebarInstalledSkills,
} from './sidebarHomeView';
import { syncStableServer } from './stableServer';

type ConnectState = {
	extensionUri: vscode.Uri;
	outputChannel: vscode.OutputChannel;
	ports: PanelPorts;
};

let state: ConnectState | undefined;
// Last started wins: a refresh that finishes after a newer one started sets nothing.
let refreshGeneration = 0;
// Connect's and the design skills' install terminals: their end may change what a refresh reads.
const watchedTerminals = new Set<vscode.Terminal>();
// 13a restart hint: agents whose Connect this window typed, until a refresh sees them turn current.
// ponytail: a Connect whose entry was already current never turns current again, so it shows no
// hint and stays here; a window that did not start the Connect never hints.
const connectStarted = new Set<ConnectAgent>();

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
			bundled: VIBEBOARD_VERSION,
			log: (line) => {
				outputChannel.appendLine(line);
			},
		});
	} catch (error: unknown) {
		logDiskError({ scope: 'stableServer.sync', error, outputChannel });
	}
};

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

const cachedRead = createReadCache<EntryRead>();

// Async, not existsSync (rule 07): follows a link, and any stat failure reads as missing.
const pathExists = (filePath: string): Promise<boolean> =>
	stat(filePath).then(
		() => true,
		() => false,
	);

const readAgent = async (
	agent: ConnectAgent,
	folder: vscode.WorkspaceFolder,
): Promise<EntryRead> => {
	const home = homedir();
	const { configPath, format } = AGENT_SPECS[agent];
	try {
		const filePath = await configPath({ env: process.env, home, exists: pathExists });
		// Only Claude Code keys an entry by project.
		const projectRoot =
			format !== 'claude'
				? ''
				: await findProjectRoot({
						folder: await realFolder(folder.uri.fsPath),
						entryKind: layoutEntryKind,
						readText,
					});
		return await cachedRead({
			agent,
			key: [filePath, await configStamp(filePath), projectRoot, home].join('\0'),
			read: async () =>
				readEntry({ format, text: await readConfigText(filePath), home, projectRoot }),
		});
	} catch (error: unknown) {
		return { failed: readFailureReason(error) };
	}
};

// Each read catches its own failure, so one unreadable file never rejects the refresh. Only a
// regular file is read (stat follows a link): a FIFO or a device would block or never end, on
// every focus.
const readAgentRule = async (
	folder: vscode.WorkspaceFolder,
	file: string,
): Promise<AgentRuleRead> => {
	const filePath = path.join(folder.uri.fsPath, file);
	try {
		if (!(await stat(filePath)).isFile()) {
			return { failed: 'not a file' };
		}
		return await readConfigText(filePath);
	} catch (error: unknown) {
		return isErrno(error, 'ENOENT') ? undefined : { failed: readFailureReason(error) };
	}
};

// ponytail: an edit saved outside this editor shows on the next window focus.
const isAgentRuleFile = (filePath: string, folder: vscode.WorkspaceFolder): boolean =>
	path.dirname(filePath) === folder.uri.fsPath &&
	AGENT_RULE_FILES.some((file) => file.toLowerCase() === path.basename(filePath).toLowerCase());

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
// a new terminal loads the fresh shell PATH; the agents after Codex then show no row, only their
// palette command, 12e D2). A bare-name match may be an unrelated `grok` or `opencode` binary.
// Upgrade path: ask the login shell (`$SHELL -ilc 'command -v claude'`) when PATH misses.
const cliStatus = async (agent: ConnectAgent): Promise<CliStatus> =>
	(await findOnPath({
		name: AGENT_SPECS[agent].cliName,
		// Node's process.env ignores key case on Windows, so a `Path` key is found.
		pathEnv: process.env.PATH ?? '',
		pathExt: process.env.PATHEXT,
		platform: process.platform,
		isRunnable,
	}))
		? 'found'
		: 'missing';

const refreshOnce = async (current: ConnectState): Promise<void> => {
	const folder = trustedFolder();
	if (folder === undefined) {
		return;
	}
	refreshGeneration += 1;
	const generation = refreshGeneration;
	const [reads, clis, ruleReads, installedSkills] = await Promise.all([
		Promise.all(CONNECT_AGENTS.map((agent) => readAgent(agent, folder))),
		Promise.all(CONNECT_AGENTS.map(cliStatus)),
		Promise.all(AGENT_RULE_FILES.map((file) => readAgentRule(folder, file))),
		installedDesignSkills({
			folder: folder.uri.fsPath,
			home: homedir(),
			env: process.env,
			log: (line) => {
				current.outputChannel.appendLine(line);
			},
		}),
	]);
	if (generation !== refreshGeneration) {
		return;
	}
	for (const [index, agent] of CONNECT_AGENTS.entries()) {
		const read = reads[index];
		// The config never reaches the log, only the reason.
		if (read !== undefined && 'failed' in read) {
			current.outputChannel.appendLine(configReadFailedLine({ agent, reason: read.failed }));
		}
	}
	for (const [index, file] of AGENT_RULE_FILES.entries()) {
		const read = ruleReads[index];
		if (typeof read === 'object') {
			current.outputChannel.appendLine(agentRuleReadFailedLine({ file, reason: read.failed }));
		}
	}
	setSidebarInstalledSkills(installedSkills);
	const ruleStatus = agentRuleStatus(ruleReads);
	if (ruleStatus !== undefined) {
		setSidebarAgentRule(ruleStatus);
	}
	const connected = setSidebarAgents(agentUpdatesFromReads(reads, clis), connectStarted);
	for (const agent of connected) {
		connectStarted.delete(agent);
		void vscode.window.showInformationMessage(restartHintMessage(agent));
	}
};

/** Re-reads every agent's entry and CLI, and the installed design skills, into the sidebar; a no-op before register. */
export const refreshAgentConnect = (): void => {
	const current = state;
	if (current === undefined) {
		return;
	}
	void refreshOnce(current).catch((error: unknown) => {
		logDiskError({ scope: 'agentConnect.refresh', error, outputChannel: current.outputChannel });
	});
};

/** Refreshes when a command in this terminal ends, or it closes: an install may have finished. */
export const refreshOnTerminalEnd = (terminal: vscode.Terminal): void => {
	watchedTerminals.add(terminal);
};

// ponytail: a sync that hangs (a slow network home) makes Connect wait with no feedback; upgrade
// path: a progress notification.
const connect = async (current: ConnectState, agent: ConnectAgent): Promise<void> => {
	const folder = trustedFolder();
	const serverPath = stableServerPath(homedir());
	const pathArg = terminalPathArg(serverPath);
	let serverExists = true;
	let read: EntryRead | undefined;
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
	setSidebarAgents({ [agent]: { entry: read.status } });
	// Claude resolves the same project root from any folder inside the repo.
	const terminal = vscode.window.createTerminal({
		name: AGENT_SPECS[agent].terminalName,
		cwd: folder.uri,
	});
	watchedTerminals.add(terminal);
	connectStarted.add(agent);
	terminal.show();
	// Typed, never run: the user reads it and presses Enter.
	terminal.sendText(
		AGENT_SPECS[agent].command({ status: read.status, scopes: read.scopes, pathArg }),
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

// Hidden from the palette: the sidebar's Copy rule button runs it. No trust check: it only writes
// the clipboard.
const copyAgentRule = async (current: ConnectState): Promise<void> => {
	try {
		await current.ports.writeClipboard(`${AGENT_RULE_TEXT}\n`);
	} catch (error: unknown) {
		logDiskError({ scope: 'agentRule.copy', error, outputChannel: current.outputChannel });
		void vscode.window.showErrorMessage(COPY_RULE_FAILED_MESSAGE);
		return;
	}
	void vscode.window.showInformationMessage(COPIED_RULE_MESSAGE);
};

// ponytail: without shell integration the status updates only on terminal close, the home view
// shown again, or a window refocus; upgrade path: a timed refresh while a watched terminal is open.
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
			if (watchedTerminals.has(terminal)) {
				refreshAgentConnect();
			}
		}),
		vscode.window.onDidCloseTerminal((terminal) => {
			if (watchedTerminals.delete(terminal)) {
				refreshAgentConnect();
			}
		}),
		vscode.workspace.onDidSaveTextDocument(({ uri }) => {
			const folder = trustedFolder();
			if (folder !== undefined && isAgentRuleFile(uri.fsPath, folder)) {
				refreshAgentConnect();
			}
		}),
		...CONNECT_AGENTS.map((agent) =>
			vscode.commands.registerCommand(AGENT_SPECS[agent].commandId, () => {
				runConnect(current, agent);
			}),
		),
		vscode.commands.registerCommand(COPY_AGENT_SETUP_COMMAND, () => {
			void copySetup(current);
		}),
		vscode.commands.registerCommand(COPY_AGENT_RULE_COMMAND, () => {
			void copyAgentRule(current);
		}),
		{
			dispose: () => {
				if (state === current) {
					state = undefined;
				}
				watchedTerminals.clear();
				connectStarted.clear();
			},
		},
	);
};
