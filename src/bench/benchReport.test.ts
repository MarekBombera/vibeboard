import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import { type BenchRecord, benchGroupRecords, benchReportMarkdown, benchStat } from './benchReport';

const record = (overrides: Partial<BenchRecord>): BenchRecord => ({
	schema: 1,
	sessionId: '2026-12-09T17-00-00.000Z',
	label: 'run',
	startedAt: '2026-12-09T17:00:00.000Z',
	commit: 'abc1234',
	dirty: false,
	mcpSha256: 'm'.repeat(64),
	skillSha256: 's'.repeat(64),
	arm: 'baseline',
	agent: 'claude',
	cliVersion: '2.1.332',
	model: 'claude-sonnet-5-5',
	effort: 'high',
	flow: 'small-change',
	variant: 'catalog',
	run: 1,
	success: true,
	checks: [],
	timedOut: false,
	wallMs: 1000,
	turns: 3,
	tokens: { inputUncached: 100, cacheRead: 1000, cacheWrite: 50, output: 20 },
	toolCalls: { 'vibeboard.list_artboards': 1, 'vibeboard.edit_artboard': 1, Read: 2 },
	toolErrors: [],
	htmlCharsPosted: 30,
	toolResultChars: 900,
	nativeWriteSuspects: [],
	contamination: [],
	...overrides,
});

test('median of an even count averages the middle pair; null is left out and counted', () => {
	assert.deepEqual(benchStat([4, null, 1, 3, 2]), {
		median: 2.5,
		min: 1,
		max: 4,
		reported: 4,
		of: 5,
	});
	assert.deepEqual(benchStat([null]), { median: null, min: null, max: null, reported: 0, of: 1 });
});

test('two sessions pool into one group; a different skill hash splits off', () => {
	const groups = benchGroupRecords([
		record({ run: 1, tokens: { inputUncached: 100, cacheRead: 1, cacheWrite: 0, output: 10 } }),
		record({
			run: 2,
			success: false,
			tokens: { inputUncached: 300, cacheRead: 1, cacheWrite: 0, output: 30 },
		}),
		record({
			sessionId: '2026-12-10T09-00-00.000Z',
			run: 1,
			tokens: { inputUncached: 200, cacheRead: 1, cacheWrite: 0, output: null },
		}),
		record({ skillSha256: 't'.repeat(64), arm: 'native-read' }),
	]);
	assert.equal(groups.length, 2);
	const pooled = groups.find(({ runs }) => runs === 3);
	assert.ok(pooled !== undefined);
	assert.equal(pooled.successes, 2);
	assert.equal(pooled.stats.inputUncached?.median, 200);
	assert.deepEqual(pooled.stats.output, { median: 20, min: 10, max: 30, reported: 2, of: 3 });
	assert.equal(pooled.stats.vibeboardCalls?.median, 2);
	// First run: run 1 of the earliest session, not run 1 of the later one.
	assert.equal(pooled.firstRun?.tokens.inputUncached, 100);
});

test('the report keeps measured runs apart from dry runs and marks partial reporting', () => {
	const markdown = benchReportMarkdown(
		[
			record({}),
			record({ run: 2, tokens: { inputUncached: null, cacheRead: 1, cacheWrite: 0, output: 1 } }),
			record({ label: 'dry' }),
		],
		['2026-12-09T17-00-00.000Z'],
	);
	const [measured, other] = markdown.split('## Other runs');
	assert.match(measured ?? '', /\| 2 \| 2 \| 0 \|/);
	assert.match(measured ?? '', /1 of 2 reported/);
	assert.match(other ?? '', /\| 1 \| 1 \| 0 \|/);
	// The group key is one cell: every table row has as many cells as its header.
	const rows = markdown.split('\n').filter((line) => line.startsWith('| '));
	assert.ok(rows.length > 0);
	for (const row of rows) {
		assert.equal(row.split(' | ').length, rows[0]?.split(' | ').length);
	}
});
