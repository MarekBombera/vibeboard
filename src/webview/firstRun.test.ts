import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { STARTER_PROMPT, firstRunView } from './firstRun';

test('the starter prompt names Vibeboard', () => {
	assert.match(STARTER_PROMPT, /Vibeboard/);
});

test('firstRunView: the four states, at most one primary button', () => {
	const cases = [
		[null, '', 'secondary', 'secondary'],
		[{ editor: null, connected: [] }, 'No agent connected yet.', 'primary', 'secondary'],
		[
			{ editor: 'Cursor', connected: [] },
			"Registered in Cursor. If its agent does not see Vibeboard, allow vibeboard in Cursor's MCP settings.",
			'secondary',
			'primary',
		],
		[
			{ editor: 'Cursor', connected: ['Claude Code', 'Codex'] },
			'Connected: Claude Code, Codex. Also registered in Cursor.',
			'secondary',
			'primary',
		],
		[
			{ editor: null, connected: ['Claude Code'] },
			'Connected: Claude Code.',
			'secondary',
			'primary',
		],
	] as const;
	for (const [status, statusText, connectVariant, copyVariant] of cases) {
		const view = firstRunView(
			status === null ? null : { ...status, connected: [...status.connected] },
		);
		assert.deepEqual(view, { statusText, connectVariant, copyVariant });
		assert.ok(!(view.connectVariant === 'primary' && view.copyVariant === 'primary'));
	}
});
