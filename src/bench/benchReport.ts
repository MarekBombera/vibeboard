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

const METRICS: readonly [string, (record: BenchRecord) => number | null][] = [
	['inputUncached', (record) => record.tokens.inputUncached],
	['cacheRead', (record) => record.tokens.cacheRead],
	['cacheWrite', (record) => record.tokens.cacheWrite],
	['output', (record) => record.tokens.output],
	['turns', (record) => record.turns],
	['vibeboardCalls', vibeboardCalls],
	['htmlCharsPosted', (record) => record.htmlCharsPosted],
	['toolResultChars', (record) => record.toolResultChars],
	['nativeResultChars', (record) => record.nativeResultChars ?? null],
	['wallMs', (record) => record.wallMs],
];

export type BenchGroup = {
	key: string;
	records: BenchRecord[];
	runs: number;
	successes: number;
	contaminated: number;
	stats: Record<string, Stat>;
	firstRun: BenchRecord | undefined;
};

const groupKey = (record: BenchRecord): string =>
	[
		record.commit,
		record.mcpSha256 ?? '-',
		record.skillSha256 ?? '-',
		record.model ?? '-',
		record.effort ?? '-',
		record.arm,
		record.agent,
		record.flow,
		record.variant ?? '-',
	].join(' | ');

export const benchGroupRecords = (records: readonly BenchRecord[]): BenchGroup[] => {
	const groups = new Map<string, BenchRecord[]>();
	for (const record of records) {
		const key = groupKey(record);
		groups.set(key, [...(groups.get(key) ?? []), record]);
	}
	return [...groups.entries()]
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, members]) => {
			const earliest = members.map(({ sessionId }) => sessionId).sort()[0];
			return {
				key,
				records: members,
				runs: members.length,
				successes: members.filter(({ success }) => success).length,
				contaminated: members.filter(({ contamination }) => contamination.length > 0).length,
				stats: Object.fromEntries(
					METRICS.map(([name, read]) => [name, benchStat(members.map(read))]),
				),
				// Cache state is not controlled, so run 1 is shown alone and never judged.
				firstRun: members.find((record) => record.sessionId === earliest && record.run === 1),
			};
		});
};

const formatStat = (stat: Stat | undefined): string => {
	if (stat === undefined || stat.reported === 0) {
		return 'n/a';
	}
	const range = `${stat.median} (${stat.min}-${stat.max})`;
	return stat.reported === stat.of ? range : `${range}, ${stat.reported} of ${stat.of} reported`;
};

const table = (groups: readonly BenchGroup[]): string[] => [
	`| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | ${METRICS.map(([name]) => name).join(' | ')} | First run (input / output) |`,
	`| --- | --- | --- | --- | ${METRICS.map(() => '---').join(' | ')} | --- |`,
	...groups.map(
		(group) =>
			`| ${group.key.replace(/[0-9a-f]{64}/g, (hash) => hash.slice(0, 12)).replaceAll(' | ', ', ')} | ${group.runs} | ${group.successes} | ${group.contaminated} | ${METRICS.map(([name]) => formatStat(group.stats[name])).join(' | ')} | ${group.firstRun === undefined ? 'n/a' : `${group.firstRun.tokens.inputUncached ?? 'n/a'} / ${group.firstRun.tokens.output ?? 'n/a'}`} |`,
	),
];

export const benchReportMarkdown = (
	records: readonly BenchRecord[],
	sessionIds: readonly string[],
): string => {
	const measured = records.filter(({ label }) => label === 'run');
	const other = records.filter(({ label }) => label !== 'run');
	const builds = new Map<string, Set<string>>();
	for (const record of records) {
		const build = `commit ${record.commit}${record.dirty ? ' (dirty)' : ''}, mcp ${record.mcpSha256 ?? '-'}, skill ${record.skillSha256 ?? '-'}, ${record.arm}`;
		const seen = builds.get(build) ?? new Set<string>();
		seen.add(`${record.agent} ${record.cliVersion ?? '?'} ${record.model ?? '?'}`);
		builds.set(build, seen);
	}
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
		...table(benchGroupRecords(measured)),
		'',
		'## Other runs (smoke, dry)',
		'',
		...(other.length === 0 ? ['None.'] : table(benchGroupRecords(other))),
		'',
	].join('\n');
};
