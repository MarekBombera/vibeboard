import type { PanelCommand, StartAction } from '../webview/hostMessages';

export const OPEN_ARTBOARD_COMMAND = 'vibeboard.openArtboard' as const;

export const OPEN_IN_NEW_WINDOW_COMMAND = 'vibeboard.openInNewWindow' as const;

export const REVEAL_DESIGN_FOLDER_COMMAND = 'vibeboard.revealDesignFolder' as const;

export const EXPORT_HANDOFF_COMMAND = 'vibeboard.exportHandoff' as const;

export const RELOAD_FROM_DISK_COMMAND = 'vibeboard.reloadFromDisk' as const;

export const OPEN_PAGE_COMMAND = 'vibeboard.openPage' as const;

export const GO_TO_COMMAND = 'vibeboard.goTo' as const;

export const CONNECT_CLAUDE_CODE_COMMAND = 'vibeboard.connectClaudeCode' as const;

export const CONNECT_CODEX_COMMAND = 'vibeboard.connectCodex' as const;

export const CONNECT_GEMINI_COMMAND = 'vibeboard.connectGemini' as const;

export const CONNECT_COPILOT_COMMAND = 'vibeboard.connectCopilot' as const;

export const CONNECT_QWEN_COMMAND = 'vibeboard.connectQwen' as const;

export const CONNECT_OPENCODE_COMMAND = 'vibeboard.connectOpenCode' as const;

export const CONNECT_GROK_COMMAND = 'vibeboard.connectGrok' as const;

export const COPY_AGENT_SETUP_COMMAND = 'vibeboard.copyAgentSetup' as const;

export const COPY_AGENT_RULE_COMMAND = 'vibeboard.copyAgentRule' as const;

export const COPY_STARTER_PROMPT_COMMAND = 'vibeboard.copyStarterPrompt' as const;

export const GET_STARTED_COMMAND = 'vibeboard.getStarted' as const;

export const DESIGN_SKILLS_COMMAND = 'vibeboard.designSkills' as const;

// 13q: run from the sidebar's Install and the Design Skills list; hidden from the palette.
export const INSTALL_DESIGN_SKILL_COMMAND = 'vibeboard.installDesignSkill' as const;

// 13l, 13f2: the frame title's webview context menu; hidden from the palette.
export const RENAME_FRAME_COMMAND = 'vibeboard.renameFrame' as const;

export const DELETE_FRAME_COMMAND = 'vibeboard.deleteFrame' as const;

export const COPY_FRAME_REFERENCE_COMMAND = 'vibeboard.copyFrameReference' as const;

// VS Code's generated focus command for the `vibeboard.home` view.
const HOME_VIEW_FOCUS_COMMAND = 'vibeboard.home.focus' as const;

// 13g2: the palette's panel commands, each to the panel:command its key's action runs. Shown only
// while the panel is the active editor (package.json).
export const PANEL_COMMANDS = {
	'vibeboard.fitAll': 'fit-all',
	'vibeboard.modeInteract': 'mode-interact',
	'vibeboard.modeEdit': 'mode-edit',
	'vibeboard.modeComment': 'mode-comment',
	'vibeboard.toggleComments': 'comments-panel',
	'vibeboard.copyOpenComments': 'copy-open-comments',
	'vibeboard.showShortcuts': 'shortcuts',
} as const satisfies Record<string, PanelCommand>;

// The one map from a panel empty-state action to the command it runs.
export const START_ACTION_COMMANDS = {
	connect: HOME_VIEW_FOCUS_COMMAND,
	'copy-prompt': COPY_STARTER_PROMPT_COMMAND,
	tour: GET_STARTED_COMMAND,
} as const satisfies Record<StartAction, string>;
