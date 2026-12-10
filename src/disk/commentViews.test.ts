import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'vite-plus/test';

import { createArtboard } from './artboardFs';
import { addComment, getComment } from './comments';
import { type CommentSource, type CommentView, commentSource } from './commentViews';
import type { NewComment } from './commentsFile';
import { hashHtml } from './hash';
import { FIRST_PAGE_ID, MAX_COMMENT_SOURCE_CHARS, artboardHtmlPathSegments } from './layout';
import { resolveOpenPage } from './openPage';

// Pinned values: the module keeps these private.
const NO_SOURCE_PAGE = 'The comment is on the whole frame. Search the file at path.';
const NO_SOURCE_UNCONFIRMED =
	'The target is not confirmed on disk; see stale, targetMissing and hint.';
const NO_SOURCE_NO_RANGE =
	"The target's markup has no exact range in the file now. Search the file at path.";
const NO_SOURCE_FRAME_GONE = 'The frame file is gone or unreadable now; call get_comment again.';
const NO_SOURCE_CONTAINER =
	'The target contains other elements. Search the file at path for the part to change.';
const NO_SOURCE_TOO_LONG = "The target's markup is over 2000 characters. Search the file at path.";

const tempRoots: string[] = [];

afterEach(async () => {
	await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

type Seeded = {
	htmlPath: string;
	view: () => Promise<CommentView>;
	sourceOf: (comment: CommentView) => Promise<CommentSource>;
	source: () => Promise<CommentSource>;
};

// Writes the frame `hero`, comments on `selector`, and returns a reader of its source.
const seed = async ({
	html,
	selector,
	tagName,
	text,
	isPage = false,
}: {
	html: string;
	selector: string;
	tagName: string;
	text: string;
	isPage?: boolean;
}): Promise<Seeded> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-comment-source-'));
	tempRoots.push(workspaceRoot);
	await resolveOpenPage({ workspaceRoot, createIfFresh: true });
	const page = { workspaceRoot, pageId: FIRST_PAGE_ID };
	await createArtboard({ page, artboardId: 'hero', html, writeEnsurePanelMarker: false });
	const comment: NewComment = {
		frameId: 'hero',
		generation: 1,
		hash: hashHtml(html),
		selector,
		tagName,
		text,
		rect: isPage ? null : { x: 0, y: 0, width: 10, height: 10 },
		pin: { x: 0.5, y: 0.5 },
		styles: {},
		body: 'Fix this',
		isPage,
	};
	const stored = await addComment({ page, comment });
	const view = async (): Promise<CommentView> => getComment({ page, id: stored.id });
	const sourceOf = async (target: CommentView): Promise<CommentSource> =>
		commentSource({ page, comment: target });
	return {
		htmlPath: join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero')),
		view,
		sourceOf,
		source: async () => sourceOf(await view()),
	};
};

const page = (body: string): string => `<!DOCTYPE html><html><body>${body}</body></html>`;

test('a leaf gives its exact markup, found once', async () => {
	const html = page('<a class="btn">Get started</a>');
	const seeded = await seed({ html, selector: 'a.btn', tagName: 'a', text: 'Get started' });
	const result = await seeded.source();
	assert.deepEqual(result, {
		source: '<a class="btn">Get started</a>',
		sourceCount: 1,
		sourceOccurrence: 1,
	});
	assert.ok(html.includes('<a class="btn">Get started</a>'));
});

test('two identical leaves still give a source, counted twice', async () => {
	const seeded = await seed({
		html: page('<p>same</p><p>same</p>'),
		selector: 'p:nth-of-type(2)',
		tagName: 'p',
		text: 'same',
	});
	assert.deepEqual(await seeded.source(), {
		source: '<p>same</p>',
		sourceCount: 2,
		sourceOccurrence: 2,
	});
});

// F-489: the same text under two parents; the occurrence follows the target, not the count.
test('sourceOccurrence names the target among copies in file order', async () => {
	const html = page('<section><p>Buy</p><p>Info</p></section><section><p>Buy</p></section>');
	const first = await seed({
		html,
		selector: 'section:nth-of-type(1) > p:nth-of-type(1)',
		tagName: 'p',
		text: 'Buy',
	});
	assert.deepEqual(await first.source(), {
		source: '<p>Buy</p>',
		sourceCount: 2,
		sourceOccurrence: 1,
	});
	const second = await seed({
		html,
		selector: 'section:nth-of-type(2) > p',
		tagName: 'p',
		text: 'Buy',
	});
	assert.deepEqual(await second.source(), {
		source: '<p>Buy</p>',
		sourceCount: 2,
		sourceOccurrence: 2,
	});
});

test('a void element gives its start tag', async () => {
	const seeded = await seed({
		html: page('<img src="a.png" alt="x">'),
		selector: 'img',
		tagName: 'img',
		text: '',
	});
	assert.deepEqual(await seeded.source(), {
		source: '<img src="a.png" alt="x">',
		sourceCount: 1,
		sourceOccurrence: 1,
	});
});

test('a container gives no source', async () => {
	const seeded = await seed({
		html: page('<button><span>x</span></button>'),
		selector: 'button',
		tagName: 'button',
		text: 'x',
	});
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_CONTAINER });
});

test('a page comment gives no source', async () => {
	const seeded = await seed({
		html: page('<p>x</p>'),
		selector: 'body',
		tagName: 'body',
		text: '',
		isPage: true,
	});
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_PAGE });
});

test('a stale target gives no source', async () => {
	const seeded = await seed({ html: page('<p>old</p>'), selector: 'p', tagName: 'p', text: 'old' });
	await writeFile(seeded.htmlPath, page('<p>new</p>'), 'utf8');
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_UNCONFIRMED });
});

test('a script-made target (no fingerprint) gives no source', async () => {
	const seeded = await seed({
		html: page('<p>on disk</p>'),
		selector: 'p',
		tagName: 'p',
		text: 'made by script',
	});
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_UNCONFIRMED });
});

test('an implied end tag gives no source', async () => {
	const seeded = await seed({
		html: page('<p>one<p>two'),
		selector: 'p:nth-of-type(1)',
		tagName: 'p',
		text: 'one',
	});
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_NO_RANGE });
});

// F-483: the repaired tree gives b only "one"; its tags still enclose `<p>two`.
test('a misnested tag whose span holds another element gives no source', async () => {
	const seeded = await seed({
		html: page('<b>one<p>two</b>three</p>'),
		selector: 'body > b',
		tagName: 'b',
		text: 'one',
	});
	assert.deepEqual(await seeded.source(), { noSource: NO_SOURCE_NO_RANGE });
});

test('the bound holds at exactly MAX_COMMENT_SOURCE_CHARS and refuses one more', async () => {
	const wrapper = '<p></p>'.length;
	const fits = `<p>${'x'.repeat(MAX_COMMENT_SOURCE_CHARS - wrapper)}</p>`;
	const fitting = await seed({ html: page(fits), selector: 'p', tagName: 'p', text: 'x' });
	assert.deepEqual(await fitting.source(), { source: fits, sourceCount: 1, sourceOccurrence: 1 });
	const over = `<p>${'x'.repeat(MAX_COMMENT_SOURCE_CHARS - wrapper + 1)}</p>`;
	const overSeeded = await seed({ html: page(over), selector: 'p', tagName: 'p', text: 'x' });
	assert.deepEqual(await overSeeded.source(), { noSource: NO_SOURCE_TOO_LONG });
});

test('non-ASCII text counts in string length', async () => {
	const wrapper = '<p></p>'.length;
	const fits = `<p>${'ž'.repeat(MAX_COMMENT_SOURCE_CHARS - wrapper)}</p>`;
	const seeded = await seed({ html: page(fits), selector: 'p', tagName: 'p', text: 'žž' });
	assert.deepEqual(await seeded.source(), { source: fits, sourceCount: 1, sourceOccurrence: 1 });
	const over = `<p>${'ž'.repeat(MAX_COMMENT_SOURCE_CHARS - wrapper + 1)}</p>`;
	const overSeeded = await seed({ html: page(over), selector: 'p', tagName: 'p', text: 'žž' });
	assert.deepEqual(await overSeeded.source(), { noSource: NO_SOURCE_TOO_LONG });
});

test('a CRLF file keeps its line endings inside the source', async () => {
	const html = '<!DOCTYPE html>\r\n<html><body>\r\n<p>\r\n  Hello\r\n</p>\r\n</body></html>';
	const seeded = await seed({ html, selector: 'p', tagName: 'p', text: 'Hello' });
	const result = await seeded.source();
	assert.ok('source' in result);
	assert.equal(result.source, '<p>\r\n  Hello\r\n</p>');
	assert.ok(html.includes(result.source));
});

// Row 3: the file changed between the flags read (getComment) and the source read.
test('a frame deleted after the flags read gives no source and does not throw', async () => {
	const seeded = await seed({ html: page('<p>x</p>'), selector: 'p', tagName: 'p', text: 'x' });
	const comment = await seeded.view();
	await unlink(seeded.htmlPath);
	assert.deepEqual(await seeded.sourceOf(comment), { noSource: NO_SOURCE_FRAME_GONE });
});

test('a frame path turned into a directory after the flags read gives no source', async () => {
	const seeded = await seed({ html: page('<p>x</p>'), selector: 'p', tagName: 'p', text: 'x' });
	const comment = await seeded.view();
	await unlink(seeded.htmlPath);
	await mkdir(seeded.htmlPath);
	assert.deepEqual(await seeded.sourceOf(comment), { noSource: NO_SOURCE_FRAME_GONE });
});

test('a target rewritten after the flags read gives no source', async () => {
	const seeded = await seed({ html: page('<p>old</p>'), selector: 'p', tagName: 'p', text: 'old' });
	const comment = await seeded.view();
	await writeFile(seeded.htmlPath, page('<p>new</p>'), 'utf8');
	assert.deepEqual(await seeded.sourceOf(comment), { noSource: NO_SOURCE_NO_RANGE });
});
