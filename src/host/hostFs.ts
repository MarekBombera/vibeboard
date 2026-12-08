import * as vscode from 'vscode';

import { VIBEBOARD_DIR } from '../disk/layout';
import { LEGACY_DESIGN_DIR, migrateLegacyDesignDir } from '../disk/layoutFs';
import { CHROME_CSS_SEGMENTS, CHROME_JS_SEGMENTS } from '../panel/artboardChromeHtml';
import { toOneLine } from '../webview/frame/frameMessages';

// ponytail: first folder only. Upgrade path: pick the folder holding .vibeboard/, else ask.
export const firstWorkspaceFolder = (): vscode.WorkspaceFolder | undefined =>
	vscode.workspace.workspaceFolders?.[0];

export const trustedFolder = (): vscode.WorkspaceFolder | undefined =>
	vscode.workspace.isTrusted ? firstWorkspaceFolder() : undefined;

export const NO_FOLDER_MESSAGE =
	'Open a workspace folder first. Vibeboard does not store designs without a folder.';

export const isFileNotFound = (error: unknown): boolean =>
	error instanceof vscode.FileSystemError &&
	(error.code === 'FileNotFound' || error.code === 'EntryNotFound');

export const fileExists = async (uri: vscode.Uri): Promise<boolean> => {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch (error: unknown) {
		if (isFileNotFound(error)) {
			return false;
		}
		throw error;
	}
};

// ponytail: a non-not-found stat error counts as missing and is not logged: no Output channel is
// in reach where the panel is created. Upgrade path: pass the channel and use logDiskError.
// Known gap: a chrome.js that loads but throws before mounting still shows a blank panel.
// Upgrade path: shell fallback text revealed after a delay.
export const missingChromeAssets = async (extensionUri: vscode.Uri): Promise<string[]> => {
	const assets = [CHROME_JS_SEGMENTS, CHROME_CSS_SEGMENTS];
	const present = await Promise.all(
		assets.map((segments) =>
			fileExists(vscode.Uri.joinPath(extensionUri, ...segments)).catch(() => false),
		),
	);
	return assets.filter((_, index) => !present[index]).map((segments) => segments.join('/'));
};

export const chromeLoadErrorMessage = (missing: readonly string[]): string =>
	`Vibeboard could not load its panel: ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing. Reinstall the extension, or run pnpm compile in a development checkout.`;

let legacyDesignDirWarned = false;

// TODO(1.0): remove .cursor-design migration
// Runs before MCP registration and any folder read. Never rejects.
export const migrateLegacyDesignFolders = async (
	outputChannel: vscode.OutputChannel,
): Promise<void> => {
	for (const folder of vscode.workspace.workspaceFolders ?? []) {
		try {
			const result = await migrateLegacyDesignDir(folder.uri.fsPath);
			if (result === 'moved') {
				outputChannel.appendLine(
					`Moved ${LEGACY_DESIGN_DIR}/ to ${VIBEBOARD_DIR}/ in ${folder.uri.fsPath}.`,
				);
			} else if (result === 'both' && !legacyDesignDirWarned) {
				legacyDesignDirWarned = true;
				void vscode.window.showWarningMessage(
					`${folder.name} has both ${LEGACY_DESIGN_DIR}/ and ${VIBEBOARD_DIR}/. Vibeboard uses ${VIBEBOARD_DIR}/ and ignored the old folder.`,
				);
			}
		} catch (error: unknown) {
			logDiskError({ scope: 'migrateLegacyDesignFolders', error, outputChannel });
		}
	}
};

type LogDiskErrorArgs = {
	scope: string;
	error: unknown;
	outputChannel: vscode.OutputChannel;
};

// A cause that is an Error (a zod issue, an fs error) is appended on one line: the stack alone
// omits it, and a zod message is multi-line JSON.
export const logDiskError = ({ scope, error, outputChannel }: LogDiskErrorArgs): void => {
	try {
		const causeMessage =
			error instanceof Error && error.cause instanceof Error
				? String(error.cause.message)
				: undefined;
		const cause =
			causeMessage === undefined
				? ''
				: `\n  cause: ${toOneLine(causeMessage, causeMessage.length)}`;
		outputChannel.appendLine(
			`${scope}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}${cause}`,
		);
	} catch {
		// ponytail: a sync throw (a throwing message getter, a message String() cannot convert) is
		// dropped so the caller's original failure wins and the line is lost. Upgrade path: fall
		// back to the scope alone.
	}
};
