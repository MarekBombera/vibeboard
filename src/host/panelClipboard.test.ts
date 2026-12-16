import { describe, expect, it, vi } from 'vite-plus/test';

import { MAX_PASTE_CHARS } from '../webview/frame/frameMessages';
import { answerClipboardRead, createPasteConsent, PASTE_ALLOWED_KEY } from './panelClipboard';

const run = async (
	readText: () => Promise<string>,
	{
		trusted = true,
		focused = true,
		isPasteAllowed = () => true,
	}: { trusted?: boolean; focused?: boolean; isPasteAllowed?: () => boolean } = {},
) => {
	const postAnswer = vi.fn();
	const log = vi.fn();
	const read = vi.fn(readText);
	await answerClipboardRead({
		requestId: 'r1',
		readText: read,
		isFocused: () => focused,
		isPasteAllowed,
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
			const isPasteAllowed = vi.fn(() => true);
			const { postAnswer, read } = await run(async () => 'secret', { ...gate, isPasteAllowed });
			expect(read).not.toHaveBeenCalled();
			expect(isPasteAllowed).not.toHaveBeenCalled();
			expect(postAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: null }));
		}
	});

	it('never reads without consent, and a throwing consent answers null once', async () => {
		for (const isPasteAllowed of [
			() => false,
			() => {
				throw new Error('consent');
			},
		]) {
			const { postAnswer, read } = await run(async () => 'secret', { isPasteAllowed });
			expect(read).not.toHaveBeenCalled();
			expect(postAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: null }));
		}
	});
});

describe('createPasteConsent', () => {
	const setup = ({
		stored,
		answer = () => Promise.resolve(true),
		update = () => Promise.resolve(),
	}: {
		stored?: unknown;
		answer?: () => Promise<boolean>;
		update?: () => Promise<void>;
	} = {}) => {
		const saved = new Map<string, unknown>(
			stored === undefined ? [] : [[PASTE_ALLOWED_KEY, stored]],
		);
		const confirm = vi.fn(answer);
		const log = vi.fn();
		const memento = {
			get: (key: string) => saved.get(key),
			update: vi.fn(async (key: string, value: unknown) => {
				await update();
				saved.set(key, value);
			}),
		};
		return { allowed: createPasteConsent({ memento, confirm, log }), confirm, log, memento };
	};
	// The prompt settles on a later microtask.
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

	it('allows at once when the workspace already allowed paste', () => {
		const { allowed, confirm } = setup({ stored: true });
		expect(allowed()).toBe(true);
		expect(confirm).not.toHaveBeenCalled();
	});

	it('asks once, pastes nothing for that request, then allows and stores it', async () => {
		const { allowed, confirm, memento } = setup();
		expect(allowed()).toBe(false);
		expect(allowed()).toBe(false);
		expect(allowed()).toBe(false);
		expect(confirm).toHaveBeenCalledOnce();
		expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ action: 'Allow Paste' }));
		await settle();
		expect(memento.update).toHaveBeenCalledExactlyOnceWith(PASTE_ALLOWED_KEY, true);
		expect(allowed()).toBe(true);
		expect(confirm).toHaveBeenCalledOnce();
	});

	it('still allows for the session when storing fails, and logs it', async () => {
		const { allowed, confirm, log } = setup({
			update: () => Promise.reject(new Error('disk')),
		});
		allowed();
		await settle();
		expect(log).toHaveBeenCalledOnce();
		expect(allowed()).toBe(true);
		expect(confirm).toHaveBeenCalledOnce();
	});

	it('a Cancel or a failed prompt refuses for the session with no second prompt', async () => {
		for (const [answer, logged] of [
			[() => Promise.resolve(false), 0],
			[() => Promise.reject(new Error('modal')), 1],
		] as const) {
			const { allowed, confirm, log, memento } = setup({ answer });
			allowed();
			await settle();
			expect(allowed()).toBe(false);
			expect(confirm).toHaveBeenCalledOnce();
			expect(memento.update).not.toHaveBeenCalled();
			expect(log).toHaveBeenCalledTimes(logged);
		}
	});
});
