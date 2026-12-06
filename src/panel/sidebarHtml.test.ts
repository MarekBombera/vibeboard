import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import { fake } from '../testing/fake';
import { buildSidebarHtml } from './sidebarHtml';

vi.mock('vscode', () => ({
	Uri: {
		joinPath: (base: { path: string }, ...segments: string[]) => ({
			path: `/${[base.path.replace(/^\/+|\/+$/g, ''), ...segments].filter(Boolean).join('/')}`,
		}),
	},
}));

const fakeWebview = fake<vscode.Webview>({
	cspSource: 'vscode-webview://test',
	asWebviewUri: (uri: vscode.Uri): vscode.Uri =>
		fake<vscode.Uri>({ toString: (): string => `vscode-webview://test${uri.path}` }),
});

const buildSidebar = (): { html: string; nonce: string } => {
	const html = buildSidebarHtml({
		webview: fakeWebview,
		extensionUri: fake<vscode.Uri>({ path: '/extension', scheme: 'file' }),
	});
	return { html, nonce: /nonce="([^"]*)"/.exec(html)?.[1] ?? '' };
};

test('the CSP is exactly the sidebar policy: no attribute styles, frames or connects', () => {
	const { html, nonce } = buildSidebar();
	assert.equal(nonce.length, 32);
	const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1];
	assert.equal(
		csp,
		`default-src 'none'; style-src 'nonce-${nonce}' vscode-webview://test; script-src 'nonce-${nonce}' vscode-webview://test; img-src vscode-webview://test`,
	);
});

test('the stylesheet and the one module script carry the nonce', () => {
	const { html, nonce } = buildSidebar();
	assert.ok(
		html.includes(
			`<link rel="stylesheet" nonce="${nonce}" href="vscode-webview://test/extension/dist/sidebar/sidebar.css">`,
		),
	);
	assert.deepEqual(html.match(/<script\b[^>]*>/g), [
		`<script type="module" nonce="${nonce}" src="vscode-webview://test/extension/dist/sidebar/sidebar.js">`,
	]);
	assert.equal(html.match(/nonce="[^"]*"/g)?.length, 2);
});

test('the sidebar surface, the logo URI and the fallback line inside the mount element', () => {
	const { html } = buildSidebar();
	assert.ok(html.includes('<html lang="en" data-surface="sidebar">'));
	const root = /<div id="svelte-root" data-logo-src="([^"]*)">\s*<p>([^<]*)<\/p>\s*<\/div>/.exec(
		html,
	);
	assert.equal(root?.[1], 'vscode-webview://test/extension/media/logo.svg');
	assert.equal(
		root?.[2],
		'Vibeboard could not load its sidebar. Reinstall the extension, or run pnpm compile in a development checkout.',
	);
	assert.ok(html.indexOf('id="svelte-root"') < html.indexOf('<script'));
});

test('no inline style, no vscode api, no remote resources; a fresh nonce each time', () => {
	const { html, nonce } = buildSidebar();
	for (const banned of ['<style', 'style=', 'acquireVsCodeApi', 'http:', 'https:']) {
		assert.ok(!html.includes(banned), banned);
	}
	assert.notEqual(buildSidebar().nonce, nonce);
});
