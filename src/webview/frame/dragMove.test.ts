// @vitest-environment happy-dom
import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';

import { installDragMove } from './dragMove';

// F-469 / F-484: a drag ended without a click (here Escape) leaves the click swallow armed. In the
// frame a keyboard click never meets it (Edit mode blocks Enter and Space; a mode change cancels),
// so only this listener-level check fails when the `detail === 0` guard goes.
test('a drag ended by Escape swallows the next pointer click, never a keyboard click', () => {
	const listeners = new Map<string, (event: unknown) => void>();
	vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => {
		listeners.set(type, listener as (event: unknown) => void);
	});
	const element = document.createElement('button');
	document.body.append(element);
	document.elementsFromPoint = () => [element];
	installDragMove({
		host: window,
		sendTrusted: () => undefined,
		dragged: () => ({ element, sourceNumber: 1 }),
		isRendered: () => true,
		visibleRect: () => null,
		onDragStart: () => undefined,
		onDragEnd: () => undefined,
	});
	const pointer = { isTrusted: true, button: 0, pointerId: 1, clientX: 0, clientY: 0 };
	listeners.get('pointerdown')?.({ ...pointer, buttons: 1, screenX: 0, screenY: 0 });
	listeners.get('pointermove')?.({
		...pointer,
		buttons: 1,
		clientX: 10,
		screenX: 10,
		screenY: 0,
		stopImmediatePropagation: () => undefined,
	});
	listeners.get('keydown')?.({
		isTrusted: true,
		key: 'Escape',
		preventDefault: () => undefined,
		stopImmediatePropagation: () => undefined,
	});
	const click = (detail: number) => {
		const event = {
			isTrusted: true,
			detail,
			preventDefault: vi.fn(),
			stopImmediatePropagation: vi.fn(),
		};
		listeners.get('click')?.(event);
		return event.preventDefault.mock.calls.length > 0;
	};
	assert.equal(click(0), false);
	assert.equal(click(1), true);
});
