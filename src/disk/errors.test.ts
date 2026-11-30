import assert from 'node:assert/strict';
import { test, vi } from 'vite-plus/test';
import * as z from 'zod/mini';

import {
	ArtboardNotFoundError,
	CommentNotFoundError,
	CorruptManifestError,
	CorruptMetaError,
	CorruptProjectError,
	DiskError,
	PageNotFoundError,
	logStderr,
	throwDiskError,
	UnsupportedProjectVersionError,
} from './errors';

test('per-page errors name the page path and keep pageId and artboardId', () => {
	const manifest = new CorruptManifestError({ pageId: 'page-3' });
	assert.equal(manifest.pageId, 'page-3');
	assert.equal(
		manifest.message,
		'Artboard manifest is invalid. Fix or restore .vibeboard/pages/page-3/manifest.json (version 1).',
	);
	const meta = new CorruptMetaError({ pageId: 'page-3', artboardId: 'hero' });
	assert.equal(meta.artboardId, 'hero');
	assert.equal(meta.pageId, 'page-3');
});

test('the project index errors name project.json and the next step', () => {
	const corrupt = new CorruptProjectError();
	assert.equal(corrupt.code, 'CORRUPT_PROJECT');
	assert.equal(
		corrupt.message,
		'Project index is invalid. Fix .vibeboard/project.json (version 1), or delete it to rebuild the page list from the page folders. Page titles then reset to "Page <n>".',
	);
	const unsupported = new UnsupportedProjectVersionError(2);
	assert.equal(unsupported.code, 'UNSUPPORTED_PROJECT_VERSION');
	assert.equal(
		unsupported.message,
		'Project index version 2 is unsupported (expected 1). Update the vibeboard extension, or fix .vibeboard/project.json.',
	);
});

test('throwDiskError wraps an fs failure as DISK_ERROR with authored copy and the cause, and rethrows a domain error', () => {
	const fsError = Object.assign(new Error('EACCES: /home/x'), { code: 'EACCES' });
	assert.throws(
		() => throwDiskError(fsError),
		(error: unknown) =>
			error instanceof DiskError &&
			error.code === 'DISK_ERROR' &&
			error.message ===
				'Could not read or write artboard files. Check Output/stderr; fix folder permissions.' &&
			error.cause === fsError,
	);
	const domain = new ArtboardNotFoundError('a');
	assert.throws(
		() => throwDiskError(domain),
		(error: unknown) => error === domain,
	);
});

test('PageNotFoundError names a missing folder by default and an unlisted id with reason unlisted', () => {
	assert.equal(
		new PageNotFoundError('page-2').message,
		'Page "page-2" has no folder. Restore .vibeboard/pages/page-2/, or delete .vibeboard/project.json to rebuild the page list from the page folders.',
	);
	assert.equal(new PageNotFoundError('page-2').reason, 'noFolder');
	const unlisted = new PageNotFoundError('page-2', { reason: 'unlisted' });
	assert.equal(unlisted.reason, 'unlisted');
	assert.equal(unlisted.code, 'PAGE_NOT_FOUND');
	assert.equal(unlisted.message, 'Page "page-2" does not exist. Call list_pages for the page ids.');
});

test('CommentNotFoundError names the page holding the id when found elsewhere', () => {
	assert.equal(
		new CommentNotFoundError().message,
		'Comment not found. Call list_comments to see current comment ids.',
	);
	const found = new CommentNotFoundError({
		found: { id: 'c1', pageId: 'page-2', tool: 'resolve_comment' },
	});
	assert.equal(found.code, 'COMMENT_NOT_FOUND');
	assert.equal(
		found.message,
		'Comment "c1" is on page page-2, which is not open. Call open_page({ pageId: "page-2" }), then resolve_comment again.',
	);
});

test('logStderr prints a multi-line zod error on one line', () => {
	const parsed = z.object({ label: z.string() }).safeParse({ label: 5 });
	assert.ok(!parsed.success);
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	try {
		logStderr('hero.meta.json read', parsed.error);
		const [[line]] = stderr.mock.calls as [[string]];
		assert.match(line, /^vibeboard: hero\.meta\.json read failed: \[ \{ .*"label".* \} \]\n$/);
		assert.equal(line.split('\n').length, 2);
		// A quadratic regex takes seconds on this run and times the test out.
		logStderr('scope', new Error(`${' '.repeat(200_000)}x`));
		assert.equal(stderr.mock.calls[1]?.[0], 'vibeboard: scope failed: x\n');
		// A non-string message still prints instead of the split throwing and the line being lost.
		logStderr('scope', Object.assign(new Error(), { message: 42 }));
		assert.equal(stderr.mock.calls[2]?.[0], 'vibeboard: scope failed: 42\n');
		// A SyntaxError quotes the corrupt file: no ESC (ANSI), CR, tab or other control byte prints.
		logStderr('scope', new Error('Unexpected token \u001b[31mred\u001b[0m\r\tend\u0007'));
		assert.equal(
			stderr.mock.calls[3]?.[0],
			'vibeboard: scope failed: Unexpected token [31mred [0m end\n',
		);
	} finally {
		stderr.mockRestore();
	}
});
