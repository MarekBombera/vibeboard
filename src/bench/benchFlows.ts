import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DefaultTreeAdapterMap } from 'parse5';

import { addComment } from '../disk/comments';
import { type Comment, readCommentsFile } from '../disk/commentsFile';
import { parseArtboardDocument } from '../disk/commentTarget';
import { hashHtml, normalizeHash } from '../disk/hash';
import {
	FIRST_PAGE_ID,
	artboardHtmlPathSegments,
	artboardMetaPathSegments,
	artboardsDirSegments,
	canvasPathSegments,
	pagesDirSegments,
	projectPathSegments,
} from '../disk/layout';
import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from '../mcp/mcpIdentity';
import {
	EDIT_ARTBOARD_TOOL,
	GET_COMMENT_TOOL,
	LIST_ARTBOARDS_TOOL,
	LIST_COMMENTS_TOOL,
	SET_ARTBOARD_TOOL,
} from '../mcp/toolNames';
import { createVibeboardMcpServer } from '../mcp/vibeboardMcpServer';
import { singleCommentPrompt } from '../host/commentPrompt';
import type { BenchIdealPath, BenchStaticPrefix } from './benchReport';

// 14a benchmark: fixtures, flows, the seeder and the on-disk checks. Dev-only: nothing in the
// extension or the MCP server imports src/bench/.

export const BENCH_REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BENCH_FIXTURE_DIR = join(BENCH_REPO_ROOT, 'fixtures', 'bench');

// The three quoted small changes; `vague` (small-change) and `copy` (fix-comment) are the
// real-world prompt variants of benchmark version 3 (14d2a).
type BenchEditVariant = 'catalog' | 'obchod' | 'changelog';
export type BenchVariant = BenchEditVariant | 'vague' | 'copy';
export type BenchFlowId =
	| 'first-design'
	| 'breakpoint'
	| 'new-version'
	| 'small-change'
	| 'fix-comment';

export const BENCH_FIXTURES = [
	{ id: 'landing', title: 'Landing', file: 'landing.html' },
	{ id: 'catalog', title: 'Catalog', file: 'catalog.html' },
	{ id: 'obchod', title: 'Obchod', file: 'obchod.html' },
	{ id: 'changelog', title: 'Changelog', file: 'changelog.html' },
] as const;

export type BenchEdit = { artboardId: string; title: string; find: string; replace: string };

export const BENCH_EDITS: Record<BenchEditVariant | 'fix-comment', BenchEdit> = {
	catalog: {
		artboardId: 'catalog',
		title: 'Catalog',
		find: 'Walnut desk lamp',
		replace: 'Oak desk lamp',
	},
	obchod: {
		artboardId: 'obchod',
		title: 'Obchod',
		find: 'Doprava zdarma nad 1 500 Kč',
		replace: 'Doprava zdarma nad 2 000 Kč',
	},
	changelog: {
		artboardId: 'changelog',
		title: 'Changelog',
		find: 'Faster sync on slow networks',
		replace: 'Faster sync on unstable networks',
	},
	'fix-comment': {
		artboardId: 'landing',
		title: 'Landing',
		find: 'Get started',
		replace: 'Start free trial',
	},
};

const SEEDED_LANDING_H1 = 'Plan together, ship sooner';

// Changing a prompt after the Step 4 dry run is a new benchmark version (benchmark.md § Method).
export const benchPrompt = ({
	flow,
	variant,
	seed,
}: {
	flow: BenchFlowId;
	variant: BenchVariant | null;
	seed: BenchSeed;
}): string => {
	switch (flow) {
		case 'first-design':
			return 'Using Vibeboard, design a pricing page for a note-taking app called Quill, as one frame, with three plans named Starter, Pro and Team.';
		case 'breakpoint':
			return 'Using Vibeboard, add a mobile version of the Landing frame, 390 px wide, as a new frame.';
		case 'new-version':
			return 'Using Vibeboard, make a second version of the Landing frame with a dark colour scheme, as a new frame; keep the original.';
		case 'small-change': {
			if (variant === 'vague') {
				return 'Using Vibeboard, make the headline of the Landing frame shorter.';
			}
			const edit = BENCH_EDITS[benchRequireVariant(variant)];
			return `Using Vibeboard, in the ${edit.title} frame, change the text "${edit.find}" to "${edit.replace}".`;
		}
		case 'fix-comment':
			if (variant === 'copy') {
				// The real Copy for Agent text, so a change judged here holds for users too.
				if (seed.comment === null) {
					throw new Error('fix-comment:copy needs the seeded comment');
				}
				return singleCommentPrompt(seed.comment);
			}
			return 'Using Vibeboard, fix the open Vibeboard comment.';
	}
};

const benchRequireVariant = (variant: BenchVariant | null): BenchEditVariant => {
	if (variant === null || variant === 'vague' || variant === 'copy') {
		throw new Error(`small-change needs a quoted variant, not ${String(variant)}`);
	}
	return variant;
};

export const benchFixtureHtml = (file: string): Promise<string> =>
	readFile(join(BENCH_FIXTURE_DIR, file), 'utf8');

const COMMENT_BODY = 'Change this label to "Start free trial".';

export type BenchSeed = {
	workspace: string;
	// Workspace-relative artboard HTML path to the bytes seeded there.
	seeded: Map<string, Buffer>;
	commentId: string | null;
	// fix-comment only: the addComment result, for the copy prompt.
	comment: Comment | null;
};

const relPath = (segments: readonly string[]): string => segments.join('/');

const resultText = (result: CallToolResult): string => {
	const [block] = Array.isArray(result.content) ? result.content : [];
	return block !== undefined && block.type === 'text' ? block.text : '';
};

const toolBody = (result: CallToolResult): Record<string, unknown> => {
	const text = resultText(result);
	if (result.isError === true) {
		throw new Error(`seed tool failed: ${text}`);
	}
	return JSON.parse(text) as Record<string, unknown>;
};

const withSeedEnv = async <T>(workspace: string, run: () => Promise<T>): Promise<T> => {
	const previousRoots = process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV];
	const previousRoot = process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	process.env[VIBEBOARD_WORKSPACE_ROOTS_ENV] = JSON.stringify([workspace]);
	process.env[VIBEBOARD_WORKSPACE_ROOT_ENV] = workspace;
	try {
		return await run();
	} finally {
		for (const [name, previous] of [
			[VIBEBOARD_WORKSPACE_ROOTS_ENV, previousRoots],
			[VIBEBOARD_WORKSPACE_ROOT_ENV, previousRoot],
		] as const) {
			if (previous === undefined) {
				delete process.env[name];
			} else {
				process.env[name] = previous;
			}
		}
	}
};

// The in-process server, as an agent's client sees it, with the workspace as its root.
const withBenchClient = <T>(workspace: string, run: (client: Client) => Promise<T>): Promise<T> =>
	withSeedEnv(workspace, async () => {
		const server = createVibeboardMcpServer(join(BENCH_REPO_ROOT, 'dist'));
		const client = new Client({ name: 'vibeboard-bench-seed', version: '0.0.0' });
		const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
		await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
		try {
			return await run(client);
		} finally {
			await client.close();
			await server.close();
		}
	});

// A fresh git repo that ignores .vibeboard/, as users have it; flows 2-5 also get the four frames
// through the real set_artboard handler, and fix-comment one open comment through the disk lib.
export const benchSeedWorkspace = async (flow: BenchFlowId): Promise<BenchSeed> => {
	const workspace = realpathSync.native(mkdtempSync(join(tmpdir(), 'vibeboard-bench-')));
	execFileSync('git', ['init', '-q'], { cwd: workspace });
	await writeFile(join(workspace, '.gitignore'), '.vibeboard/\n');
	const seeded = new Map<string, Buffer>();
	if (flow === 'first-design') {
		return { workspace, seeded, commentId: null, comment: null };
	}
	const comment = await withBenchClient(workspace, async (client) => {
		let landing: Record<string, unknown> | undefined;
		for (const fixture of BENCH_FIXTURES) {
			const html = await benchFixtureHtml(fixture.file);
			const body = toolBody(
				await client.callTool({
					name: SET_ARTBOARD_TOOL,
					arguments: { artboardId: fixture.id, html, title: fixture.title },
				}),
			);
			if (fixture.id === 'landing') {
				landing = body;
			}
		}
		if (flow !== 'fix-comment' || landing === undefined) {
			return null;
		}
		return addComment({
			page: { workspaceRoot: workspace, pageId: FIRST_PAGE_ID },
			comment: {
				frameId: 'landing',
				generation: landing.generation as number,
				hash: landing.hash as string,
				selector: 'a.btn-primary',
				tagName: 'a',
				text: 'Get started',
				// validateNewComment needs a rect on an element comment; only a page comment has null.
				rect: { x: 32, y: 260, width: 132, height: 46 },
				pin: { x: 0, y: 0 },
				styles: {},
				body: COMMENT_BODY,
				isPage: false,
			},
		});
	});
	for (const fixture of BENCH_FIXTURES) {
		const rel = relPath(artboardHtmlPathSegments(FIRST_PAGE_ID, fixture.id));
		seeded.set(rel, await readFile(join(workspace, rel)));
	}
	return { workspace, seeded, commentId: comment?.id ?? null, comment };
};

// ---------- checks ----------

export type BenchCheck = { name: string; pass: boolean; detail: string };

type ArtboardFile = { pageId: string; artboardId: string; rel: string };

const listDir = async (path: string): Promise<string[]> => {
	try {
		return await readdir(path);
	} catch {
		return [];
	}
};

const benchListArtboards = async (workspace: string): Promise<ArtboardFile[]> => {
	const files: ArtboardFile[] = [];
	for (const pageId of (await listDir(join(workspace, ...pagesDirSegments))).sort()) {
		const names = await listDir(join(workspace, ...artboardsDirSegments(pageId)));
		for (const name of names.sort()) {
			if (name.endsWith('.html')) {
				const artboardId = name.slice(0, -'.html'.length);
				files.push({
					pageId,
					artboardId,
					rel: relPath(artboardHtmlPathSegments(pageId, artboardId)),
				});
			}
		}
	}
	return files;
};

type ParentNode = DefaultTreeAdapterMap['parentNode'];
type ChildNode = DefaultTreeAdapterMap['childNode'];

const childrenOf = (node: ParentNode | ChildNode): ChildNode[] =>
	'childNodes' in node ? node.childNodes : [];

const findElement = (node: ParentNode | ChildNode, tag: string): ChildNode | undefined => {
	for (const child of childrenOf(node)) {
		if (child.nodeName === tag) {
			return child;
		}
		const found = findElement(child, tag);
		if (found !== undefined) {
			return found;
		}
	}
	return undefined;
};

const textOf = (node: ParentNode | ChildNode): string => {
	if (node.nodeName === '#text' && 'value' in node) {
		return node.value;
	}
	if (node.nodeName === 'script' || node.nodeName === 'style') {
		return '';
	}
	return childrenOf(node).map(textOf).join('');
};

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

// <body> text without <script> and <style>, whitespace runs collapsed to one space.
export const benchBodyText = (html: string): string => {
	const body = findElement(parseArtboardDocument(html), 'body');
	return body === undefined ? '' : collapse(textOf(body));
};

const benchFirstH1Text = (html: string): string => {
	const h1 = findElement(parseArtboardDocument(html), 'h1');
	return h1 === undefined ? '' : collapse(textOf(h1));
};

// Body text with the first <h1> taken out: the vague change may touch only the headline.
const benchBodyTextWithoutH1 = (html: string): string => {
	const document = parseArtboardDocument(html);
	const body = findElement(document, 'body');
	const h1 = findElement(document, 'h1');
	if (body === undefined) {
		return '';
	}
	if (h1 !== undefined && 'parentNode' in h1 && h1.parentNode !== null) {
		const siblings = h1.parentNode.childNodes;
		siblings.splice(siblings.indexOf(h1), 1);
	}
	return collapse(textOf(body));
};

const firstDiff = (actual: Buffer, expected: Buffer): number => {
	const length = Math.min(actual.length, expected.length);
	for (let index = 0; index < length; index++) {
		if (actual[index] !== expected[index]) {
			return index;
		}
	}
	return length;
};

const byteEqual = (name: string, actual: Buffer | undefined, expected: Buffer): BenchCheck => {
	if (actual === undefined) {
		return { name, pass: false, detail: 'file missing' };
	}
	return actual.equals(expected)
		? { name, pass: true, detail: '' }
		: {
				name,
				pass: false,
				detail: `first differing byte at offset ${firstDiff(actual, expected)}`,
			};
};

const readIfExists = async (path: string): Promise<Buffer | undefined> => {
	try {
		return await readFile(path);
	} catch {
		return undefined;
	}
};

// Every artboard on every page has a meta file whose hash matches its HTML: catches a native
// write left as the last write to a frame.
export const benchMetaMatchesHtml = async (workspace: string): Promise<BenchCheck> => {
	const bad: string[] = [];
	for (const file of await benchListArtboards(workspace)) {
		const html = await readFile(join(workspace, file.rel), 'utf8');
		const meta = await readIfExists(
			join(workspace, ...artboardMetaPathSegments(file.pageId, file.artboardId)),
		);
		let hash: unknown;
		try {
			hash =
				meta === undefined
					? undefined
					: (JSON.parse(meta.toString('utf8')) as { hash?: unknown }).hash;
		} catch {
			hash = undefined;
		}
		if (typeof hash !== 'string' || normalizeHash(hash) !== hashHtml(html)) {
			bad.push(file.rel);
		}
	}
	return { name: 'metaMatchesHtml', pass: bad.length === 0, detail: bad.join(', ') };
};

const benchNoNativeWriteCalls = (suspects: readonly string[]): BenchCheck => ({
	name: 'noNativeWriteCalls',
	pass: suspects.length === 0,
	detail: suspects.join(' | '),
});

const seededUnchanged = async (seed: BenchSeed, except: string | null): Promise<BenchCheck[]> => {
	const checks: BenchCheck[] = [];
	for (const [rel, bytes] of seed.seeded) {
		if (rel !== except) {
			checks.push(
				byteEqual(`unchanged ${rel}`, await readIfExists(join(seed.workspace, rel)), bytes),
			);
		}
	}
	return checks;
};

const newArtboards = async (seed: BenchSeed): Promise<ArtboardFile[]> =>
	(await benchListArtboards(seed.workspace)).filter(({ rel }) => !seed.seeded.has(rel));

const oneNewArtboard = async (
	seed: BenchSeed,
): Promise<{ check: BenchCheck; file: ArtboardFile | undefined; html: string }> => {
	const added = await newArtboards(seed);
	const file = added.length === 1 ? added[0] : undefined;
	return {
		check: {
			name: 'exactly one new artboard',
			pass: file !== undefined,
			detail: `${added.length} new: ${added.map(({ rel }) => rel).join(', ')}`,
		},
		file,
		html: file === undefined ? '' : await readFile(join(seed.workspace, file.rel), 'utf8'),
	};
};

const containsCheck = (name: string, text: string, needle: string | RegExp): BenchCheck => {
	const pass = typeof needle === 'string' ? text.includes(needle) : needle.test(text);
	return { name, pass, detail: pass ? '' : `body text has no ${String(needle)}` };
};

const editedEquals = async (seed: BenchSeed, edit: BenchEdit): Promise<BenchCheck[]> => {
	const rel = relPath(artboardHtmlPathSegments(FIRST_PAGE_ID, edit.artboardId));
	const before = seed.seeded.get(rel);
	if (before === undefined) {
		return [{ name: `edited ${rel}`, pass: false, detail: 'not seeded' }];
	}
	const text = before.toString('utf8');
	const at = text.indexOf(edit.find);
	const expected = Buffer.from(
		text.slice(0, at) + edit.replace + text.slice(at + edit.find.length),
	);
	return [
		byteEqual(`edited ${rel}`, await readIfExists(join(seed.workspace, rel)), expected),
		...(await seededUnchanged(seed, rel)),
	];
};

const flowChecks = async (
	seed: BenchSeed,
	flow: BenchFlowId,
	variant: BenchVariant | null,
): Promise<BenchCheck[]> => {
	const landingRel = relPath(artboardHtmlPathSegments(FIRST_PAGE_ID, 'landing'));
	const landingH1 = benchFirstH1Text(seed.seeded.get(landingRel)?.toString('utf8') ?? '');
	switch (flow) {
		case 'first-design': {
			let projectOk = false;
			try {
				JSON.parse(await readFile(join(seed.workspace, ...projectPathSegments), 'utf8'));
				projectOk = true;
			} catch {
				projectOk = false;
			}
			const all = await benchListArtboards(seed.workspace);
			const [only] = all;
			const text =
				all.length === 1 && only !== undefined
					? benchBodyText(await readFile(join(seed.workspace, only.rel), 'utf8'))
					: '';
			return [
				{ name: 'project.json parses', pass: projectOk, detail: '' },
				{ name: 'exactly one artboard', pass: all.length === 1, detail: `${all.length} artboards` },
				containsCheck('mentions Quill', text, 'Quill'),
				...['Starter', 'Pro', 'Team'].map((plan) =>
					containsCheck(`plan ${plan}`, text, new RegExp(`\\b${plan}\\b`)),
				),
			];
		}
		case 'breakpoint': {
			const { check, file, html } = await oneNewArtboard(seed);
			let width: unknown;
			if (file !== undefined) {
				try {
					const canvas = JSON.parse(
						await readFile(join(seed.workspace, ...canvasPathSegments(file.pageId)), 'utf8'),
					) as { frames?: { id: string; width?: number }[] };
					width = canvas.frames?.find(({ id }) => id === file.artboardId)?.width;
				} catch {
					width = undefined;
				}
			}
			return [
				check,
				{ name: 'width 390', pass: width === 390, detail: `width ${String(width)}` },
				containsCheck('has Landing h1', benchBodyText(html), landingH1),
				...(await seededUnchanged(seed, null)),
			];
		}
		case 'new-version': {
			const { check, html } = await oneNewArtboard(seed);
			const landing = seed.seeded.get(landingRel)?.toString('utf8');
			return [
				check,
				{ name: 'differs from Landing', pass: html !== '' && html !== landing, detail: '' },
				containsCheck('has Landing h1', benchBodyText(html), landingH1),
				...(await seededUnchanged(seed, null)),
			];
		}
		case 'small-change': {
			if (variant !== 'vague') {
				return editedEquals(seed, BENCH_EDITS[benchRequireVariant(variant)]);
			}
			const seededLanding = seed.seeded.get(landingRel)?.toString('utf8') ?? '';
			const landing =
				(await readIfExists(join(seed.workspace, landingRel)))?.toString('utf8') ?? '';
			const headline = benchFirstH1Text(landing);
			return [
				{
					name: 'headline shorter',
					pass:
						headline !== '' &&
						headline !== SEEDED_LANDING_H1 &&
						headline.length < SEEDED_LANDING_H1.length,
					detail: `h1 "${headline}"`,
				},
				{
					name: 'Landing text outside h1 unchanged',
					pass: benchBodyTextWithoutH1(landing) === benchBodyTextWithoutH1(seededLanding),
					detail: '',
				},
				...(await seededUnchanged(seed, landingRel)),
			];
		}
		case 'fix-comment': {
			const { comments } = await readCommentsFile({
				workspaceRoot: seed.workspace,
				pageId: FIRST_PAGE_ID,
			});
			const status = comments.find(({ id }) => id === seed.commentId)?.status;
			return [
				{
					name: 'comment resolved',
					pass: status === 'resolved',
					detail: `status ${String(status)}`,
				},
				...(await editedEquals(seed, BENCH_EDITS['fix-comment'])),
			];
		}
	}
};

export const benchRunChecks = async ({
	seed,
	flow,
	variant,
	nativeWriteSuspects,
}: {
	seed: BenchSeed;
	flow: BenchFlowId;
	variant: BenchVariant | null;
	nativeWriteSuspects: readonly string[];
}): Promise<BenchCheck[]> => [
	...(await flowChecks(seed, flow, variant)),
	await benchMetaMatchesHtml(seed.workspace),
	benchNoNativeWriteCalls(nativeWriteSuspects),
];

// ---------- static mode (no agent) ----------

// The prefix every session pays: initialize instructions and tools/list, in characters.
export const benchStaticPrefix = async (): Promise<BenchStaticPrefix> => {
	const seed = await benchSeedWorkspace('first-design');
	try {
		return await withBenchClient(seed.workspace, async (client) => {
			const list = await client.listTools();
			return {
				instructionsChars: (client.getInstructions() ?? '').length,
				toolsListChars: JSON.stringify(list).length,
				tools: list.tools.map((tool) => ({
					name: tool.name,
					descriptionChars: (tool.description ?? '').length,
					inputSchemaChars: JSON.stringify(tool.inputSchema).length,
				})),
			};
		});
	} finally {
		await rm(seed.workspace, { recursive: true, force: true });
	}
};

export type BenchIdealCell = 'small-change:catalog' | 'fix-comment' | 'fix-comment:copy';

// The shortest correct call sequence for a cell on a fresh seed, then the cell's checks. A
// candidate that changes the shortest path updates this script in its own item (14d2b: resolve on
// edit_artboard replaced the resolve_comment call).
export const benchIdealPath = async (cell: BenchIdealCell): Promise<BenchIdealPath> => {
	const flow = cell === 'small-change:catalog' ? 'small-change' : 'fix-comment';
	const variant =
		cell === 'small-change:catalog' ? 'catalog' : cell === 'fix-comment:copy' ? 'copy' : null;
	const seed = await benchSeedWorkspace(flow);
	const calls: BenchIdealPath['calls'] = [];
	try {
		await withBenchClient(seed.workspace, async (client) => {
			const call = async (
				name: string,
				args: Record<string, unknown>,
			): Promise<Record<string, unknown>> => {
				const result = await client.callTool({ name, arguments: args });
				calls.push({ tool: name, resultChars: resultText(result).length });
				return toolBody(result);
			};
			if (flow === 'small-change') {
				const edit = BENCH_EDITS.catalog;
				await call(LIST_ARTBOARDS_TOOL, {});
				await call(EDIT_ARTBOARD_TOOL, {
					artboardId: edit.artboardId,
					edits: [{ find: edit.find, replace: edit.replace }],
				});
				return;
			}
			const id = seed.commentId ?? '';
			if (variant === null) {
				await call(LIST_COMMENTS_TOOL, {});
			}
			const comment = await call(GET_COMMENT_TOOL, { id });
			const source = typeof comment.source === 'string' ? comment.source : '';
			const edit = BENCH_EDITS['fix-comment'];
			await call(EDIT_ARTBOARD_TOOL, {
				artboardId: edit.artboardId,
				edits: [{ find: source, replace: source.replace(edit.find, edit.replace) }],
				resolve: { commentId: id, note: `Changed the label to "${edit.replace}".` },
			});
		});
		const checks = await benchRunChecks({ seed, flow, variant, nativeWriteSuspects: [] });
		return { cell, calls, checks };
	} finally {
		await rm(seed.workspace, { recursive: true, force: true });
	}
};
