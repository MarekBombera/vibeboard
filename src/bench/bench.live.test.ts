import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vite-plus/test';

import {
	BENCH_AGENTS,
	BENCH_ARMS,
	type BenchAgent,
	type BenchArm,
	type BenchArmSetup,
	type Cell,
	type PlannedRun,
	benchAgentLaunch,
	benchArmSetup,
	benchModelFor,
	benchParseEvents,
	benchWithWarmups,
} from './benchAgents';
import {
	BENCH_REPO_ROOT,
	type BenchFlowId,
	type BenchSeed,
	type BenchVariant,
	benchIdealPath,
	benchPrompt,
	benchRunChecks,
	benchSeedWorkspace,
	benchStaticPrefix,
} from './benchFlows';
import {
	type BenchRecord,
	benchReadRecords,
	benchReportMarkdown,
	benchStaticMarkdown,
} from './benchReport';

// 14a benchmark. Skipped unless VIBEBOARD_BENCH=1, so Verify and CI never run it (commands:
// AGENTS.md § Commands). Tests are declared per run, so the env is parsed at collection, only
// when enabled; dist, git and CLI checks run in beforeAll (Verify runs vp test before vp pack).

const ENABLED = process.env.VIBEBOARD_BENCH === '1';
const BENCH_RUN_TIMEOUT_MS = 20 * 60_000;
const BENCH_TEST_TIMEOUT_MS = BENCH_RUN_TIMEOUT_MS + 5 * 60_000;
const KILL_GRACE_MS = 5_000;
const BENCH_DIR = join(BENCH_REPO_ROOT, '.bench');
const RESULTS_DIR = join(BENCH_DIR, 'results');
const MANUAL_FILE = join(BENCH_DIR, 'manual.json');

type Mode = 'run' | 'seed' | 'check' | 'report' | 'static';
type Label = BenchRecord['label'];

const SMALL_CHANGES: Cell[] = [
	{ flow: 'small-change', variant: 'catalog' },
	{ flow: 'small-change', variant: 'obchod' },
	{ flow: 'small-change', variant: 'changelog' },
];
const EDIT_CELLS: Cell[] = [...SMALL_CHANGES, { flow: 'fix-comment', variant: null }];
const ALL_CELLS: Cell[] = [
	{ flow: 'first-design', variant: null },
	{ flow: 'breakpoint', variant: null },
	{ flow: 'new-version', variant: null },
	...EDIT_CELLS,
	// Real-world prompts, benchmark version 3 (14d2a).
	{ flow: 'small-change', variant: 'vague' },
	{ flow: 'fix-comment', variant: 'copy' },
];
const CODEX_CELLS = SMALL_CHANGES.slice(0, 2);

// The approved matrix (14a spec § Approved matrix, Bombic 2026-12-09), baseline arm only since 14b.
const MATRIX: Record<BenchAgent, { cells: Record<BenchArm, Cell[]>; runs: number }> = {
	claude: { cells: { baseline: ALL_CELLS }, runs: 3 },
	grok: { cells: { baseline: ALL_CELLS }, runs: 3 },
	codex: { cells: { baseline: CODEX_CELLS }, runs: 2 },
};

const FLOW_IDS: readonly BenchFlowId[] = [
	'first-design',
	'breakpoint',
	'new-version',
	'small-change',
	'fix-comment',
];

const fail = (name: string, value: string): never => {
	throw new Error(`${name}=${JSON.stringify(value)} is not valid (see AGENTS.md § Commands)`);
};

const oneOf = <T extends string>(name: string, allowed: readonly T[], fallback: T): T => {
	const value = process.env[name];
	if (value === undefined || value === '') {
		return fallback;
	}
	return allowed.includes(value as T) ? (value as T) : fail(name, value);
};

const listOf = <T extends string>(name: string, allowed: readonly T[]): T[] | null => {
	const value = process.env[name];
	if (value === undefined || value === '') {
		return null;
	}
	const items = value.split(',').map((item) => item.trim());
	return items.every((item) => allowed.includes(item as T)) ? (items as T[]) : fail(name, value);
};

const parseFlows = (): Cell[] | null => {
	const value = process.env.VIBEBOARD_BENCH_FLOWS;
	if (value === undefined || value === '') {
		return null;
	}
	return value.split(',').flatMap((item) => {
		const [flow, variant] = item.trim().split(':');
		if (!FLOW_IDS.includes(flow as BenchFlowId)) {
			return fail('VIBEBOARD_BENCH_FLOWS', value);
		}
		if (flow === 'small-change' && variant === undefined) {
			return SMALL_CHANGES;
		}
		const match = ALL_CELLS.find(
			(cell) => cell.flow === flow && cell.variant === (variant ?? null),
		);
		return match === undefined ? fail('VIBEBOARD_BENCH_FLOWS', value) : [match];
	});
};

const sessionList = (name: string): string[] =>
	(process.env[name] ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item !== '');

const parseRuns = (): number | null => {
	const value = process.env.VIBEBOARD_BENCH_RUNS;
	if (value === undefined || value === '') {
		return null;
	}
	const runs = Number(value);
	return Number.isInteger(runs) && runs >= 1 && runs <= 5
		? runs
		: fail('VIBEBOARD_BENCH_RUNS', value);
};

const plan = (): {
	mode: Mode;
	label: Label;
	runs: PlannedRun[];
	flows: Cell[] | null;
	sessions: string[];
	baseline: string[];
	previous: string[];
} => {
	const mode = oneOf<Mode>(
		'VIBEBOARD_BENCH_MODE',
		['run', 'seed', 'check', 'report', 'static'],
		'run',
	);
	const label = oneOf<Label>('VIBEBOARD_BENCH_LABEL', ['smoke', 'dry', 'run'], 'run');
	const arms = [oneOf<BenchArm>('VIBEBOARD_BENCH_ARM', BENCH_ARMS, 'baseline')];
	const agents = listOf<BenchAgent>('VIBEBOARD_BENCH_AGENTS', BENCH_AGENTS) ?? BENCH_AGENTS;
	const flows = parseFlows();
	const runsOverride = parseRuns();
	const keep = process.env.VIBEBOARD_BENCH_KEEP;
	if (keep !== undefined && keep !== '' && keep !== '1') {
		fail('VIBEBOARD_BENCH_KEEP', keep);
	}
	const sessions = sessionList('VIBEBOARD_BENCH_REPORT_SESSIONS');
	if (mode === 'report' && sessions.length === 0) {
		fail('VIBEBOARD_BENCH_REPORT_SESSIONS', '');
	}
	const baseline = sessionList('VIBEBOARD_BENCH_BASELINE_SESSIONS');
	const previous = sessionList('VIBEBOARD_BENCH_PREVIOUS_SESSIONS');
	for (const [name, ids] of [
		['VIBEBOARD_BENCH_BASELINE_SESSIONS', baseline],
		['VIBEBOARD_BENCH_PREVIOUS_SESSIONS', previous],
	] as const) {
		if (ids.some((id) => sessions.includes(id))) {
			fail(name, ids.join(','));
		}
	}
	if (mode === 'seed' && flows?.length !== 1) {
		fail('VIBEBOARD_BENCH_FLOWS', process.env.VIBEBOARD_BENCH_FLOWS ?? '');
	}
	const runs: PlannedRun[] = [];
	for (const arm of arms) {
		for (const agent of agents) {
			for (const cell of flows ?? MATRIX[agent].cells[arm]) {
				const count = runsOverride ?? MATRIX[agent].runs;
				for (let run = 1; run <= count; run++) {
					runs.push({ arm, agent, cell, run });
				}
			}
		}
	}
	return {
		mode,
		label,
		runs: mode === 'run' && label === 'run' ? benchWithWarmups(runs) : runs,
		flows,
		sessions,
		baseline,
		previous,
	};
};

const cellName = (cell: Cell): string =>
	cell.variant === null ? cell.flow : `${cell.flow}:${cell.variant}`;

const newestSourceMtime = (dir: string): number =>
	readdirSync(dir, { withFileTypes: true }).reduce((newest, entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return relative(BENCH_REPO_ROOT, path) === join('src', 'bench')
				? newest
				: Math.max(newest, newestSourceMtime(path));
		}
		return Math.max(newest, statSync(path).mtimeMs);
	}, 0);

const git = (args: string[]): string =>
	execFileSync('git', args, { cwd: BENCH_REPO_ROOT, encoding: 'utf8' }).trim();

const cliVersion = (agent: BenchAgent): string => {
	try {
		return (
			execFileSync(agent, ['--version'], { encoding: 'utf8', timeout: 30_000 })
				.split('\n')[0]
				?.trim() ?? ''
		);
	} catch (error: unknown) {
		throw new Error(`${agent} CLI is missing or broken: a missing cell would bias the baseline`, {
			cause: error,
		});
	}
};

// Codex names its model only in the session file (§ CLI facts).
const codexModel = (runDir: string): string | null => {
	const sessions = join(runDir, 'codex-home', 'sessions');
	if (!existsSync(sessions)) {
		return null;
	}
	const files = readdirSync(sessions, { recursive: true, encoding: 'utf8' }).filter((name) =>
		name.endsWith('.jsonl'),
	);
	for (const file of files) {
		for (const line of readFileSync(join(sessions, file), 'utf8').split('\n')) {
			const match = /"model":"([^"]+)"/.exec(line);
			if (match?.[1] !== undefined) {
				return match[1];
			}
		}
	}
	return null;
};

type SpawnResult = {
	stdout: string;
	stderr: string;
	timedOut: boolean;
	wallMs: number;
	exitCode: number | null;
};

const runAgent = ({
	command,
	args,
	env,
	cwd,
}: {
	command: string;
	args: string[];
	env: NodeJS.ProcessEnv;
	cwd: string;
}): Promise<SpawnResult> =>
	new Promise((resolve) => {
		const started = Date.now();
		const child = spawn(command, args, {
			cwd,
			env,
			detached: true,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		let stdout = '';
		let stderr = '';
		let timedOut = false;
		const killGroup = (signal: NodeJS.Signals): void => {
			try {
				if (child.pid !== undefined) {
					process.kill(-child.pid, signal);
				}
			} catch {
				// ponytail: the group already exited between the timer and the kill; nothing to stop.
			}
		};
		let killTimer: NodeJS.Timeout | undefined;
		const timer = setTimeout(() => {
			timedOut = true;
			killGroup('SIGTERM');
			killTimer = setTimeout(() => killGroup('SIGKILL'), KILL_GRACE_MS);
		}, BENCH_RUN_TIMEOUT_MS);
		// Decode as UTF-8 streams: a Czech character split across two chunks stays one character.
		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk: string) => {
			stderr += chunk;
		});
		child.on('error', (error) => {
			stderr += `\nspawn error: ${error.message}`;
		});
		child.on('close', (exitCode) => {
			clearTimeout(timer);
			clearTimeout(killTimer);
			resolve({ stdout, stderr, timedOut, wallMs: Date.now() - started, exitCode });
		});
	});

const appendRecord = async (record: BenchRecord): Promise<void> => {
	await mkdir(RESULTS_DIR, { recursive: true });
	await appendFile(join(RESULTS_DIR, `${record.sessionId}.jsonl`), `${JSON.stringify(record)}\n`);
};

const writeReport = async (
	sessionIds: readonly string[],
	references: { baseline: readonly string[]; previous: readonly string[] },
): Promise<void> => {
	const records = await benchReadRecords(RESULTS_DIR, sessionIds);
	const read = async (ids: readonly string[]): Promise<BenchRecord[] | undefined> =>
		ids.length === 0 ? undefined : benchReadRecords(RESULTS_DIR, ids);
	await writeFile(
		join(BENCH_DIR, 'report.md'),
		benchReportMarkdown(records, sessionIds, {
			baseline: await read(references.baseline),
			previous: await read(references.previous),
		}),
	);
};

describe.skipIf(!ENABLED)('benchmark (VIBEBOARD_BENCH=1)', () => {
	if (!ENABLED) {
		test('skipped', () => {});
		return;
	}
	const { mode, label, runs, flows, sessions, baseline, previous } = plan();
	const sessionId = new Date().toISOString().replace(/:/g, '-');
	const context = {
		commit: '',
		dirty: false,
		arms: new Map<BenchArm, BenchArmSetup>(),
		versions: new Map<BenchAgent, string>(),
		wroteRecord: false,
	};

	beforeAll(() => {
		context.commit = git(['rev-parse', '--short', 'HEAD']);
		context.dirty =
			git([
				'status',
				'--porcelain',
				'--',
				'src',
				'skills',
				'package.json',
				'pnpm-lock.yaml',
				':!src/bench',
			]) !== '';
		if (mode === 'report' || mode === 'static') {
			return;
		}
		const mcp = join(BENCH_REPO_ROOT, 'dist', 'mcp.js');
		assert.ok(existsSync(mcp), 'dist/mcp.js is missing: run pnpm compile');
		assert.ok(
			statSync(mcp).mtimeMs >= newestSourceMtime(join(BENCH_REPO_ROOT, 'src')),
			'dist/mcp.js is older than src/: run pnpm compile',
		);
		for (const arm of new Set(runs.map((planned) => planned.arm))) {
			context.arms.set(arm, benchArmSetup({ repoRoot: BENCH_REPO_ROOT }));
		}
		if (mode === 'run') {
			for (const agent of new Set(runs.map((planned) => planned.agent))) {
				context.versions.set(agent, cliVersion(agent));
			}
		}
	});

	afterAll(async () => {
		if (mode === 'run' && context.wroteRecord) {
			await writeReport([sessionId], { baseline, previous });
		}
	});

	if (mode === 'report') {
		test('report', async () => {
			await writeReport(sessions, { baseline, previous });
		});
		return;
	}

	if (mode === 'static') {
		test('static', async () => {
			const paths = [];
			for (const cell of ['small-change:catalog', 'fix-comment', 'fix-comment:copy'] as const) {
				paths.push(await benchIdealPath(cell));
			}
			await mkdir(BENCH_DIR, { recursive: true });
			await writeFile(
				join(BENCH_DIR, 'static.md'),
				benchStaticMarkdown({
					commit: `${context.commit}${context.dirty ? ' (dirty)' : ''}`,
					prefix: await benchStaticPrefix(),
					paths,
				}),
			);
			for (const path of paths) {
				assert.ok(
					path.checks.every(({ pass }) => pass),
					`${path.cell}: ${JSON.stringify(path.checks.filter(({ pass }) => !pass))}`,
				);
			}
		});
		return;
	}

	if (mode === 'seed') {
		const [cell] = flows ?? [];
		test(`seed ${cell === undefined ? '' : cellName(cell)}`, async () => {
			assert.ok(cell !== undefined);
			const seed = await benchSeedWorkspace(cell.flow);
			await mkdir(BENCH_DIR, { recursive: true });
			await writeFile(
				MANUAL_FILE,
				JSON.stringify(
					{
						sessionId,
						flow: cell.flow,
						variant: cell.variant,
						workspace: seed.workspace,
						seededAt: new Date().toISOString(),
						commentId: seed.commentId,
						// The prompt to paste in the IDE: fix-comment:copy embeds the seeded comment id.
						prompt: benchPrompt({ flow: cell.flow, variant: cell.variant, seed }),
						seeded: Object.fromEntries(
							[...seed.seeded].map(([rel, bytes]) => [rel, bytes.toString('base64')]),
						),
					},
					null,
					2,
				),
			);
		});
		return;
	}

	if (mode === 'check') {
		test('check the manual workspace', async () => {
			const manual = JSON.parse(await readFile(MANUAL_FILE, 'utf8')) as {
				sessionId: string;
				flow: BenchFlowId;
				variant: BenchVariant | null;
				workspace: string;
				commentId: string | null;
				seeded: Record<string, string>;
			};
			const seed: BenchSeed = {
				workspace: manual.workspace,
				commentId: manual.commentId,
				comment: null,
				seeded: new Map(
					Object.entries(manual.seeded).map(([rel, base64]) => [
						rel,
						Buffer.from(base64, 'base64'),
					]),
				),
			};
			const checks = await benchRunChecks({
				seed,
				flow: manual.flow,
				variant: manual.variant,
				nativeWriteSuspects: [],
			});
			await appendRecord({
				schema: 1,
				sessionId: manual.sessionId,
				label,
				startedAt: new Date().toISOString(),
				commit: context.commit,
				dirty: context.dirty,
				mcpSha256: null,
				skillSha256: null,
				arm: 'baseline',
				agent: 'cursor-ide',
				cliVersion: null,
				model: null,
				effort: null,
				flow: manual.flow,
				variant: manual.variant,
				run: 1,
				success: checks.every(({ pass }) => pass),
				checks,
				timedOut: false,
				wallMs: 0,
				turns: null,
				tokens: { inputUncached: null, cacheRead: null, cacheWrite: null, output: null },
				toolCalls: {},
				toolErrors: [],
				htmlCharsPosted: null,
				toolResultChars: null,
				nativeResultChars: null,
				otherResultChars: null,
				nativeWriteSuspects: [],
				contamination: [],
			});
		});
		return;
	}

	for (const planned of runs) {
		const name = `${planned.arm} ${planned.agent} ${cellName(planned.cell)} #${planned.run}`;
		test(
			name,
			async () => {
				const setup = context.arms.get(planned.arm);
				assert.ok(setup !== undefined);
				const { cell, agent } = planned;
				const startedAt = new Date().toISOString();
				const seed = await benchSeedWorkspace(cell.flow);
				const runDir = mkdtempSync(join(tmpdir(), 'vibeboard-bench-run-'));
				try {
					const launch = benchAgentLaunch({
						agent,
						flow: cell.flow,
						prompt: benchPrompt({ flow: cell.flow, variant: cell.variant, seed }),
						workspace: seed.workspace,
						mcpPath: setup.mcpPath,
						runDir,
					});
					const result = await runAgent({ ...launch, cwd: seed.workspace });
					const transcriptDir = join(BENCH_DIR, 'transcripts', sessionId);
					const stem = `${planned.arm}-${agent}-${cellName(cell).replace(':', '-')}-${planned.run}`;
					await mkdir(transcriptDir, { recursive: true });
					await writeFile(join(transcriptDir, `${stem}.stdout.jsonl`), result.stdout);
					await writeFile(join(transcriptDir, `${stem}.stderr.txt`), result.stderr);
					const parsed = benchParseEvents(agent, result.stdout.split('\n'));
					const checks = await benchRunChecks({
						seed,
						flow: cell.flow,
						variant: cell.variant,
						nativeWriteSuspects: parsed.nativeWriteSuspects,
					});
					if (!parsed.finished) {
						checks.push({ name: 'agent finished', pass: false, detail: 'no final usage event' });
					}
					if (result.exitCode !== 0) {
						checks.push({
							name: 'agent exit',
							pass: false,
							detail: `exit ${String(result.exitCode)}`,
						});
					}
					const success = !result.timedOut && checks.every(({ pass }) => pass);
					await appendRecord({
						schema: 1,
						sessionId,
						label,
						startedAt,
						commit: context.commit,
						dirty: context.dirty,
						mcpSha256: setup.mcpSha256,
						skillSha256: setup.skillSha256,
						arm: planned.arm,
						agent,
						cliVersion: context.versions.get(agent) ?? null,
						model: agent === 'codex' ? codexModel(runDir) : parsed.model,
						effort: benchModelFor(agent, cell.flow).effort,
						flow: cell.flow,
						variant: cell.variant,
						run: planned.run,
						success,
						checks,
						timedOut: result.timedOut,
						wallMs: result.wallMs,
						turns: parsed.turns,
						tokens: parsed.tokens,
						toolCalls: parsed.toolCalls,
						toolErrors: parsed.toolErrors,
						htmlCharsPosted: parsed.htmlCharsPosted,
						toolResultChars: parsed.toolResultChars,
						nativeResultChars: parsed.nativeResultChars,
						otherResultChars: parsed.otherResultChars,
						copyCalls: parsed.copyCalls,
						nativeWriteSuspects: parsed.nativeWriteSuspects,
						contamination: parsed.contamination,
					});
					context.wroteRecord = true;
					if (success && process.env.VIBEBOARD_BENCH_KEEP !== '1') {
						await rm(seed.workspace, { recursive: true, force: true });
					}
				} finally {
					await rm(runDir, { recursive: true, force: true });
				}
			},
			BENCH_TEST_TIMEOUT_MS,
		);
	}
});
