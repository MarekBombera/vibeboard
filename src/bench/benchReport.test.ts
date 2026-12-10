import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';

import {
	type BenchGroup,
	type BenchRecord,
	benchGroupRecords,
	benchRecordRoles,
	benchReportMarkdown,
	benchStat,
	benchStaticMarkdown,
	benchVerdict,
} from './benchReport';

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

const grouped = (records: BenchRecord[]): ReturnType<typeof benchGroupRecords> =>
	benchGroupRecords(records, benchRecordRoles(records));

test('two sessions pool into one group; a different skill hash splits off', () => {
	const groups = grouped([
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
	assert.equal(pooled.judged, 3);
	assert.equal(pooled.successes, 2);
	assert.equal(pooled.stats.inputUncached?.median, 200);
	assert.deepEqual(pooled.stats.output, { median: 20, min: 10, max: 30, reported: 2, of: 3 });
	assert.equal(pooled.stats.vibeboardCalls?.median, 2);
	// totalInput is the sum of the three input classes, null when one is missing.
	assert.deepEqual(pooled.stats.totalInput, {
		median: 201,
		min: 101,
		max: 301,
		reported: 3,
		of: 3,
	});
	assert.equal(
		grouped([
			record({ tokens: { inputUncached: null, cacheRead: 1, cacheWrite: 0, output: 1 } }),
		])[0]?.stats.totalInput?.reported,
		0,
	);
});

test('a no-usage record counts in Runs, not in Judged, stats or successes; a warm-up is its own table', () => {
	const noUsage = record({
		run: 3,
		success: false,
		tokens: { inputUncached: null, cacheRead: null, cacheWrite: null, output: null },
	});
	const warmup = record({
		run: 0,
		tokens: { inputUncached: 100, cacheRead: 0, cacheWrite: 900, output: 20 },
	});
	const records = [record({ run: 1 }), record({ run: 2 }), noUsage, warmup];
	const roles = benchRecordRoles(records);
	assert.equal(roles.get(noUsage), 'no-usage');
	assert.equal(roles.get(warmup), 'warm-up');
	assert.equal(
		benchRecordRoles([record({ agent: 'cursor-ide', tokens: noUsage.tokens })])
			.values()
			.next().value,
		'judged',
	);
	const markdown = benchReportMarkdown(records, ['s']);
	const [measured, rest] = markdown.split('## Warm-up runs');
	// Runs 3 (two judged + no-usage), Judged 2, Successes 2: the warm-up is not in this table.
	assert.match(
		measured ?? '',
		/\| 3 \| 2 \| 2 \| 0 \| 100 \(100-100\) \| 1000 \(1000-1000\) \| 50 /,
	);
	// coldPremium = 900 - judged median 50.
	assert.match(rest?.split('## Other runs')[0] ?? '', /\| 850 \|\n/);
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
	assert.match(measured ?? '', /\| 2 \| 2 \| 2 \| 0 \|/);
	assert.match(measured ?? '', /1 of 2 reported/);
	assert.match(other ?? '', /\| 1 \| 1 \| 1 \| 0 \|/);
	// The group key is one cell: every table row has as many cells as its header.
	const rows = markdown.split('\n').filter((line) => line.startsWith('| '));
	assert.ok(rows.length > 0);
	for (const row of rows) {
		assert.equal(row.split(' | ').length, rows[0]?.split(' | ').length);
	}
});

// One group per side from per-run (output, totalInput, calls) triples; inputUncached carries totalInput.
const side = (
	runs: readonly [number | null, number, number][],
	overrides: Partial<BenchRecord> = {},
): BenchGroup => {
	const records = runs.map(([output, total, calls], index) =>
		record({
			run: index + 1,
			tokens: { inputUncached: total, cacheRead: 0, cacheWrite: 0, output },
			toolCalls: { 'vibeboard.edit_artboard': calls },
			...overrides,
		}),
	);
	const [group] = benchGroupRecords(records, benchRecordRoles(records), 'cell');
	assert.ok(group !== undefined);
	return group;
};

const reference = side([
	[700, 10_000, 4],
	[690, 10_100, 4],
	[710, 10_200, 5],
]);

test('verdicts: wins on output or totalInput, losses, overlaps and touching ranges', () => {
	const outputWin = benchVerdict({
		candidate: side([
			[500, 10_000, 4],
			[515, 10_050, 4],
			[530, 10_100, 4],
		]),
		reference,
	});
	assert.deepEqual(outputWin.tokens, {
		verdict: 'win',
		metric: 'output',
		change: -185,
		changePercent: -26.4,
	});
	assert.equal(outputWin.calls.verdict, 'no clear win');

	const totalWin = benchVerdict({
		candidate: side([
			[680, 9_000, 2],
			[700, 9_100, 2],
			[720, 9_200, 3],
		]),
		reference,
	});
	assert.equal(totalWin.tokens.verdict, 'win');
	assert.equal(totalWin.tokens.metric, 'totalInput');
	assert.deepEqual(totalWin.calls, {
		verdict: 'win',
		metric: 'vibeboardCalls',
		change: -2,
		changePercent: -50,
	});

	const loss = benchVerdict({
		candidate: side([
			[700, 11_000, 4],
			[700, 11_200, 4],
			[700, 11_300, 4],
		]),
		reference,
	});
	assert.deepEqual(loss.tokens, {
		verdict: 'loss',
		metric: 'totalInput',
		change: 1100,
		changePercent: 10.9,
	});

	const overlap = side([
		[600, 10_000, 4],
		[650, 10_100, 4],
		[700, 10_200, 4],
	]);
	assert.equal(benchVerdict({ candidate: overlap, reference }).tokens.verdict, 'no clear win');

	// Candidate highest equals reference lowest: no clear win, both ways.
	const touching = side([
		[600, 10_000, 4],
		[640, 10_100, 4],
		[690, 10_200, 4],
	]);
	assert.equal(benchVerdict({ candidate: touching, reference }).tokens.verdict, 'no clear win');
	const touchingHigh = side([
		[710, 10_000, 4],
		[750, 10_100, 4],
		[800, 10_200, 4],
	]);
	assert.equal(benchVerdict({ candidate: touchingHigh, reference }).tokens.verdict, 'no clear win');
});

test('verdicts: one more failure blocks a win; contamination, 2 runs and mixed builds are not judged', () => {
	const winning: [number, number, number][] = [
		[500, 10_000, 4],
		[515, 10_050, 4],
		[530, 10_100, 4],
	];
	const failed = side(winning);
	const [firstRecord] = failed.judgedRecords;
	assert.ok(firstRecord !== undefined);
	firstRecord.success = false;
	const failedGroup = benchGroupRecords(
		failed.records,
		benchRecordRoles(failed.records),
		'cell',
	)[0];
	assert.ok(failedGroup !== undefined);
	assert.equal(benchVerdict({ candidate: failedGroup, reference }).tokens.verdict, 'no clear win');

	const contaminated = benchVerdict({
		candidate: side(winning, { contamination: ['mcp server: other'] }),
		reference,
	});
	assert.deepEqual(contaminated, {
		tokens: { verdict: 'not judged', metric: null, change: null, changePercent: null },
		calls: { verdict: 'not judged', metric: null, change: null, changePercent: null },
		reason: 'contaminated',
	});
	assert.equal(
		benchVerdict({ candidate: side(winning.slice(0, 2)), reference }).reason,
		'too few judged runs',
	);
	const mixedRecords = [
		...reference.records,
		record({
			commit: 'def5678',
			run: 4,
			tokens: { inputUncached: 10_000, cacheRead: 0, cacheWrite: 0, output: 700 },
		}),
	];
	const [mixed] = benchGroupRecords(mixedRecords, benchRecordRoles(mixedRecords), 'cell');
	assert.ok(mixed !== undefined);
	assert.equal(
		benchVerdict({ candidate: side(winning), reference: mixed }).reason,
		'reference mixes builds',
	);

	// A null output leaves totalInput judged.
	const nullOutput = benchVerdict({
		candidate: side([
			[null, 9_000, 4],
			[null, 9_100, 4],
			[null, 9_200, 4],
		]),
		reference,
	});
	assert.equal(nullOutput.tokens.metric, 'totalInput');
	assert.equal(nullOutput.tokens.verdict, 'win');

	const zero = side([
		[0, 0, 0],
		[0, 0, 0],
		[0, 0, 0],
	]);
	const fromZero = benchVerdict({
		candidate: side([
			[5, 5, 1],
			[5, 5, 1],
			[5, 5, 1],
		]),
		reference: zero,
	});
	assert.equal(fromZero.tokens.verdict, 'loss');
	assert.equal(fromZero.tokens.changePercent, null);
});

test('the Verdicts table appears only with a reference, n/a for the one not given', () => {
	const candidate = [1, 2, 3].map((run) =>
		record({
			run,
			commit: 'new0001',
			tokens: { inputUncached: 10, cacheRead: 0, cacheWrite: 0, output: 5 },
		}),
	);
	const baseline = [1, 2, 3].map((run) =>
		record({
			run,
			sessionId: 'base',
			tokens: { inputUncached: 100, cacheRead: 0, cacheWrite: 0, output: 50 },
		}),
	);
	assert.doesNotMatch(benchReportMarkdown(candidate, ['c']), /## Verdicts/);
	const markdown = benchReportMarkdown(candidate, ['c'], { baseline });
	assert.match(markdown, /vs 14a: base/);
	assert.match(markdown, /\| win \(output, -45, -90%\) \| no clear win \| n\/a \| n\/a \|/);
});

test('the static report lists the prefix and each ideal path with its total', () => {
	const markdown = benchStaticMarkdown({
		commit: 'abc1234',
		prefix: {
			instructionsChars: 12_000,
			toolsListChars: 30_000,
			tools: [{ name: 'list_artboards', descriptionChars: 200, inputSchemaChars: 150 }],
		},
		paths: [
			{
				cell: 'small-change:catalog',
				calls: [
					{ tool: 'list_artboards', resultChars: 400 },
					{ tool: 'edit_artboard', resultChars: 300 },
				],
				checks: [{ name: 'edited', pass: true, detail: '' }],
			},
		],
	});
	assert.match(markdown, /initialize instructions: 12000/);
	assert.match(markdown, /\| list_artboards \| 200 \| 150 \|/);
	assert.match(markdown, /2 calls, 700 result chars; checks pass\./);
	assert.match(markdown, /\| 2 \| edit_artboard \| 300 \|/);
});

test('verdicts: the other metric blocks a win; calls judged alone; reference contamination', () => {
	// Output wholly below, but totalInput's median sits above the reference's highest (10,200).
	const otherAbove = benchVerdict({
		candidate: side([
			[500, 11_000, 4],
			[515, 11_100, 4],
			[530, 11_200, 4],
		]),
		reference,
	});
	assert.equal(otherAbove.tokens.verdict, 'no clear win');

	const callsOnly = benchVerdict({
		candidate: side([
			[680, 10_000, 2],
			[700, 10_100, 2],
			[720, 10_200, 3],
		]),
		reference,
	});
	assert.equal(callsOnly.tokens.verdict, 'no clear win');
	assert.deepEqual(callsOnly.calls, {
		verdict: 'win',
		metric: 'vibeboardCalls',
		change: -2,
		changePercent: -50,
	});

	const callsLoss = benchVerdict({
		candidate: side([
			[700, 10_100, 6],
			[700, 10_100, 6],
			[700, 10_100, 7],
		]),
		reference,
	});
	assert.equal(callsLoss.calls.verdict, 'loss');

	const dirtyReference = side(
		[
			[700, 10_000, 4],
			[690, 10_100, 4],
			[710, 10_200, 5],
		],
		{ contamination: ['skills: other'] },
	);
	assert.equal(
		benchVerdict({
			candidate: side([
				[500, 9_000, 2],
				[500, 9_000, 2],
				[500, 9_000, 2],
			]),
			reference: dirtyReference,
		}).reason,
		'contaminated',
	);
});

test('a warm-up with no usage stays a warm-up; reference warm-ups and other cells never judge', () => {
	const failedWarmup = record({
		run: 0,
		tokens: { inputUncached: null, cacheRead: null, cacheWrite: null, output: null },
	});
	assert.equal(benchRecordRoles([failedWarmup]).get(failedWarmup), 'warm-up');

	const candidate = [1, 2, 3].map((run) =>
		record({
			run,
			commit: 'new0001',
			tokens: { inputUncached: 10, cacheRead: 0, cacheWrite: 0, output: 5 },
		}),
	);
	const vague = [1, 2, 3].map((run) => record({ run, commit: 'new0001', variant: 'vague' }));
	const baseline = [
		...[1, 2, 3].map((run) =>
			record({
				run,
				sessionId: 'base',
				tokens: { inputUncached: 100, cacheRead: 0, cacheWrite: 0, output: 50 },
			}),
		),
		// A warm-up on another commit: if it were grouped, the reference would mix builds.
		record({ run: 0, sessionId: 'base', commit: 'old0001' }),
	];
	const rows = benchReportMarkdown([...candidate, ...vague], ['c'], { baseline })
		.split('\n')
		.filter((line) => line.includes('new0001') && !line.includes('(dirty)'));
	assert.ok(rows.some((line) => /catalog .*\| win \(output/.test(line.replaceAll(',', ''))));
	assert.ok(rows.some((line) => /vague .*\| n\/a \| n\/a \|/.test(line.replaceAll(',', ''))));
});
