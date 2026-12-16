import { describe, expect, it, vi } from 'vite-plus/test';

import { MAX_PASTE_CHARS } from '../webview/frame/frameMessages';
import { answerClipboardRead } from './panelClipboard';

const run = async (
	readText: () => Promise<string>,
	{ trusted = true, focused = true }: { trusted?: boolean; focused?: boolean } = {},
) => {
	const postAnswer = vi.fn();
	const log = vi.fn();
	const read = vi.fn(readText);
	await answerClipboardRead({
		requestId: 'r1',
		readText: read,
		isFocused: () => focused,
		ports: { postAnswer, log, isTrusted: () => trusted },
	});
	return { postAnswer, log, read };
};

describe('answerClipboardRead', () => {
	it('answers the clipboard text', async () => {
		const { postAnswer } = await run(async () => 'hello');
		expect(postAnswer).toHaveBeenCalledExactlyOnceWith({
			type: 'clipboard:text',
			requestId: 'r1',
			text: 'hello',
		});
	});

	it('answers null past the cap', async () => {
		const { postAnswer } = await run(async () => 'x'.repeat(MAX_PASTE_CHARS + 1));
		expect(postAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: null }));
	});

	it('answers null and logs a failed read', async () => {
		const { postAnswer, log } = await run(async () => {
			throw new Error('denied');
		});
		expect(postAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: null }));
		expect(log).toHaveBeenCalledOnce();
	});

	it('never reads in an untrusted workspace or while the panel is not focused', async () => {
		for (const gate of [{ trusted: false }, { focused: false }]) {
			const { postAnswer, read } = await run(async () => 'secret', gate);
			expect(read).not.toHaveBeenCalled();
			expect(postAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: null }));
		}
	});
});
