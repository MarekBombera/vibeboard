import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { test } from 'vite-plus/test';

import { patchArtboard } from './artboardEditFs';
import { createArtboard, readArtboard, updateArtboard } from './artboardFs';
import { ConflictError } from './errors';
import { hashHtml } from './hash';
import { FIRST_PAGE_ID, artboardHtmlPathSegments } from './layout';
import { resolveOpenPage } from './openPage';

// Model test of the no-lost-update rule: writers that race on one base (the MCP process and
// the panel both write through the workspace lock) produce exactly one winner, every loser is a
// ConflictError, and disk matches the model after each step.

type Model = { html: string; generation: number; version: number };
type Real = { workspaceRoot: string; htmlPath: string; staleHash: string };

const page = (workspaceRoot: string) => ({ workspaceRoot, pageId: FIRST_PAGE_ID });
const body = (version: number, writer: number): string => `<p>v${version}w${writer}</p>`;

const assertDiskMatches = async (model: Model, real: Real): Promise<void> => {
	assert.equal(await readFile(real.htmlPath, 'utf8'), model.html);
	const read = await readArtboard({ page: page(real.workspaceRoot), artboardId: 'hero' });
	assert.equal(read.generation, model.generation);
	assert.equal(read.hash, hashHtml(model.html));
};

// `writers` concurrent writes, all on the current base; `kinds[i]` picks patch or update.
class RaceCommand implements fc.AsyncCommand<Model, Real> {
	constructor(readonly kinds: boolean[]) {}
	check = (): boolean => true;
	run = async (model: Model, real: Real): Promise<void> => {
		const baseHash = hashHtml(model.html);
		const next = model.version + 1;
		const results = await Promise.allSettled(
			this.kinds.map((isPatch, writer) =>
				isPatch
					? patchArtboard({
							page: page(real.workspaceRoot),
							artboardId: 'hero',
							baseHash,
							edits: [{ find: model.html, replace: body(next, writer) }],
						})
					: updateArtboard({
							page: page(real.workspaceRoot),
							artboardId: 'hero',
							baseHash,
							html: body(next, writer),
						}),
			),
		);
		const winners = results.flatMap((result, writer) =>
			result.status === 'fulfilled' ? [writer] : [],
		);
		assert.equal(winners.length, 1, 'exactly one racing writer wins');
		for (const result of results) {
			if (result.status === 'rejected') {
				assert.ok(result.reason instanceof ConflictError, String(result.reason));
			}
		}
		real.staleHash = baseHash;
		model.html = body(next, winners[0] ?? -1);
		model.generation += 1;
		model.version = next;
		await assertDiskMatches(model, real);
	};
	toString = (): string => `race(${this.kinds.map((isPatch) => (isPatch ? 'p' : 'u')).join('')})`;
}

// A write on a base an earlier race already replaced is a conflict and changes nothing.
class StaleCommand implements fc.AsyncCommand<Model, Real> {
	check = (model: Model): boolean => model.version > 0;
	run = async (model: Model, real: Real): Promise<void> => {
		await assert.rejects(
			patchArtboard({
				page: page(real.workspaceRoot),
				artboardId: 'hero',
				baseHash: real.staleHash,
				edits: [{ find: model.html, replace: '<p>stale</p>' }],
			}),
			ConflictError,
		);
		await assertDiskMatches(model, real);
	};
	toString = (): string => 'stale';
}

test('racing writers on one base: one winner, the rest conflict, disk matches the model', async () => {
	await fc.assert(
		fc.asyncProperty(
			fc.commands(
				[
					fc
						.array(fc.boolean(), { minLength: 2, maxLength: 5 })
						.map((kinds) => new RaceCommand(kinds)),
					fc.constant(new StaleCommand()),
				],
				{ maxCommands: 6 },
			),
			async (commands) => {
				const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-race-'));
				try {
					await resolveOpenPage({ workspaceRoot, createIfFresh: true });
					const html = body(0, 0);
					await createArtboard({
						page: page(workspaceRoot),
						artboardId: 'hero',
						html,
						writeEnsurePanelMarker: false,
					});
					const htmlPath = join(workspaceRoot, ...artboardHtmlPathSegments(FIRST_PAGE_ID, 'hero'));
					const model: Model = { html, generation: 1, version: 0 };
					await fc.asyncModelRun(
						() => ({ model, real: { workspaceRoot, htmlPath, staleHash: '' } }),
						commands,
					);
				} finally {
					await rm(workspaceRoot, { recursive: true, force: true });
				}
			},
		),
		{ numRuns: 25 },
	);
}, 60_000);
