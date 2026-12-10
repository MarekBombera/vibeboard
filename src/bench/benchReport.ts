import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { BenchTokens } from './benchAgents';
import type { BenchCheck, BenchFlowId, BenchVariant } from './benchFlows';

// 14a benchmark: run records (one JSON line per run in .bench/results/<sessionId>.jsonl) and the
// report that groups them. Local and gitignored; benchmark.md quotes the report.

export type BenchRecord = {
	schema: 1;
	sessionId: string;
	label: 'smoke' | 'dry' | 'run';
	startedAt: string;
	commit: string;
	dirty: boolean;
	mcpSha256: string | null;
	skillSha256: string | null;
	// A string, not BenchArm: records from the retired native-read arm still load and group.
	arm: string;
	agent: 'claude' | 'codex' | 'grok' | 'cursor-ide';
	cliVersion: string | null;
	model: string | null;
	effort: string | null;
	flow: BenchFlowId;
	variant: BenchVariant | null;
	// 0 = a Claude warm-up run (14d2a), never judged; 1..n measured.
	run: number;
	success: boolean;
	checks: BenchCheck[];
	timedOut: boolean;
	wallMs: number;
	turns: number | null;
	tokens: BenchTokens;
	toolCalls: Record<string, number>;
	toolErrors: { tool: string; code: string | null }[];
	htmlCharsPosted: number | null;
	toolResultChars: number | null;
	// Absent in records written before the 14b follow-up.
	nativeResultChars?: number | null;
	// Absent in records written before 14d2a; nativeResultChars before 14d2a counts every
	// non-Vibeboard result (not recomputed).
	otherResultChars?: number | null;
	// Absent in records written before 14c.
	copyCalls?: number;
	nativeWriteSuspects: string[];
	contamination: string[];
};

export const benchReadRecords = async (
	resultsDir: string,
	sessionIds: readonly string[],
): Promise<BenchRecord[]> => {
	const records: BenchRecord[] = [];
	for (const sessionId of sessionIds) {
		const text = await readFile(join(resultsDir, `${sessionId}.jsonl`), 'utf8');
		for (const line of text.split('\n')) {
			if (line.trim() !== '') {
				// Our own file, written by bench.live.test.ts with this schema.
				records.push(JSON.parse(line) as BenchRecord);
			}
		}
	}
	return records;
};

type Stat = {
	median: number | null;
	min: number | null;
	max: number | null;
	reported: number;
	of: number;
};

export const benchStat = (values: readonly (number | null)[]): Stat => {
	const known = values
		.filter((value): value is number => value !== null)
		.sort((left, right) => left - right);
	const middle = Math.floor(known.length / 2);
	const median =
		known.length === 0
			? null
			: known.length % 2 === 1
				? (known[middle] ?? null)
				: ((known[middle - 1] ?? 0) + (known[middle] ?? 0)) / 2;
	return {
		median,
		min: known[0] ?? null,
		max: known.at(-1) ?? null,
		reported: known.length,
		of: values.length,
	};
};

const vibeboardCalls = (record: BenchRecord): number =>
	Object.entries(record.toolCalls)
		.filter(([tool]) => tool.startsWith('vibeboard.'))
		.reduce((total, [, count]) => total + count, 0);

// Does not move with cache placement: a cold run only shifts tokens from cacheRead to cacheWrite.
const totalInput = ({ tokens }: BenchRecord): number | null =>
	tokens.inputUncached === null || tokens.cacheRead === null || tokens.cacheWrite === null
		? null
		: tokens.inputUncached + tokens.cacheRead + tokens.cacheWrite;

const METRICS: readonly [string, (record: BenchRecord) => number | null][] = [
	['inputUncached', (record) => record.tokens.inputUncached],
	['cacheRead', (record) => record.tokens.cacheRead],
	['cacheWrite', (record) => record.tokens.cacheWrite],
	['totalInput', totalInput],
	['output', (record) => record.tokens.output],
	['turns', (record) => record.turns],
	['vibeboardCalls', vibeboardCalls],
	['htmlCharsPosted', (record) => record.htmlCharsPosted],
	['toolResultChars', (record) => record.toolResultChars],
	['nativeResultChars', (record) => record.nativeResultChars ?? null],
	['otherResultChars', (record) => record.otherResultChars ?? null],
	['wallMs', (record) => record.wallMs],
];

export type BenchRecordRole = 'warm-up' | 'no-usage' | 'judged';

// no-usage: a provider failure that never reached the model (the 14c Grok `High Load` records).
// A cursor-ide record reports no tokens by design, so it stays judged. A run-0 record is a warm-up
// even with no usage, so it never lands in a measured table (14d2a audit F-488).
export const benchRecordRoles = (
	records: readonly BenchRecord[],
): Map<BenchRecord, BenchRecordRole> =>
	new Map(
		records.map((record) => {
			const { inputUncached, cacheRead, cacheWrite, output } = record.tokens;
			const noUsage =
				record.agent !== 'cursor-ide' &&
				inputUncached === null &&
				cacheRead === null &&
				cacheWrite === null &&
				output === null;
			return [record, record.run === 0 ? 'warm-up' : noUsage ? 'no-usage' : 'judged'];
		}),
	);

export type BenchGroup = {
	key: string;
	records: BenchRecord[];
	// The judged members: stats, successes and verdicts read only these.
	judgedRecords: BenchRecord[];
	runs: number;
	judged: number;
	successes: number;
	contaminated: number;
	stats: Record<string, Stat>;
};

const cellKey = (record: BenchRecord): string =>
	[
		record.model ?? '-',
		record.effort ?? '-',
		record.arm,
		record.agent,
		record.flow,
		record.variant ?? '-',
	].join(' | ');

const buildKey = (record: BenchRecord): string =>
	[record.commit, record.mcpSha256 ?? '-', record.skillSha256 ?? '-'].join(' | ');

const groupKey = (record: BenchRecord): string => `${buildKey(record)} | ${cellKey(record)}`;

// by `build` (the report tables) or by `cell` across builds (a verdict's reference).
export const benchGroupRecords = (
	records: readonly BenchRecord[],
	roles: ReadonlyMap<BenchRecord, BenchRecordRole>,
	by: 'build' | 'cell' = 'build',
): BenchGroup[] => {
	const groups = new Map<string, BenchRecord[]>();
	for (const record of records) {
		const key = by === 'build' ? groupKey(record) : cellKey(record);
		groups.set(key, [...(groups.get(key) ?? []), record]);
	}
	return [...groups.entries()]
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, members]) => {
			const judgedRecords = members.filter((record) => roles.get(record) === 'judged');
			return {
				key,
				records: members,
				judgedRecords,
				runs: members.length,
				judged: judgedRecords.length,
				successes: judgedRecords.filter(({ success }) => success).length,
				contaminated: members.filter(({ contamination }) => contamination.length > 0).length,
				stats: Object.fromEntries(
					METRICS.map(([name, read]) => [name, benchStat(judgedRecords.map(read))]),
				),
			};
		});
};

// ---------- verdicts ----------

type JudgedMetric = 'output' | 'totalInput' | 'vibeboardCalls';

type MetricVerdict = {
	verdict: 'win' | 'loss' | 'no clear win' | 'not judged';
	metric: JudgedMetric | null;
	changePercent: number | null;
	change: number | null;
};

export type BenchVerdict = { tokens: MetricVerdict; calls: MetricVerdict; reason: string | null };

const MIN_JUDGED_RUNS = 3;

const NOT_JUDGED: MetricVerdict = {
	verdict: 'not judged',
	metric: null,
	changePercent: null,
	change: null,
};

const NO_CLEAR_WIN: MetricVerdict = { ...NOT_JUDGED, verdict: 'no clear win' };

const failures = (group: BenchGroup): number => group.judged - group.successes;

// A metric is judged only when every judged run on both sides reported it.
const complete = (
	stat: Stat | undefined,
): stat is Stat & { median: number; min: number; max: number } =>
	stat !== undefined && stat.reported > 0 && stat.reported === stat.of;

const round1 = (value: number): number => Math.round(value * 10) / 10;

const changed = (
	verdict: 'win' | 'loss',
	metric: JudgedMetric,
	candidate: BenchGroup,
	reference: BenchGroup,
): MetricVerdict => {
	const candidateMedian = candidate.stats[metric]?.median ?? 0;
	const referenceMedian = reference.stats[metric]?.median ?? 0;
	const change = candidateMedian - referenceMedian;
	return {
		verdict,
		metric,
		change,
		changePercent: referenceMedian === 0 ? null : round1((change / referenceMedian) * 100),
	};
};

// lower wholly below higher on `metric`; the other metric's lower median not above higher's max;
// lower has no more failed judged runs.
const below = ({
	lower,
	higher,
	metric,
	other,
}: {
	lower: BenchGroup;
	higher: BenchGroup;
	metric: JudgedMetric;
	other: JudgedMetric | null;
}): boolean => {
	const low = lower.stats[metric];
	const high = higher.stats[metric];
	if (!complete(low) || !complete(high) || failures(lower) > failures(higher)) {
		return false;
	}
	const otherLow = other === null ? undefined : lower.stats[other];
	const otherHigh = other === null ? undefined : higher.stats[other];
	const otherOk = !complete(otherLow) || !complete(otherHigh) || otherLow.median <= otherHigh.max;
	return low.max < high.min && otherOk;
};

const judgeMetrics = (
	candidate: BenchGroup,
	reference: BenchGroup,
	metrics: readonly [JudgedMetric, JudgedMetric | null][],
): MetricVerdict => {
	const judgeable = metrics.filter(
		([metric]) => complete(candidate.stats[metric]) && complete(reference.stats[metric]),
	);
	if (judgeable.length === 0) {
		return NOT_JUDGED;
	}
	for (const [metric, other] of judgeable) {
		if (below({ lower: candidate, higher: reference, metric, other })) {
			return changed('win', metric, candidate, reference);
		}
	}
	for (const [metric, other] of judgeable) {
		if (below({ lower: reference, higher: candidate, metric, other })) {
			return changed('loss', metric, candidate, reference);
		}
	}
	return NO_CLEAR_WIN;
};

// benchmark.md § Win threshold (amended 2026-12-10).
export const benchVerdict = ({
	candidate,
	reference,
}: {
	candidate: BenchGroup;
	reference: BenchGroup;
}): BenchVerdict => {
	const contaminated = [...candidate.judgedRecords, ...reference.judgedRecords].some(
		({ contamination }) => contamination.length > 0,
	);
	const reason = contaminated
		? 'contaminated'
		: candidate.judged < MIN_JUDGED_RUNS || reference.judged < MIN_JUDGED_RUNS
			? 'too few judged runs'
			: new Set(reference.judgedRecords.map(buildKey)).size > 1
				? 'reference mixes builds'
				: null;
	if (reason !== null) {
		return { tokens: NOT_JUDGED, calls: NOT_JUDGED, reason };
	}
	return {
		tokens: judgeMetrics(candidate, reference, [
			['output', 'totalInput'],
			['totalInput', 'output'],
		]),
		calls: judgeMetrics(candidate, reference, [['vibeboardCalls', null]]),
		reason: null,
	};
};

const signed = (value: number): string => (value > 0 ? `+${value}` : String(value));

const formatVerdict = (verdict: MetricVerdict, reason: string | null): string => {
	switch (verdict.verdict) {
		case 'win':
		case 'loss':
			return `${verdict.verdict} (${verdict.metric ?? '?'}, ${signed(verdict.change ?? 0)}, ${verdict.changePercent === null ? 'n/a' : `${signed(verdict.changePercent)}%`})`;
		case 'no clear win':
			return 'no clear win';
		case 'not judged':
			return `not judged (${reason ?? 'metric not reported'})`;
	}
};

// ---------- report ----------

const shortHashes = (text: string): string =>
	text.replace(/[0-9a-f]{64}/g, (hash) => hash.slice(0, 12)).replaceAll(' | ', ', ');

const formatStat = (stat: Stat | undefined): string => {
	if (stat === undefined || stat.reported === 0) {
		return 'n/a';
	}
	const range = `${stat.median} (${stat.min}-${stat.max})`;
	return stat.reported === stat.of ? range : `${range}, ${stat.reported} of ${stat.of} reported`;
};

const table = (
	groups: readonly BenchGroup[],
	extra?: { name: string; value: (group: BenchGroup) => string },
): string[] => [
	`| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Judged | Successes | Contaminated | ${METRICS.map(([name]) => name).join(' | ')}${extra === undefined ? '' : ` | ${extra.name}`} |`,
	`| --- | --- | --- | --- | --- | ${METRICS.map(() => '---').join(' | ')}${extra === undefined ? '' : ' | ---'} |`,
	...groups.map(
		(group) =>
			`| ${shortHashes(group.key)} | ${group.runs} | ${group.judged} | ${group.successes} | ${group.contaminated} | ${METRICS.map(([name]) => formatStat(group.stats[name])).join(' | ')}${extra === undefined ? '' : ` | ${extra.value(group)}`} |`,
	),
];

// Only label-run, non-warm-up records of a reference feed its verdicts, grouped per cell.
const referenceGroups = (records: readonly BenchRecord[]): Map<string, BenchGroup> => {
	const roles = benchRecordRoles(records);
	const measured = records.filter(
		(record) => record.label === 'run' && roles.get(record) !== 'warm-up',
	);
	return new Map(benchGroupRecords(measured, roles, 'cell').map((group) => [group.key, group]));
};

const verdictCells = (
	candidate: BenchGroup,
	references: Map<string, BenchGroup> | undefined,
): string[] => {
	const first = candidate.records[0];
	const reference =
		references === undefined || first === undefined ? undefined : references.get(cellKey(first));
	if (reference === undefined) {
		return ['n/a', 'n/a'];
	}
	const verdict = benchVerdict({ candidate, reference });
	return [
		formatVerdict(verdict.tokens, verdict.reason),
		formatVerdict(verdict.calls, verdict.reason),
	];
};

const sessionsOf = (records: readonly BenchRecord[]): string =>
	[...new Set(records.map(({ sessionId }) => sessionId))].sort().join(', ');

export const benchReportMarkdown = (
	records: readonly BenchRecord[],
	sessionIds: readonly string[],
	references?: { baseline?: readonly BenchRecord[]; previous?: readonly BenchRecord[] },
): string => {
	const roles = benchRecordRoles(records);
	const measured = records.filter(
		(record) => record.label === 'run' && roles.get(record) !== 'warm-up',
	);
	const warmups = records.filter(
		(record) => record.label === 'run' && roles.get(record) === 'warm-up',
	);
	const other = records.filter(({ label }) => label !== 'run');
	const builds = new Map<string, Set<string>>();
	for (const record of records) {
		const build = `commit ${record.commit}${record.dirty ? ' (dirty)' : ''}, mcp ${record.mcpSha256 ?? '-'}, skill ${record.skillSha256 ?? '-'}, ${record.arm}`;
		const seen = builds.get(build) ?? new Set<string>();
		seen.add(`${record.agent} ${record.cliVersion ?? '?'} ${record.model ?? '?'}`);
		builds.set(build, seen);
	}
	const measuredGroups = benchGroupRecords(measured, roles);
	const judgedCacheWrite = new Map(
		measuredGroups.map((group) => [group.key, group.stats.cacheWrite?.median ?? null]),
	);
	// A warm-up row shows its own numbers, so its members count as shown, not judged.
	const warmupGroups = benchGroupRecords(
		warmups,
		new Map(warmups.map((record) => [record, 'judged'])),
	);
	const baseline =
		references?.baseline === undefined ? undefined : referenceGroups(references.baseline);
	const previous =
		references?.previous === undefined ? undefined : referenceGroups(references.previous);
	const verdicts =
		baseline === undefined && previous === undefined
			? []
			: [
					'## Verdicts',
					'',
					...(references?.baseline === undefined
						? []
						: [`vs 14a: ${sessionsOf(references.baseline)}`, '']),
					...(references?.previous === undefined
						? []
						: [`vs previous: ${sessionsOf(references.previous)}`, '']),
					'| Cell (model, effort, arm, agent, flow, variant) | Candidate build (commit, mcp, skill) | Tokens vs 14a | Calls vs 14a | Tokens vs previous | Calls vs previous |',
					'| --- | --- | --- | --- | --- | --- |',
					...measuredGroups.flatMap((group) => {
						const first = group.records[0];
						return first === undefined
							? []
							: [
									`| ${shortHashes(cellKey(first))} | ${shortHashes(buildKey(first))} | ${verdictCells(group, baseline).join(' | ')} | ${verdictCells(group, previous).join(' | ')} |`,
								];
					}),
					'',
				];
	return [
		'# Benchmark report',
		'',
		`Sessions: ${sessionIds.join(', ')}`,
		'',
		...[...builds.entries()].map(
			([build, agents]) => `- ${build}: ${[...agents].sort().join('; ')}`,
		),
		'',
		'## Measured runs (label run)',
		'',
		...table(measuredGroups),
		'',
		...verdicts,
		'## Warm-up runs (run 0, never judged)',
		'',
		...(warmupGroups.length === 0
			? ['None.']
			: table(warmupGroups, {
					name: 'coldPremium',
					value: (group) => {
						const warm = group.stats.cacheWrite?.median ?? null;
						const judged = judgedCacheWrite.get(group.key) ?? null;
						return warm === null || judged === null ? 'n/a' : String(warm - judged);
					},
				})),
		'',
		'## Other runs (smoke, dry)',
		'',
		...(other.length === 0 ? ['None.'] : table(benchGroupRecords(other, benchRecordRoles(other)))),
		'',
	].join('\n');
};

// ---------- static report (no agent) ----------

export type BenchStaticPrefix = {
	instructionsChars: number;
	toolsListChars: number;
	tools: { name: string; descriptionChars: number; inputSchemaChars: number }[];
};

export type BenchIdealPath = {
	cell: string;
	calls: { tool: string; resultChars: number }[];
	checks: BenchCheck[];
};

export const benchStaticMarkdown = ({
	commit,
	prefix,
	paths,
}: {
	commit: string;
	prefix: BenchStaticPrefix;
	paths: readonly BenchIdealPath[];
}): string =>
	[
		'# Benchmark static report',
		'',
		`Commit ${commit}. Characters, not tokens; no agent ran.`,
		'',
		'## Prefix every session pays',
		'',
		`- initialize instructions: ${prefix.instructionsChars}`,
		`- tools/list result: ${prefix.toolsListChars}`,
		'',
		'| Tool | Description | Input schema |',
		'| --- | --- | --- |',
		...prefix.tools.map(
			({ name, descriptionChars, inputSchemaChars }) =>
				`| ${name} | ${descriptionChars} | ${inputSchemaChars} |`,
		),
		'',
		'## Ideal paths',
		'',
		...paths.flatMap(({ cell, calls, checks }) => {
			const failed = checks.filter(({ pass }) => !pass);
			return [
				`### ${cell}`,
				'',
				`${calls.length} calls, ${calls.reduce((total, { resultChars }) => total + resultChars, 0)} result chars; checks ${failed.length === 0 ? 'pass' : `FAIL: ${failed.map(({ name }) => name).join(', ')}`}.`,
				'',
				'| # | Tool | Result chars |',
				'| --- | --- | --- |',
				...calls.map(
					({ tool, resultChars }, index) => `| ${index + 1} | ${tool} | ${resultChars} |`,
				),
				'',
			];
		}),
	].join('\n');
