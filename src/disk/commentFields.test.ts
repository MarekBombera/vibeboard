import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { MAX_COMMENT_BODY_CHARS, MAX_PICK_TEXT_CHARS, MAX_SELECTOR_CHARS } from './layout';
import { commentBodyString, pickTextString, selectorString } from './commentFields';

const astral = '\u{1F600}';

test('caps count UTF-16 units: an astral string over the cap in units is rejected', () => {
	for (const [schema, cap] of [
		[pickTextString, MAX_PICK_TEXT_CHARS],
		[selectorString, MAX_SELECTOR_CHARS],
		[commentBodyString, MAX_COMMENT_BODY_CHARS],
	] as const) {
		// cap / 2 code points, cap units: fits. One more: cap + 2 units, still under cap code points.
		assert.equal(schema.safeParse(astral.repeat(cap / 2)).success, true, String(cap));
		assert.equal(schema.safeParse(astral.repeat(cap / 2 + 1)).success, false, String(cap));
	}
});

test('an over-cap string stops at the cap: the control-char check never runs', () => {
	for (const [schema, cap] of [
		[pickTextString, MAX_PICK_TEXT_CHARS],
		[selectorString, MAX_SELECTOR_CHARS],
	] as const) {
		assert.equal(schema.safeParse('\n'.repeat(cap + 1)).error?.issues.length, 1, String(cap));
		// Within the cap the control-char check still rejects.
		assert.equal(schema.safeParse('\n').success, false, String(cap));
	}
});
