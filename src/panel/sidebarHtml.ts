import * as vscode from 'vscode';

import { createCspNonce } from './artboardChromeHtml';

const SIDEBAR_DIST_SEGMENTS = ['dist', 'sidebar'] as const;
const MEDIA_SEGMENTS = ['media'] as const;

/** The only folders the sidebar view may load from: its bundle and the logo's folder. */
export const sidebarResourceRoots = (extensionUri: vscode.Uri): vscode.Uri[] =>
	[SIDEBAR_DIST_SEGMENTS, MEDIA_SEGMENTS].map((segments) =>
		vscode.Uri.joinPath(extensionUri, ...segments),
	);

// What a missing or broken bundle leaves on screen; main.ts clears it before mounting.
const SIDEBAR_LOAD_ERROR_LINE =
	'Vibeboard could not load its sidebar. Reinstall the extension, or run pnpm compile in a development checkout.';

/** The sidebar webview view's shell: strict CSP, no inline style or attribute styles. */
export const buildSidebarHtml = ({
	webview,
	extensionUri,
}: {
	webview: vscode.Webview;
	extensionUri: vscode.Uri;
}): string => {
	const nonce = createCspNonce();
	const assetUri = (...segments: string[]): string =>
		webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, ...segments)).toString();
	const csp = [
		"default-src 'none'",
		`style-src 'nonce-${nonce}' ${webview.cspSource}`,
		`script-src 'nonce-${nonce}' ${webview.cspSource}`,
		`img-src ${webview.cspSource}`,
	].join('; ');
	return `<!DOCTYPE html>
<html lang="en" data-surface="sidebar">
<head>
	<meta charset="UTF-8" />
	<meta http-equiv="Content-Security-Policy" content="${csp}" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<title>Vibeboard</title>
	<link rel="stylesheet" nonce="${nonce}" href="${assetUri(...SIDEBAR_DIST_SEGMENTS, 'sidebar.css')}">
</head>
<body>
	<div id="svelte-root" data-logo-src="${assetUri(...MEDIA_SEGMENTS, 'logo.svg')}">
		<p>${SIDEBAR_LOAD_ERROR_LINE}</p>
	</div>
	<script type="module" nonce="${nonce}" src="${assetUri(...SIDEBAR_DIST_SEGMENTS, 'sidebar.js')}"></script>
</body>
</html>`;
};
