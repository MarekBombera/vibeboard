import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { runFrameTitleAction } from './frameTitleMenu';

const run = (context: unknown): { posted: unknown[]; logged: string[] } => {
	const posted: unknown[] = [];
	const logged: string[] = [];
	runFrameTitleAction({
		action: 'delete',
		context,
		post: (message) => posted.push(message),
		log: (scope) => logged.push(scope),
	});
	return { posted, logged };
};

test('a valid menu context posts frame:action for that page and frame', () => {
	const { posted, logged } = run({
		webview: 'vibeboard.artboard',
		webviewSection: 'frameTitle',
		frameId: 'hero',
		pageId: 'page-2',
		preventDefaultContextMenuItems: true,
	});
	assert.deepEqual(posted, [
		{ type: 'frame:action', pageId: 'page-2', frameId: 'hero', action: 'delete' },
	]);
	assert.deepEqual(logged, []);
});

test('a bad or missing context is logged and posts nothing', () => {
	for (const context of [
		undefined,
		'hero',
		{ frameId: 'hero' },
		{ frameId: '../x', pageId: 'page-1' },
		{ frameId: 'hero', pageId: 'page-0' },
	]) {
		const { posted, logged } = run(context);
		assert.deepEqual(posted, [], JSON.stringify(context));
		assert.deepEqual(logged, ['frameTitleMenu']);
	}
});
