import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, test } from 'vite-plus/test';

import { readCommentsFile } from '../disk/commentsFile';
import { singleCommentPrompt } from '../host/commentPrompt';
import { FIRST_PAGE_ID, artboardHtmlPathSegments } from '../disk/layout';
import {
	BENCH_EDITS,
	BENCH_FIXTURES,
	type BenchSeed,
	benchBodyText,
	benchFixtureHtml,
	benchIdealPath,
	benchMetaMatchesHtml,
	benchPrompt,
	benchRunChecks,
	benchSeedWorkspace,
} from './benchFlows';

const seeds: BenchSeed[] = [];
afterEach(async () => {
	await Promise.all(
		seeds.splice(0).map(({ workspace }) => rm(workspace, { recursive: true, force: true })),
	);
});

const SIZE_RULES: Record<string, (bytes: number) => boolean> = {
	'landing.html': (bytes) => Math.abs(bytes - 34_000) <= 3_400,
	'catalog.html': (bytes) => Math.abs(bytes - 90_000) <= 9_000,
	'obchod.html': (bytes) => bytes > 40_000,
	'changelog.html': () => true,
};

const countOf = (text: string, needle: string): number => text.split(needle).length - 1;

test('fixtures meet their size rules, and obchod is mostly Czech text', async () => {
	for (const { file } of BENCH_FIXTURES) {
		const bytes = Buffer.byteLength(await benchFixtureHtml(file));
		assert.ok(SIZE_RULES[file]?.(bytes), `${file}: ${bytes} bytes`);
	}
	const text = benchBodyText(await benchFixtureHtml('obchod.html')).replace(/\s/g, '');
	const chars = Array.from(text);
	const share = chars.filter((char) => (char.codePointAt(0) ?? 0) > 0x7f).length / chars.length;
	assert.ok(share >= 0.08, `non-ASCII share ${share}`);
});

test('each find occurs once, changelog find sits on a long line, no edit holds &', async () => {
	for (const edit of Object.values(BENCH_EDITS)) {
		const html = await benchFixtureHtml(`${edit.artboardId}.html`);
		assert.equal(countOf(html, edit.find), 1, edit.find);
		assert.ok(!edit.find.includes('&') && !edit.replace.includes('&'), edit.find);
	}
	const changelog = await benchFixtureHtml('changelog.html');
	const line = changelog
		.split('\n')
		.find((candidate) => candidate.includes(BENCH_EDITS.changelog.find));
	assert.ok(line !== undefined && line.length > 2_000);
});

test('a seeded workspace keeps meta in step, and a raw write breaks it', async () => {
	const seed = await benchSeedWorkspace('small-change');
	seeds.push(seed);
	const catalogRel = artboardHtmlPathSegments(FIRST_PAGE_ID, 'catalog').join('/');
	assert.equal(
		seed.seeded.get(catalogRel)?.toString('utf8'),
		await benchFixtureHtml('catalog.html'),
		'set_artboard stores the fixture bytes as sent',
	);
	assert.equal((await benchMetaMatchesHtml(seed.workspace)).pass, true);

	const path = join(seed.workspace, catalogRel);
	await writeFile(
		path,
		(await readFile(path, 'utf8')).replace('Walnut desk lamp', 'Oak desk lamp'),
	);
	const afterEdit = await benchMetaMatchesHtml(seed.workspace);
	assert.equal(afterEdit.pass, false);
	assert.match(afterEdit.detail, /catalog\.html/);
	// The byte check passes the same native write; only the meta and suspect checks catch it.
	const checks = await benchRunChecks({
		seed,
		flow: 'small-change',
		variant: 'catalog',
		nativeWriteSuspects: [],
	});
	assert.equal(checks.find(({ name }) => name.startsWith('edited'))?.pass, true);
	assert.equal(checks.find(({ name }) => name === 'metaMatchesHtml')?.pass, false);

	const fresh = await benchSeedWorkspace('breakpoint');
	seeds.push(fresh);
	await writeFile(
		join(fresh.workspace, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'mobile')),
		'<p>no meta</p>',
	);
	assert.equal((await benchMetaMatchesHtml(fresh.workspace)).pass, false);
});

test('fix-comment seeds one open comment with a target fingerprint', async () => {
	const seed = await benchSeedWorkspace('fix-comment');
	seeds.push(seed);
	const { comments } = await readCommentsFile({
		workspaceRoot: seed.workspace,
		pageId: FIRST_PAGE_ID,
	});
	const [comment] = comments;
	assert.equal(comments.length, 1);
	assert.equal(comment?.id, seed.commentId);
	assert.equal(comment?.status, 'open');
	assert.equal(typeof comment?.targetFingerprint, 'string');
});

test('prompts start with "Using Vibeboard," and name frames by title, never by path', () => {
	const prompt = benchPrompt({
		flow: 'small-change',
		variant: 'obchod',
		seed: { workspace: '/ws', seeded: new Map(), commentId: null, comment: null },
	});
	assert.ok(prompt.startsWith('Using Vibeboard,'));
	assert.match(prompt, /Obchod frame/);
	assert.ok(prompt.includes(`"${BENCH_EDITS.obchod.find}"`));
	assert.doesNotMatch(prompt, /\.vibeboard|\.html/);
});

test('fix-comment:copy prompts with the real Copy for Agent text of the seeded comment', async () => {
	const seed = await benchSeedWorkspace('fix-comment');
	seeds.push(seed);
	assert.ok(seed.comment !== null);
	assert.equal(seed.comment.id, seed.commentId);
	assert.equal(
		benchPrompt({ flow: 'fix-comment', variant: 'copy', seed }),
		singleCommentPrompt(seed.comment),
	);
});

test('small-change:vague passes a shorter headline only, nothing else changed', async () => {
	const seed = await benchSeedWorkspace('small-change');
	seeds.push(seed);
	const landingPath = join(seed.workspace, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'landing'));
	const catalogPath = join(seed.workspace, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'catalog'));
	const landing = await readFile(landingPath, 'utf8');
	const catalog = await readFile(catalogPath, 'utf8');
	const outcome = async (): Promise<boolean> =>
		(
			await benchRunChecks({
				seed,
				flow: 'small-change',
				variant: 'vague',
				nativeWriteSuspects: [],
			})
		)
			.filter(({ name }) => name !== 'metaMatchesHtml')
			.every(({ pass }) => pass);

	assert.equal(await outcome(), false, 'unchanged headline fails');
	await writeFile(landingPath, landing.replace('Plan together, ship sooner', 'Plan, then ship'));
	assert.equal(await outcome(), true, 'shortened headline passes');
	await writeFile(
		landingPath,
		landing
			.replace('Plan together, ship sooner', 'Plan, then ship')
			.replace('Get started', 'Go now'),
	);
	assert.equal(await outcome(), false, 'a change outside the h1 fails');
	await writeFile(landingPath, landing.replace('Plan together, ship sooner', 'Plan, then ship'));
	await writeFile(catalogPath, catalog.replace('Walnut desk lamp', 'Oak desk lamp'));
	assert.equal(await outcome(), false, 'a change to another frame fails');
});

test('each scripted ideal path passes its flow checks with the expected call count', async () => {
	const expected = { 'small-change:catalog': 2, 'fix-comment': 3, 'fix-comment:copy': 2 } as const;
	for (const [cell, count] of Object.entries(expected) as [keyof typeof expected, number][]) {
		const path = await benchIdealPath(cell);
		assert.equal(path.calls.length, count, cell);
		assert.deepEqual(
			path.checks.filter(({ pass }) => !pass),
			[],
			cell,
		);
	}
});
