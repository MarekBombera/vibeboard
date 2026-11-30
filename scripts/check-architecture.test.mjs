import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vite-plus/test';
import {
	REPO_ROOT,
	citedPathProblem,
	citedPathsIn,
	collectArchitectureHits,
	coverageGaps,
	entryText,
	flowchartsIn,
	parseDiagram,
	parseDocMap,
	parseStamp,
	reviewHash,
	sectionText,
	sourceSha256,
} from './check-architecture.mjs';

const FENCE = '```';
const mermaid = (/** @type {string[]} */ ...lines) =>
	[`${FENCE}mermaid`, ...lines, FENCE].join('\n');

/** @type {(parts: { docIds: Record<string, string[]>, notDrawn?: { edge: string, reason: string }[] }) => import('./check-architecture.mjs').DocMap} */
const docMapOf = ({ docIds, notDrawn = [] }) => ({
	watched: ['x.md'],
	flowchartSource: 'x.md',
	docIds,
	notDrawn,
});

describe('sectionText', () => {
	const source = [
		'# Title',
		'## First part',
		'one',
		`${FENCE}md`,
		'## Not a heading',
		FENCE,
		'### Child',
		'two',
		'## Second: part_2 (x)',
		'three',
		'## First part',
		'four',
	].join('\n');

	it('returns a section with its children, up to the next same-level heading', () => {
		expect(sectionText({ source, anchor: 'first-part' })).toBe(
			['## First part', 'one', `${FENCE}md`, '## Not a heading', FENCE, '### Child', 'two'].join(
				'\n',
			),
		);
	});

	it('keeps underscores and drops punctuation in the anchor', () => {
		expect(sectionText({ source, anchor: 'second-part_2-x' })).toBe('## Second: part_2 (x)\nthree');
	});

	it('numbers a repeated heading and runs the last section to the end', () => {
		expect(sectionText({ source, anchor: 'first-part-1' })).toBe('## First part\nfour');
	});

	it('does not find a heading that only exists inside a fence', () => {
		expect(sectionText({ source, anchor: 'not-a-heading' })).toBeUndefined();
	});

	it('hashes CRLF and LF text the same, ignoring outer blank lines', () => {
		expect(reviewHash('\r\na\r\nb\r\n')).toBe(reviewHash('a\nb'));
		expect(reviewHash('a\nb')).not.toBe(reviewHash('a\nc'));
	});
});

describe('flowchartsIn', () => {
	it('reads every node and edge form the Runtime map uses', () => {
		const [chart] = flowchartsIn(
			mermaid(
				'flowchart LR',
				'  %% comment',
				'  Agent["Agent: Cursor (x), Codex [y]"]',
				'  subgraph MCP["MCP process (dist/mcp.js, stdio)"]',
				'    Tools[tools]',
				'  end',
				'  Disk[(".vibeboard/<br/>project.json (a | b)")]',
				'  Bare',
				'  Agent --> Tools',
				'  Tools -->|canvas:updated, ui:status,<br/>blob URL: a + b| Disk',
				'  Disk -->|"a (b) | c"| Agent',
				'  Agent["again"] -->|x| Disk[("store")]',
			),
		);
		expect(chart?.unrecognised).toEqual([]);
		expect(new Set(chart?.nodes)).toEqual(new Set(['Agent', 'MCP', 'Tools', 'Disk', 'Bare']));
		expect(chart?.groups).toEqual({ MCP: ['Tools'] });
		expect(chart?.edges).toEqual([
			{ from: 'Agent', to: 'Tools' },
			{ from: 'Tools', to: 'Disk' },
			{ from: 'Disk', to: 'Agent' },
			{ from: 'Agent', to: 'Disk' },
		]);
	});

	it('reports a line it does not understand instead of skipping it', () => {
		const [chart] = flowchartsIn(mermaid('flowchart TD', 'A --> B', 'A -.-> B', 'click A href'));
		expect(chart?.unrecognised).toEqual(['A -.-> B', 'click A href']);
	});

	it('reports an unknown block kind and ignores the diagram kinds that draw no architecture', () => {
		const charts = flowchartsIn(
			[mermaid('sequenceDiagram', 'A->>B: hi'), mermaid('pie', '"a": 1')].join('\n'),
		);
		expect(charts).toEqual([{ nodes: [], edges: [], groups: {}, unrecognised: ['pie'] }]);
	});

	it('reports a mermaid fence the block reader would skip', () => {
		const stray = ['- item', `    ${FENCE}mermaid`, '    flowchart LR', `    ${FENCE}`].join('\n');
		const titled = [`${FENCE}mermaid title`, 'flowchart LR', FENCE].join('\n');
		expect(flowchartsIn(stray)[0]?.unrecognised).toEqual([`${FENCE}mermaid`]);
		expect(flowchartsIn(titled)[0]?.unrecognised).toEqual([`${FENCE}mermaid title`]);
	});

	it('parses the real Runtime map without an unknown line', async () => {
		const text = await entryText('blueprint/context/system-map.md#runtime-map');
		const charts = flowchartsIn(text ?? '');
		expect(charts).toHaveLength(1);
		expect(charts[0]?.unrecognised).toEqual([]);
		expect(charts[0]?.edges.length).toBeGreaterThan(0);
		expect(charts[0]?.nodes).toEqual(expect.arrayContaining(['Agent', 'Tools', 'Disk', 'MCP']));
	});
});

describe('coverageGaps', () => {
	const charts = flowchartsIn(
		mermaid(
			'flowchart LR',
			'subgraph Group',
			'Left',
			'Right',
			'end',
			'Left --> Right',
			'Right --> Left',
		),
	);
	const diagram = {
		components: [
			{ id: 'left', sources: [] },
			{ id: 'right', sources: [] },
		],
		connections: [{ from: 'left', to: 'right' }],
		boundaries: [{ label: 'Group', wraps: ['right', 'left'] }],
		texts: [],
	};
	const docIds = { Left: ['left'], Right: ['right'], Group: ['left', 'right'] };
	const listed = [{ edge: 'Right --> Left', reason: 'in a card' }];

	it('is directed: left to right drawn does not cover right to left', () => {
		expect(coverageGaps({ charts, diagram, docMap: docMapOf({ docIds }) })).toEqual([
			expect.stringContaining('docs edge Right --> Left is not drawn'),
		]);
	});

	it('accepts an undrawn edge that is listed with a reason', () => {
		expect(
			coverageGaps({ charts, diagram, docMap: docMapOf({ docIds, notDrawn: listed }) }),
		).toEqual([]);
	});

	it('reports an unmapped node, an unknown component, and stale entries', () => {
		const docMap = docMapOf({
			docIds: { Left: ['left'], Right: ['ghost'], Group: ['left', 'ghost'], Old: ['left'] },
			notDrawn: [
				{ edge: 'Left --> Right', reason: 'drawn now' },
				{ edge: 'Gone --> Away', reason: 'gone' },
			],
		});
		const gaps = coverageGaps({
			charts,
			docMap,
			diagram: {
				...diagram,
				components: [{ id: 'left', sources: [] }],
				connections: [{ from: 'left', to: 'ghost' }],
				boundaries: [{ label: 'Group', wraps: ['ghost', 'left'] }],
			},
		});
		expect(gaps).toEqual([
			'docIds.Group names ghost, which is not a component in diagram.json',
			'docIds.Right names ghost, which is not a component in diagram.json',
			'notDrawn "Left --> Right" is drawn now: remove the entry',
			expect.stringContaining('docs edge Right --> Left is not drawn'),
			'docIds.Old is no longer in the docs flowchart: remove it',
			'notDrawn "Gone --> Away" is no longer in the docs flowchart: remove it',
		]);
	});

	it('runs the other way too: a component or connection the docs do not have', () => {
		const gaps = coverageGaps({
			charts,
			docMap: docMapOf({ docIds, notDrawn: listed }),
			diagram: {
				...diagram,
				components: [...diagram.components, { id: 'extra', sources: [] }],
				connections: [...diagram.connections, { from: 'right', to: 'extra' }],
			},
		});
		expect(gaps).toEqual([
			expect.stringContaining('component extra draws no docs node'),
			expect.stringContaining('connection right --> extra is not an edge of the docs flowchart'),
		]);
	});

	it('holds a docs subgraph to one region with the same members', () => {
		const moved = { ...diagram, boundaries: [{ label: 'Group', wraps: ['left'] }] };
		expect(
			coverageGaps({ charts, diagram: moved, docMap: docMapOf({ docIds, notDrawn: listed }) }),
		).toEqual([
			'docs subgraph Group holds left, right, but no boundary in diagram.json wraps exactly those',
			'region "Group" is not a subgraph of the docs flowchart',
		]);
		const short = docMapOf({ docIds: { ...docIds, Group: ['left'] }, notDrawn: listed });
		expect(coverageGaps({ charts, diagram, docMap: short })).toEqual([
			'docIds.Group must list exactly the components of its subgraph nodes: left, right',
		]);
	});

	it('rejects a region that is no docs subgraph', () => {
		const extra = {
			...diagram,
			boundaries: [...diagram.boundaries, { label: 'Made up', wraps: ['left'] }],
		};
		expect(
			coverageGaps({ charts, diagram: extra, docMap: docMapOf({ docIds, notDrawn: listed }) }),
		).toEqual(['region "Made up" is not a subgraph of the docs flowchart']);
	});

	it('treats a docs node named like an Object member as unmapped, not as a crash', () => {
		const odd = flowchartsIn(mermaid('flowchart LR', 'constructor --> toString'));
		const gaps = coverageGaps({ charts: odd, diagram, docMap: docMapOf({ docIds: {} }) });
		expect(gaps).toEqual(
			expect.arrayContaining([
				'docs node constructor is not in docIds: add it to diagram.json and map it',
			]),
		);
	});
});

describe('parse guards', () => {
	const docMap = { watched: ['a.md#x'], flowchartSource: 'a.md#x', docIds: {}, notDrawn: [] };
	const stamp = {
		archifyCommit: 'a'.repeat(40),
		renderedAt: '2026-11-30',
		sourceSha256: 'b'.repeat(64),
		htmlSha256: 'c'.repeat(64),
		reviewed: {},
	};

	it('requires the flowchart source to be watched and rejects unknown keys', () => {
		expect(parseDocMap(JSON.stringify(docMap)).watched).toEqual(['a.md#x']);
		expect(() => parseDocMap(JSON.stringify({ ...docMap, flowchartSource: 'b.md#y' }))).toThrow(
			/must also be listed in watched/,
		);
		expect(() => parseDocMap(JSON.stringify({ ...docMap, extra: 1 }))).toThrow(/unknown: extra/);
	});

	it('rejects a stamp whose hashes or date have the wrong shape', () => {
		expect(parseStamp(JSON.stringify(stamp)).renderedAt).toBe('2026-11-30');
		expect(() => parseStamp(JSON.stringify({ ...stamp, htmlSha256: 'short' }))).toThrow(
			/malformed/,
		);
		expect(() => parseStamp('<<<<<<< HEAD')).toThrow(/not valid JSON/);
	});

	it('reads the diagram texts a reader sees and needs a title', () => {
		const text = JSON.stringify({
			meta: { title: 'Title' },
			components: [{ id: 'one', label: 'One', sublabel: 'sub' }],
			connections: [{ from: 'one', to: 'one', label: 'loop' }],
			boundaries: [{ label: 'Region', wraps: ['one'] }],
			cards: [{ title: 'Card', items: ['line'] }],
		});
		expect(parseDiagram(text).texts).toEqual([
			'Title',
			'One',
			'sub',
			'loop',
			'Region',
			'Card',
			'line',
		]);
		expect(() => parseDiagram(JSON.stringify({ components: [] }))).toThrow(/needs meta.title/);
	});

	it('ignores an entry with a second #', async () => {
		expect(await entryText('blueprint/context/system-map.md#runtime-map#extra')).toBeUndefined();
	});
});

describe('citedPathProblem', () => {
	it('accepts an existing repo path', async () => {
		expect(await citedPathProblem('scripts/check-architecture.mjs')).toBeUndefined();
	});

	it.each(['../x.ts', '/etc/hosts', 'src//a.ts', 'dist/mcp.js', 'node_modules/zod/index.js'])(
		'rejects %s by rule',
		async (cited) => {
			expect(await citedPathProblem(cited)).toMatch(/not a plain repo-relative|not in the repo/);
		},
	);

	it('rejects a wrong-case and a missing path', async () => {
		expect(await citedPathProblem('Scripts/check-architecture.mjs')).toMatch(/does not exist/);
		expect(await citedPathProblem('scripts/nope.mjs')).toMatch(/does not exist/);
	});

	it('rejects a directory, a symlink and a path through a symlinked folder', async () => {
		expect(await citedPathProblem('scripts')).toMatch(/not a regular file/);
		expect(await citedPathProblem('.claude/skills')).toMatch(/not a regular file/);
		expect(await citedPathProblem('.claude/skills/complete/SKILL.md')).toMatch(
			/not a regular file/,
		);
		expect(await citedPathProblem('.git/HEAD')).toMatch(/not in the repo/);
	});
});

describe('sourceSha256', () => {
	it('ignores formatting and sees a changed value', () => {
		expect(sourceSha256('{"a":[1,2]}')).toBe(sourceSha256('{\n\t"a": [1, 2]\n}\n'));
		expect(sourceSha256('{"a":[1,2]}')).not.toBe(sourceSha256('{"a":[1,3]}'));
	});
});

describe('collectArchitectureHits', () => {
	const INPUTS = [
		'docs/architecture/diagram.json',
		'docs/architecture/doc-map.json',
		'docs/architecture/stamp.json',
		'docs/architecture/architecture.html',
		'blueprint/context/system-map.md',
		'vite.config.ts',
	];

	/** A temp root holding the real gate inputs, with one of them rewritten. */
	const unchanged = (/** @type {string} */ text) => text;
	/** @type {(root: string) => Promise<string[]>} */
	const hitMessages = async (root) =>
		(await collectArchitectureHits(root)).map((hit) => hit.message);
	const hitsAfter = async (
		/** @type {string} */ file,
		/** @type {(text: string) => string} */ change,
		inspect = hitMessages,
	) => {
		const root = await mkdtemp(path.join(tmpdir(), 'architecture-gate-'));
		try {
			const diagram = parseDiagram(await readFile(path.join(REPO_ROOT, INPUTS[0] ?? ''), 'utf8'));
			for (const name of [...INPUTS, ...citedPathsIn(diagram)]) {
				await mkdir(path.dirname(path.join(root, name)), { recursive: true });
				await copyFile(path.join(REPO_ROOT, name), path.join(root, name));
			}
			const before = await readFile(path.join(root, file), 'utf8');
			const after = change(before);
			// A reworded target must fail here, not as a confusing "no hits".
			expect(after === before).toBe(change === unchanged);
			await writeFile(path.join(root, file), after);
			return await inspect(root);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	};
	const stampWith =
		(/** @type {Record<string, string>} */ fields) => (/** @type {string} */ text) =>
			JSON.stringify({ ...JSON.parse(text), ...fields });

	it('passes on the repository as committed, in place and as a copy', async () => {
		expect(await collectArchitectureHits()).toEqual([]);
		expect(await hitsAfter('vite.config.ts', unchanged)).toEqual([]);
	});

	it('names each missing input instead of throwing', async () => {
		expect(await collectArchitectureHits(path.join(REPO_ROOT, 'scripts'))).toEqual([
			{ path: 'docs/architecture', message: 'diagram.json or doc-map.json is missing' },
		]);
	});

	it('fails when a watched section changed since the recorded review', async () => {
		const hits = await hitsAfter('blueprint/context/system-map.md', (text) =>
			text.replace('## Runtime map', '## Runtime map\n\nA new sentence.'),
		);
		expect(hits).toEqual([
			expect.stringContaining('changed since the architecture diagram was last reviewed'),
		]);
	});

	it('fails when the page was edited, or rendered with another Archify commit', async () => {
		expect(await hitsAfter('docs/architecture/architecture.html', (text) => `${text} `)).toEqual([
			expect.stringContaining('never edit it by hand'),
		]);
		expect(
			await hitsAfter('docs/architecture/stamp.json', stampWith({ archifyCommit: '0'.repeat(40) })),
		).toEqual([expect.stringContaining('ARCHIFY_COMMIT pins')]);
	});

	it('fails when the source changed after the render, and when the page lacks its text', async () => {
		const hits = await hitsAfter('docs/architecture/diagram.json', (text) =>
			text.replace('"Disk watcher"', '"Disk watcher, renamed"'),
		);
		expect(hits).toEqual([
			expect.stringContaining('changed after the last render'),
			expect.stringContaining('does not show "Disk watcher, renamed"'),
		]);
	});

	it('fails when a region names a bundle the pack config does not build', async () => {
		expect(
			await hitsAfter('vite.config.ts', (text) =>
				text.replace('entry: { mcp:', 'entry: { server:'),
			),
		).toEqual([expect.stringContaining('names dist/mcp.js, which is not a pack entry')]);
	});

	it('fails when a cited file no longer holds the symbol its label names', async () => {
		const hits = await hitsAfter(
			'src/host/agentSkill.ts',
			(text) =>
				// A longer name that contains the word must not count as the symbol.
				`${text.replaceAll(/\bsyncAgentSkill\b/g, 'copyAgentSkill')}\nconst syncAgentSkillCopy = 0;\n`,
		);
		expect(hits).toEqual([
			expect.stringContaining('names syncAgentSkill, which src/host/agentSkill.ts no longer holds'),
		]);
	});

	const docMapWith =
		(/** @type {(map: import('./check-architecture.mjs').DocMap) => object} */ change) =>
		(/** @type {string} */ text) =>
			JSON.stringify(change(JSON.parse(text)));

	it('fails on a watched entry that does not exist and on a review of an unwatched one', async () => {
		const missing = 'blueprint/context/system-map.md#no-such-section';
		expect(
			await hitsAfter(
				'docs/architecture/doc-map.json',
				docMapWith((map) => ({ ...map, watched: [...map.watched, missing] })),
			),
		).toEqual([`watched ${missing} does not exist: fix the entry`]);
		expect(
			await hitsAfter('docs/architecture/stamp.json', (text) => {
				const stamp = JSON.parse(text);
				return JSON.stringify({
					...stamp,
					reviewed: { ...stamp.reviewed, 'gone.md': 'f'.repeat(64) },
				});
			}),
		).toEqual([expect.stringContaining('reviews gone.md, which is no longer watched')]);
	});

	it('fails when the flowchart source holds no flowchart', async () => {
		const table = 'blueprint/context/system-map.md#message-contract-shipped';
		const hits = await hitsAfter(
			'docs/architecture/doc-map.json',
			docMapWith((map) => ({ ...map, flowchartSource: table })),
		);
		expect(hits).toContain('no Mermaid flowchart found');
	});

	it('runs as a command: exit 0 on a clean copy, exit 1 naming the fix on an edited page', async () => {
		const run = promisify(execFile);
		/** @type {(root: string) => Promise<string[]>} */
		const runCopy = async (root) => {
			await mkdir(path.join(root, 'scripts'), { recursive: true });
			await copyFile(
				path.join(REPO_ROOT, 'scripts/check-architecture.mjs'),
				path.join(root, 'scripts/check-architecture.mjs'),
			);
			const result = await run(process.execPath, [
				path.join(root, 'scripts/check-architecture.mjs'),
			]).catch((/** @type {{ code?: number, stderr?: string }} */ error) => error);
			return ['code' in result ? `exit ${result.code}` : 'exit 0', result.stderr ?? ''];
		};
		expect(await hitsAfter('vite.config.ts', unchanged, runCopy)).toEqual(['exit 0', '']);
		const [exit, stderr] = await hitsAfter(
			'docs/architecture/architecture.html',
			(text) => `${text} `,
			runCopy,
		);
		expect(exit).toBe('exit 1');
		expect(stderr).toContain('never edit it by hand');
	});
});
