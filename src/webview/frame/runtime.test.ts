import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import runtimeSource from './runtime.ts?iife';
import {
	FRAME_ANCHOR_RECTS_MESSAGE,
	FRAME_DROP_INDICATOR_MESSAGE,
	FRAME_HEIGHT_MESSAGE,
	FRAME_HOVER_MESSAGE,
	FRAME_KEY_MESSAGE,
	FRAME_PAN_MESSAGE,
	FRAME_PICK_MESSAGE,
	FRAME_READY_MESSAGE,
	FRAME_WHEEL_MESSAGE,
} from './frameMessages';

// ponytail: a soft ceiling on the runtime every exported canvas.html embeds: a 76,699-char
// unminified baseline plus 4,096. Re-baselined for 15e (screen calibration and pan tracking),
// previously 68,247 on 2026-12-11 by fix/rich-text-edit (typing text in
// place: inlineEdit.ts, the run reader in editTarget.ts and textRuns.ts); 13n2 was +11,224 over
// 46,540 (the element drag, dragMove.ts and dropTarget.ts); 13n1 grew 45,699 -> 46,540 inside
// 13m's budget; 13m was 41,529 -> 45,699, 13g1 35,829 -> 41,529.
// Re-baseline when a toolchain bump changes the unminified output.
const RUNTIME_SIZE_BUDGET = 80_795;

// Skipped under Stryker: instrumentation grows the bundle.
test.skipIf(process.env.STRYKER_MUTATOR_WORKER !== undefined)(
	'canvas runtime stays within its size budget',
	() => {
		assert.ok(runtimeSource.length < RUNTIME_SIZE_BUDGET, String(runtimeSource.length));
	},
);

// zod would ride into every artboard copy and exported canvas.html, with a writable global the
// design's script controls: the runtime only ever `import type`s the frame schema.
test('canvas runtime bundles no zod', () => {
	assert.ok(!runtimeSource.includes('__zod_globalConfig'));
	assert.ok(!runtimeSource.includes('$ZodType'));
});

test('canvas runtime posts only its frame messages and writes the artboard only to preview', () => {
	// Call order: capture parent, register wheel, install middle pan, install frame clipboard, install picking, install pin anchors, cd:ready.
	const order = [
		'window.parent',
		'window.addEventListener("wheel"',
		'installMiddlePan(host',
		'installFrameClipboard(keyChannel.port1',
		'installCommentPicking(host, ',
		'installPinAnchors(host);',
		'host.postMessage(ready, "*", [keyChannel.port2])',
	].map((marker) => runtimeSource.indexOf(marker));
	assert.ok(!order.includes(-1), String(order));
	assert.deepEqual(
		[...order].sort((left, right) => left - right),
		order,
	);
	assert.ok(!runtimeSource.includes('</'));
	for (const type of [
		FRAME_HEIGHT_MESSAGE,
		FRAME_WHEEL_MESSAGE,
		FRAME_PAN_MESSAGE,
		FRAME_KEY_MESSAGE,
		FRAME_HOVER_MESSAGE,
		FRAME_PICK_MESSAGE,
		FRAME_ANCHOR_RECTS_MESSAGE,
		FRAME_DROP_INDICATOR_MESSAGE,
		FRAME_READY_MESSAGE,
	]) {
		assert.ok(runtimeSource.includes(JSON.stringify(type)), type);
	}
	// One send per type above, no other, all through the one typed postToChrome except cd:ready,
	// which transfers the key port (13m). cd:pick is built first: the key channel gets it too, and
	// the chrome acts only on that copy (F-415).
	assert.equal(runtimeSource.split('postToChrome(host, {').length - 1, 7);
	assert.equal(runtimeSource.split('postToChrome(host, pick)').length - 1, 1);
	// host.postMessage in postToChrome and for cd:ready; sendTrusted, the one key-channel send
	// (port-only keys, drop, text commit, pan capture, paste request and the pick), bound to port1
	// before any design script runs (15d).
	assert.equal(runtimeSource.split('.postMessage(').length - 1, 2);
	assert.equal(runtimeSource.split('MessagePort.prototype.postMessage.bind(').length - 1, 1);
	// Finder reads element.classList; only its mutators are forbidden. pinAnchors.ts is bundled
	// into the same string, so the check covers it too.
	for (const forbidden of [
		'.style',
		'classList.add',
		'classList.remove',
		'classList.toggle',
		'classList.replace',
		'classList.value',
		'className =',
		'.dataset',
		'innerHTML',
		'data-dc-',
		'sc-host',
		'design_doc_mode',
	]) {
		assert.ok(!runtimeSource.includes(forbidden), forbidden);
	}
	// The attribute writes: cd:edit-apply's Edit-mode style preview, and contenteditable set and
	// removed while text is typed in place (the panel's copy only).
	assert.equal(runtimeSource.split('setAttribute(').length - 1, 2);
	assert.equal(runtimeSource.split('removeAttribute(').length - 1, 1);
	assert.ok(runtimeSource.includes('"contenteditable", "plaintext-only"'));
	// Finder is bundled into the runtime string (a dropped import fails here).
	assert.ok(runtimeSource.includes("Can't generate CSS selector"));
});

// ponytail: a source grep until a browser spec proves a design posting cd:mode or cd:edit-apply
// to its own window changes nothing (11f B2P2).
test('the runtime trusts only the captured parent and announces cd:ready after every listener', () => {
	// One check per window message listener: stage zoom, middle pan, element drag, comment picking,
	// pin anchors.
	assert.equal(runtimeSource.split('event.source !== host').length - 1, 5);
	const afterListeners = runtimeSource.slice(runtimeSource.lastIndexOf('addEventListener'));
	assert.match(afterListeners, /host\.postMessage\(ready, "\*", \[keyChannel\.port2\]\)/);
});
