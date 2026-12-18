import { homedir } from 'node:os';
import * as vscode from 'vscode';

import { installedDesignSkills } from '../host/designSkillStatus';
import { trustedFolder } from '../host/hostFs';
import type { PanelPorts } from '../panel/openArtboardPanel';
import {
	DESIGN_SKILLS,
	creditLine,
	designSkillById,
	githubText,
} from '../webview/sidebar/designSkills';

const NO_TRUSTED_FOLDER_SKILL_MESSAGE = 'Open a trusted folder to install a design skill.';

const TERMINAL_FAILED_MESSAGE = 'Could not open a terminal. Check the Output panel: Vibeboard.';

const OPEN_ON_GITHUB = 'Open on GitHub';

// The text typed is always the shipped `installCommand`, never taken from a message (13q-D1).
export const installDesignSkill = ({
	arg,
	ports,
	onTerminal,
}: {
	arg: unknown;
	ports: PanelPorts;
	onTerminal: (terminal: vscode.Terminal) => void;
}): void => {
	const skill = typeof arg === 'string' ? designSkillById(arg) : undefined;
	if (skill === undefined) {
		ports.log('commands.installDesignSkill', new Error('Unknown design skill.'));
		return;
	}
	const folder = trustedFolder();
	if (folder === undefined) {
		void vscode.window.showErrorMessage(NO_TRUSTED_FOLDER_SKILL_MESSAGE);
		return;
	}
	try {
		// The folder: `npx impeccable install` runs from the project root, and `npx skills add`
		// installs into the project by default.
		const terminal = vscode.window.createTerminal({
			name: `Vibeboard: Install ${skill.name}`,
			cwd: folder.uri,
		});
		onTerminal(terminal);
		terminal.show();
		// Typed, never run: the user reads it and presses Enter.
		terminal.sendText(skill.installCommand, false);
	} catch (error) {
		ports.log('commands.installDesignSkill', error);
		void vscode.window.showErrorMessage(TERMINAL_FAILED_MESSAGE);
		return;
	}
	// The command is already typed, so a failure here is only logged, never the terminal error.
	void Promise.resolve(
		vscode.window.showInformationMessage(
			`Typed the ${skill.name} install command in the terminal. Review it, then press Enter to run it. ${creditLine(skill)}. ${skill.license}. ${githubText(skill)}`,
			OPEN_ON_GITHUB,
		),
	)
		.then(async (choice) => {
			if (choice !== OPEN_ON_GITHUB) {
				return;
			}
			const opened = await vscode.env.openExternal(vscode.Uri.parse(skill.githubUrl));
			if (!opened) {
				ports.log('commands.installDesignSkill', new Error('openExternal declined the link.'));
			}
		})
		.catch((error: unknown) => {
			ports.log('commands.installDesignSkill', error);
		});
};

const installedIds = async (ports: PanelPorts): Promise<string[]> => {
	const folder = trustedFolder();
	return folder === undefined
		? []
		: await installedDesignSkills({
				folder: folder.uri.fsPath,
				home: homedir(),
				env: process.env,
				log: (line) => {
					ports.log('commands.designSkills', new Error(line));
				},
			});
};

/** The palette's Design Skills list (13q-D5: plain quick pick); a pick installs it. */
export const showDesignSkills = async ({
	ports,
	onTerminal,
}: {
	ports: PanelPorts;
	onTerminal: (terminal: vscode.Terminal) => void;
}): Promise<void> => {
	try {
		const installed = await installedIds(ports);
		const items: (vscode.QuickPickItem & { skillId: string })[] = DESIGN_SKILLS.map((skill) => ({
			label: skill.name,
			description: installed.includes(skill.id) ? `${skill.license} · Installed` : skill.license,
			detail: `${creditLine(skill)} · ${githubText(skill)} · ${skill.summary}`,
			skillId: skill.id,
		}));
		const picked = await vscode.window.showQuickPick(items, {
			placeHolder: 'Install a design skill (typed into a terminal, you press Enter)',
			matchOnDescription: true,
			matchOnDetail: true,
		});
		if (picked !== undefined) {
			installDesignSkill({ arg: picked.skillId, ports, onTerminal });
		}
	} catch (error) {
		ports.log('commands.designSkills', error);
	}
};
