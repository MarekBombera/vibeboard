import * as vscode from 'vscode';

import {
	COPY_FRAME_REFERENCE_COMMAND,
	COPY_STARTER_PROMPT_COMMAND,
	DELETE_FRAME_COMMAND,
	DESIGN_SKILLS_COMMAND,
	EXPORT_HANDOFF_COMMAND,
	GET_STARTED_COMMAND,
	GO_TO_COMMAND,
	INSTALL_DESIGN_SKILL_COMMAND,
	OPEN_ARTBOARD_COMMAND,
	OPEN_IN_NEW_WINDOW_COMMAND,
	OPEN_PAGE_COMMAND,
	PANEL_COMMANDS,
	RELOAD_FROM_DISK_COMMAND,
	RENAME_FRAME_COMMAND,
	REVEAL_DESIGN_FOLDER_COMMAND,
	START_ACTION_COMMANDS,
} from './commands/commandIds';
import { copyStarterPrompt } from './commands/copyStarterPrompt';
import { installDesignSkill, showDesignSkills } from './commands/designSkills';
import { exportHandoff } from './commands/exportHandoff';
import { copyFrameReference, runFrameTitleAction } from './commands/frameTitleMenu';
import { getStarted } from './commands/getStarted';
import { type GoToPorts, openPageCommand, readGoToPages, runGoTo } from './commands/goTo';
import { reloadFromDisk } from './commands/reloadFromDisk';
import { revealDesignFolder } from './commands/revealDesignFolder';
import {
	installStableServer,
	refreshAgentConnect,
	refreshOnTerminalEnd,
	registerAgentConnect,
} from './host/agentConnectView';
import { syncAgentSkill } from './host/agentSkill';
import {
	activateFrameFromChrome,
	placeFrameFromChrome,
	saveFrameHeightsFromChrome,
} from './host/artboardDisk';
import { handleOpenArtboard } from './host/handleOpenArtboard';
import { migrateLegacyDesignFolders } from './host/hostFs';
import { clearEditHistories } from './host/editHistory';
import { answerCommentRequest } from './host/panelComments';
import { answerEditRequest, answerHistoryRequest } from './host/panelEdit';
import { answerAssetRequest } from './host/panelAssets';
import { answerClipboardRead, createPasteConsent } from './host/panelClipboard';
import { answerFrameRequest } from './host/panelFrames';
import { answerPageRequest } from './host/panelPages';
import { refreshPanel } from './host/refreshPanel';
import { openPageFromSidebar } from './host/sidebarPages';
import { registerSidebarHome, setSidebarMcpStatus } from './host/sidebarHomeView';
import { refreshSidebarPages, registerSidebar } from './host/sidebarView';
import { disposeArtboardWatcher, replaceArtboardWatcher } from './host/watchArtboardDisk';
import { registerVibeboardMcp } from './mcp/registerVibeboardMcp';
import {
	isArtboardPanelFocused,
	createPanelPorts,
	postFrameActionToPanel,
	postPanelCommandToPanel,
	postRevealFrameToPanel,
	postUiStatusToPanel,
	setArtboardPanelHandlers,
} from './panel/openArtboardPanel';

export const activate = async (context: vscode.ExtensionContext): Promise<void> => {
	const outputChannel = vscode.window.createOutputChannel('Vibeboard');
	const ports = createPanelPorts(outputChannel);
	// One per window: the first frame paste in this workspace asks once (panelClipboard.ts).
	const isPasteAllowed = createPasteConsent({
		memento: context.workspaceState,
		confirm: ports.confirmModal,
		log: ports.log,
	});
	context.subscriptions.push(outputChannel, { dispose: disposeArtboardWatcher });
	registerSidebar({ context, ports });
	registerSidebarHome({
		context,
		ports,
		onVisible: refreshAgentConnect,
		onAgentStatus: (agentStatus) => {
			postUiStatusToPanel({ agentStatus });
		},
	});
	registerAgentConnect({ context, outputChannel, ports });

	// The panel and the sidebar's MCP row report the same registration at the same moments.
	const reportMcpAvailable = (mcpAvailable: boolean): void => {
		postUiStatusToPanel({ mcpAvailable });
		setSidebarMcpStatus({ mcpAvailable });
	};

	const syncHostRuntime = async (rearmMarker: boolean): Promise<void> => {
		// TODO(1.0): remove .cursor-design migration
		await migrateLegacyDesignFolders(outputChannel);
		const mcpAvailable = registerVibeboardMcp({ context, outputChannel });
		reportMcpAvailable(mcpAvailable);
		// Every editor, whatever the registration result: the CLI agents' entries point at this copy.
		void installStableServer({ extensionUri: context.extensionUri, outputChannel });
		if (mcpAvailable && vscode.cursor?.mcp) {
			// Cursor reads ~/.cursor/skills/; every agent also gets the skill as MCP instructions.
			void syncAgentSkill({ extensionUri: context.extensionUri, outputChannel });
		}
		replaceArtboardWatcher({ context, ports, rearmMarker });
		refreshSidebarPages();
		refreshAgentConnect();
	};

	const openPage = (pageId: unknown): Promise<boolean> =>
		openPageFromSidebar({
			pageId,
			ports,
			openPanel: () => handleOpenArtboard({ context, ports }),
			showError: (message) => {
				void vscode.window.showErrorMessage(message);
			},
		});

	const goToPorts: GoToPorts = {
		workspaceRoot: ports.workspaceRoot,
		isTrusted: ports.isTrusted,
		read: () => readGoToPages({ ports }),
		pick: async ({ items, placeHolder }) => {
			const picked = await vscode.window.showQuickPick(
				items.map((item) =>
					item.kind === 'separator'
						? { label: item.label, kind: vscode.QuickPickItemKind.Separator }
						: { label: item.label, description: item.description, target: item.target },
				),
				{ placeHolder },
			);
			return picked !== undefined && 'target' in picked ? picked.target : undefined;
		},
		openPage,
		// openPage ran refreshPanel first, so the page's canvas:updated is sent or held ahead of it.
		reveal: ({ pageId, frameId }) => {
			postRevealFrameToPanel({ type: 'panel:reveal-frame', pageId, frameId });
		},
		showInfo: (message) => {
			void vscode.window.showInformationMessage(message);
		},
		showError: (message) => {
			void vscode.window.showErrorMessage(message);
		},
	};

	const goTo = (pagesOnly: boolean, scope = 'goTo'): void => {
		void runGoTo({ pagesOnly, ports: goToPorts }).catch((error: unknown) => {
			ports.log(scope, error);
		});
	};

	setArtboardPanelHandlers({
		onVisible: () => {
			void refreshPanel({ ports });
		},
		onViewState: refreshSidebarPages,
		onFramePlace: (value) => {
			void placeFrameFromChrome({ value, ports })
				.then((errorMessage) => refreshPanel({ ports, errorMessage }))
				.catch((error: unknown) => {
					ports.log('extension.framePlace', error);
				});
		},
		onFrameHeights: (value) => {
			void saveFrameHeightsFromChrome({ value, ports });
		},
		onFrameActivate: (value) => {
			void activateFrameFromChrome({ value, ports }).then(async (changed) => {
				if (changed) {
					await refreshPanel({ ports });
				}
			});
		},
		onEditRequest: (value) => {
			void answerEditRequest({ value, ports });
		},
		onHistoryRequest: (value) => {
			void answerHistoryRequest({ value, ports });
		},
		onCommentRequest: (value) => {
			void answerCommentRequest({
				value,
				ports,
				onPickOutdated: () => {
					void refreshPanel({ ports, reload: true });
				},
			});
		},
		onPageRequest: (value) => {
			void answerPageRequest({ value, ports });
		},
		onFrameRequest: (value) => {
			void answerFrameRequest({ value, ports });
		},
		onAssetRequest: (value) => {
			void answerAssetRequest({ value, ports });
		},
		// panelClipboard.ts gates it on trust, panel focus and the workspace's paste consent.
		onClipboardRead: (requestId) => {
			void answerClipboardRead({
				requestId,
				readText: async () => vscode.env.clipboard.readText(),
				isFocused: isArtboardPanelFocused,
				isPasteAllowed,
				ports,
			});
		},
		onReload: () => {
			void reloadFromDisk({ context, ports });
		},
		// No trust gate here: runGoTo owns it.
		onGoTo: () => {
			goTo(false, 'panel.goTo');
		},
		// No trust gate: none of the three commands touches disk.
		onStartAction: (action) => {
			void vscode.commands
				.executeCommand(START_ACTION_COMMANDS[action])
				.then(undefined, (error: unknown) => {
					ports.log('panel.startAction', error);
				});
		},
	});

	if (vscode.workspace.isTrusted) {
		await syncHostRuntime(false);
	} else {
		reportMcpAvailable(false);
	}

	context.subscriptions.push(
		vscode.workspace.onDidGrantWorkspaceTrust(() => {
			void syncHostRuntime(false);
		}),
		vscode.workspace.onDidChangeWorkspaceFolders(() => {
			// ponytail: any folder change clears all undo history, not only a new first folder.
			// Upgrade path: clear only when firstWorkspaceFolder changes.
			clearEditHistories();
			if (!vscode.workspace.isTrusted) {
				reportMcpAvailable(false);
				refreshSidebarPages();
				replaceArtboardWatcher({ context, ports, rearmMarker: true });
				void refreshPanel({ ports });
			} else {
				void syncHostRuntime(true).then(() => refreshPanel({ ports }));
			}
		}),
		vscode.commands.registerCommand(OPEN_ARTBOARD_COMMAND, () => {
			void handleOpenArtboard({ context, ports });
		}),
		vscode.commands.registerCommand(OPEN_IN_NEW_WINDOW_COMMAND, () => {
			void handleOpenArtboard({ context, ports, newWindow: true });
		}),
		vscode.commands.registerCommand(OPEN_PAGE_COMMAND, (arg: unknown) => {
			openPageCommand({ arg, openPage: (pageId) => void openPage(pageId), goTo });
		}),
		vscode.commands.registerCommand(GO_TO_COMMAND, () => {
			goTo(false);
		}),
		...Object.entries(PANEL_COMMANDS).map(([commandId, command]) =>
			vscode.commands.registerCommand(commandId, () => {
				postPanelCommandToPanel(command);
			}),
		),
		vscode.commands.registerCommand(REVEAL_DESIGN_FOLDER_COMMAND, () => {
			void revealDesignFolder(outputChannel);
		}),
		vscode.commands.registerCommand(EXPORT_HANDOFF_COMMAND, () => {
			void exportHandoff(outputChannel);
		}),
		vscode.commands.registerCommand(RELOAD_FROM_DISK_COMMAND, () => {
			void reloadFromDisk({ context, ports });
		}),
		vscode.commands.registerCommand(COPY_STARTER_PROMPT_COMMAND, () => {
			void copyStarterPrompt(ports);
		}),
		vscode.commands.registerCommand(DESIGN_SKILLS_COMMAND, () =>
			showDesignSkills({ ports, onTerminal: refreshOnTerminalEnd }),
		),
		vscode.commands.registerCommand(INSTALL_DESIGN_SKILL_COMMAND, (arg: unknown) => {
			installDesignSkill({ arg, ports, onTerminal: refreshOnTerminalEnd });
		}),
		vscode.commands.registerCommand(GET_STARTED_COMMAND, () => {
			void getStarted({ context, ports });
		}),
		vscode.commands.registerCommand(RENAME_FRAME_COMMAND, (menuContext: unknown) => {
			runFrameTitleAction({
				action: 'rename',
				context: menuContext,
				post: postFrameActionToPanel,
				log: ports.log,
			});
		}),
		vscode.commands.registerCommand(DELETE_FRAME_COMMAND, (menuContext: unknown) => {
			runFrameTitleAction({
				action: 'delete',
				context: menuContext,
				post: postFrameActionToPanel,
				log: ports.log,
			});
		}),
		vscode.commands.registerCommand(COPY_FRAME_REFERENCE_COMMAND, (menuContext: unknown) => {
			void copyFrameReference({
				context: menuContext,
				ports,
				notify: {
					info: (text) => {
						void vscode.window.showInformationMessage(text);
					},
					error: (text) => {
						void vscode.window.showErrorMessage(text);
					},
				},
			});
		}),
	);
};

export const deactivate = (): void => {};
