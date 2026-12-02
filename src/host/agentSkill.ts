import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';
import type * as vscode from 'vscode';

import { ensureDir, layoutEntryKind, readUtf8IfExists, writeUtf8 } from '../disk/layoutFs';
import { logDiskError } from './hostFs';

const SKILL_PATH_SEGMENTS = ['skills', 'vibeboard', 'SKILL.md'] as const;

type SyncAgentSkillArgs = {
	extensionUri: vscode.Uri;
	outputChannel: vscode.OutputChannel;
	// Tests pass a temp folder; the extension uses the real home.
	home?: string;
};

const syncOnce = async ({
	extensionUri,
	outputChannel,
	home,
}: SyncAgentSkillArgs): Promise<void> => {
	try {
		const bundled = await readFile(path.join(extensionUri.fsPath, ...SKILL_PATH_SEGMENTS), 'utf8');
		// Inside the try: a throwing homedir() must not leave the chain rejected.
		const installedPath = path.join(home ?? homedir(), '.cursor', ...SKILL_PATH_SEGMENTS);
		const installedDir = path.dirname(installedPath);
		// A user who linked the skill folder or file to their own checkout keeps it: never write
		// through a link into a file the extension does not own.
		if (
			(await layoutEntryKind(installedDir)) === 'symlink' ||
			(await layoutEntryKind(installedPath)) === 'symlink'
		) {
			outputChannel.appendLine(
				'agentSkill.sync: ~/.cursor/skills/vibeboard (or its SKILL.md) is a symlink; leaving it unchanged.',
			);
			return;
		}
		const relativePath = '~/.cursor/skills/vibeboard/SKILL.md';
		if ((await readUtf8IfExists({ filePath: installedPath, relativePath })) === bundled) {
			return;
		}
		await ensureDir(installedDir);
		await writeUtf8({ filePath: installedPath, contents: bundled, relativePath });
	} catch (error: unknown) {
		logDiskError({ scope: 'agentSkill.sync', error, outputChannel });
	}
};

// writeUtf8's temp name is per pid, so two syncs in one host must never overlap; the body never
// rejects.
let running: Promise<void> = Promise.resolve();

// Cursor loads user-level skills from ~/.cursor/skills/; rewritten whenever the copy differs, so
// it always matches this extension version.
// ponytail: writes to the extension host's home; in a remote window that is the remote home,
// which Cursor may not read. Upgrade path: a `ui` helper or a workspace install.
export const syncAgentSkill = (args: SyncAgentSkillArgs): Promise<void> => {
	running = running.then(() => syncOnce(args));
	return running;
};
