// Drift gate for the architecture diagram (docs/architecture/README.md), run by pnpm verify.
// Offline: no Archify, no git, no network. scripts/render-architecture.mjs and the test import
// this file, so nothing here runs on import: the CLI sits behind the entry-point guard below.
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FOLDER = 'docs/architecture';
export const ARCHIFY_REPOSITORY = 'https://github.com/tt-a1i/archify';
/** v3.2.0+ (10 Nov 2026). Upgrading: read the diff first, then render and look at the page. */
export const ARCHIFY_COMMIT = '7e45f36c66de1254d5ad6ba1d878f6499ea269fd';

const RENDER = 'pnpm architecture:render';
const REVIEWED = 'pnpm architecture:reviewed';
/** Build output and runtime folders: absent in CI, or never on GitHub. */
const UNCITABLE = ['dist', 'node_modules', '.vibeboard', 'coverage', 'test-results', '.git'];

/**
 * @typedef {{ path: string, message: string }} Hit
 * @typedef {{ components: { id: string, sources: { path: string, label: string }[] }[], connections: { from: string, to: string }[], boundaries: { label: string, wraps: string[] }[], texts: string[] }} Diagram
 * @typedef {{ watched: string[], flowchartSource: string, docIds: Record<string, string[]>, notDrawn: { edge: string, reason: string }[] }} DocMap
 * @typedef {{ archifyCommit: string, renderedAt: string, sourceSha256: string, htmlSha256: string, reviewed: Record<string, string> }} Stamp
 * @typedef {{ nodes: string[], edges: { from: string, to: string }[], groups: Record<string, string[]>, unrecognised: string[] }} Flowchart
 */

/** @type {(data: string | Uint8Array) => string} */
export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');

/** Canonical JSON, so reformatting diagram.json is not a change. @type {(diagramText: string) => string} */
export const sourceSha256 = (diagramText) => sha256Hex(JSON.stringify(JSON.parse(diagramText)));

/** What a review hash covers: line endings and outer blank lines never count. @type {(text: string) => string} */
export const reviewHash = (text) => sha256Hex(text.replaceAll('\r\n', '\n').trim());

/** @type {(heading: string) => string} */
export const slugOf = (heading) =>
	heading
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N} _-]/gu, '')
		.replaceAll(' ', '-');

const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t#]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Walks lines with fence state: `inFence` is true for the fence lines and everything between.
 * A close repeats the marker character at least as long, with no info string.
 * @type {(source: string) => { line: string, inFence: boolean, opens: string | undefined }[]}
 */
const fencedLines = (source) => {
	/** @type {{ marker: string } | undefined} */
	let open;
	return source.split(/\r?\n/).map((line) => {
		const match = FENCE.exec(line);
		const marker = match?.[1] ?? '';
		const info = (match?.[2] ?? '').trim();
		if (open === undefined) {
			if (match) {
				open = { marker };
				return { line, inFence: true, opens: info };
			}
			return { line, inFence: false, opens: undefined };
		}
		const closes =
			match !== null &&
			marker[0] === open.marker[0] &&
			marker.length >= open.marker.length &&
			info === '';
		if (closes) {
			open = undefined;
		}
		return { line, inFence: true, opens: undefined };
	});
};

/**
 * The section under the heading whose anchor is `anchor`, up to the next heading of the same or a
 * higher level. Headings inside fenced blocks do not count. Undefined when the anchor is missing.
 * @type {(params: { source: string, anchor: string }) => string | undefined}
 */
export const sectionText = ({ source, anchor }) => {
	const lines = fencedLines(source);
	/** @type {Map<string, number>} */
	const seen = new Map();
	let start = -1;
	let level = 0;
	for (const [index, { line, inFence }] of lines.entries()) {
		const heading = inFence ? null : HEADING.exec(line);
		if (!heading) {
			continue;
		}
		const depth = (heading[1] ?? '').length;
		if (start >= 0) {
			if (depth <= level) {
				return lines
					.slice(start, index)
					.map((entry) => entry.line)
					.join('\n');
			}
			continue;
		}
		const slug = slugOf(heading[2] ?? '');
		const count = seen.get(slug) ?? 0;
		seen.set(slug, count + 1);
		if ((count === 0 ? slug : `${slug}-${count}`) === anchor) {
			start = index;
			level = depth;
		}
	}
	return start >= 0
		? lines
				.slice(start)
				.map((entry) => entry.line)
				.join('\n')
		: undefined;
};

/**
 * Text of a `path` or `path#anchor` entry; undefined when the file or the anchor is missing.
 * @type {(entry: string, root?: string) => Promise<string | undefined>}
 */
export const entryText = async (entry, root = REPO_ROOT) => {
	const [file = '', anchor, ...extra] = entry.split('#');
	if (extra.length > 0) {
		return undefined;
	}
	const source = await readFile(path.join(root, file), 'utf8').catch(() => undefined);
	if (source === undefined || anchor === undefined) {
		return source;
	}
	return sectionText({ source, anchor });
};

/**
 * Current review hash of every watched entry; throws on a missing file or anchor.
 * @type {(watched: string[], root?: string) => Promise<Record<string, string>>}
 */
export const currentReviewHashes = async (watched, root = REPO_ROOT) => {
	/** @type {Record<string, string>} */
	const reviewed = {};
	for (const entry of watched) {
		const text = await entryText(entry, root);
		if (text === undefined) {
			throw new Error(`${FOLDER}/doc-map.json: watched ${entry} does not exist`);
		}
		reviewed[entry] = reviewHash(text);
	}
	return reviewed;
};

// Only the syntax the Runtime map uses. Anything else fails closed as "not understood".
const NODE = String.raw`([A-Za-z]\w*)(?:\[\("[^"]*"\)\]|\["[^"]*"\]|\[[^\]"]*\])?`;
const NODE_LINE = new RegExp(`^${NODE}$`);
const SUBGRAPH_LINE = new RegExp(String.raw`^subgraph\s+${NODE}$`);
const EDGE_LINE = new RegExp(String.raw`^${NODE}\s*-->\s*(?:\|"[^"]*"\|\s*|\|[^|]*\|\s*)?${NODE}$`);
const FLOWCHART_HEADER = /^(?:flowchart|graph)\b/;
const OTHER_DIAGRAM_HEADER = /^(?:sequenceDiagram|stateDiagram(?:-v2)?|erDiagram)\b/;
const MERMAID_LIKE_FENCE = /^\s*(?:`{3,}|~{3,})\s*mermaid/i;
const MERMAID_FENCE = /^ {0,3}(?:`{3,}|~{3,})mermaid\s*$/;

/** Bodies of every mermaid fenced block, in order. @type {(source: string) => string[][]} */
const mermaidBlocksIn = (source) => {
	/** @type {string[][]} */
	const blocks = [];
	let collecting = false;
	for (const { line, inFence, opens } of fencedLines(source)) {
		if (opens !== undefined) {
			collecting = opens === 'mermaid';
			if (collecting) {
				blocks.push([]);
			}
			continue;
		}
		if (inFence && collecting && !FENCE.test(line)) {
			blocks.at(-1)?.push(line);
		}
	}
	return blocks;
};

/**
 * Flowcharts of a doc. A mermaid block of an unknown kind comes back as one unrecognised line.
 * @type {(source: string) => Flowchart[]}
 */
export const flowchartsIn = (source) => {
	// A mermaid fence the block reader would skip (an info string with extras, a fence indented
	// into a list) must not hide a chart from the gate.
	const strays = source
		.split(/\r?\n/)
		.filter((line) => MERMAID_LIKE_FENCE.test(line) && !MERMAID_FENCE.test(line))
		.map((line) => ({ nodes: [], edges: [], groups: {}, unrecognised: [line.trim()] }));
	return [...strays, ...mermaidBlocksIn(source).flatMap(flowchartOf)];
};

/** @type {(block: string[]) => Flowchart[]} */
const flowchartOf = (block) => {
	const lines = block
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith('%%'));
	const [header = '', ...body] = lines;
	if (OTHER_DIAGRAM_HEADER.test(header)) {
		return [];
	}
	/** @type {Flowchart} */
	const chart = { nodes: [], edges: [], groups: {}, unrecognised: [] };
	if (!FLOWCHART_HEADER.test(header)) {
		chart.unrecognised.push(header);
		return [chart];
	}
	/** @type {string[]} */
	const open = [];
	for (const line of body) {
		const edge = EDGE_LINE.exec(line);
		const subgraph = SUBGRAPH_LINE.exec(line);
		const node = NODE_LINE.exec(line);
		const group = open.at(-1);
		if (line === 'end') {
			open.pop();
		} else if (edge?.[1] && edge[2]) {
			chart.nodes.push(edge[1], edge[2]);
			chart.edges.push({ from: edge[1], to: edge[2] });
		} else if (subgraph?.[1]) {
			chart.nodes.push(subgraph[1]);
			chart.groups[subgraph[1]] = [];
			open.push(subgraph[1]);
		} else if (node?.[1]) {
			chart.nodes.push(node[1]);
			if (group !== undefined) {
				chart.groups[group]?.push(node[1]);
			}
		} else {
			chart.unrecognised.push(line);
		}
	}
	return [chart];
};

/** @type {(edge: { from: string, to: string }) => string} */
const edgeKey = (edge) => `${edge.from} --> ${edge.to}`;

/**
 * Docs flowchart nodes and edges the diagram does not draw, plus stale map entries. Directed: a
 * connection covers `A --> B` only when it runs from a component of A to a component of B.
 * @type {(params: { charts: Flowchart[], docMap: DocMap, diagram: Diagram }) => string[]}
 */
export const coverageGaps = ({ charts, docMap, diagram }) => {
	/** @type {string[]} */
	const gaps = [];
	const componentIds = new Set(diagram.components.map((component) => component.id));
	const docNodes = new Set(charts.flatMap((chart) => chart.nodes));
	const docEdges = new Set(charts.flatMap((chart) => chart.edges.map(edgeKey)));
	const notDrawn = new Set(docMap.notDrawn.map((entry) => entry.edge));
	/** @type {(node: string) => string[]} */
	const mappedTo = (node) =>
		Object.hasOwn(docMap.docIds, node) ? (docMap.docIds[node] ?? []) : [];

	for (const line of charts.flatMap((chart) => chart.unrecognised)) {
		gaps.push(
			`Mermaid line not understood: \`${line}\`. Extend flowchartsIn in scripts/check-architecture.mjs with a test; never loosen it`,
		);
	}
	for (const node of docNodes) {
		if (!Object.hasOwn(docMap.docIds, node)) {
			gaps.push(`docs node ${node} is not in docIds: add it to diagram.json and map it`);
			continue;
		}
		for (const id of mappedTo(node).filter((componentId) => !componentIds.has(componentId))) {
			gaps.push(`docIds.${node} names ${id}, which is not a component in diagram.json`);
		}
	}
	/** @type {(key: string) => { from: Set<string>, to: Set<string> }} */
	const endsOf = (key) => {
		const [fromNode = '', toNode = ''] = key.split(' --> ');
		return { from: new Set(mappedTo(fromNode)), to: new Set(mappedTo(toNode)) };
	};
	for (const key of docEdges) {
		const { from, to } = endsOf(key);
		const drawn = diagram.connections.some(
			(connection) => from.has(connection.from) && to.has(connection.to),
		);
		if (!drawn && !notDrawn.has(key)) {
			gaps.push(
				`docs edge ${key} is not drawn: add a connection to diagram.json or a notDrawn entry with the reason`,
			);
		}
		if (drawn && notDrawn.has(key)) {
			gaps.push(`notDrawn "${key}" is drawn now: remove the entry`);
		}
	}
	for (const node of Object.keys(docMap.docIds).filter((id) => !docNodes.has(id))) {
		gaps.push(`docIds.${node} is no longer in the docs flowchart: remove it`);
	}
	for (const key of [...notDrawn].filter((edge) => !docEdges.has(edge))) {
		gaps.push(`notDrawn "${key}" is no longer in the docs flowchart: remove it`);
	}

	// The other way round: nothing drawn that the docs do not have.
	const mappedComponents = new Set(Object.values(docMap.docIds).flat());
	for (const id of [...componentIds].filter((componentId) => !mappedComponents.has(componentId))) {
		gaps.push(
			`component ${id} draws no docs node: map it in docIds or remove it from diagram.json`,
		);
	}
	const docEnds = [...docEdges].map(endsOf);
	for (const connection of diagram.connections) {
		if (!docEnds.some(({ from, to }) => from.has(connection.from) && to.has(connection.to))) {
			gaps.push(
				`connection ${connection.from} --> ${connection.to} is not an edge of the docs flowchart: remove it from diagram.json or add the edge to the docs`,
			);
		}
	}

	// A docs subgraph is one region: same members, so a node cannot change process unnoticed.
	const regions = diagram.boundaries.map((boundary) => [...boundary.wraps].sort().join(', '));
	/** @type {string[]} */
	const subgraphs = [];
	for (const [group, children] of charts.flatMap((chart) => Object.entries(chart.groups))) {
		const members = [...new Set(children.flatMap(mappedTo))].sort().join(', ');
		subgraphs.push(members);
		if ([...mappedTo(group)].sort().join(', ') !== members) {
			gaps.push(
				`docIds.${group} must list exactly the components of its subgraph nodes: ${members}`,
			);
		}
		if (!regions.includes(members)) {
			gaps.push(
				`docs subgraph ${group} holds ${members}, but no boundary in diagram.json wraps exactly those`,
			);
		}
	}
	for (const boundary of diagram.boundaries) {
		if (!subgraphs.includes([...boundary.wraps].sort().join(', '))) {
			gaps.push(`region "${boundary.label}" is not a subgraph of the docs flowchart`);
		}
	}
	return gaps;
};

/** Repo paths the diagram cites ("view code" links). @type {(diagram: Diagram) => string[]} */
export const citedPathsIn = (diagram) => [
	...new Set(diagram.components.flatMap((component) => component.sources.map((ref) => ref.path))),
];

/**
 * Why a cited path is not acceptable, or undefined. Existence is case-exact, segment by segment,
 * so macOS and Linux CI agree.
 * @type {(cited: string, root?: string) => Promise<string | undefined>}
 */
export const citedPathProblem = async (cited, root = REPO_ROOT) => {
	const segments = cited.split('/');
	if (
		cited === '' ||
		cited.includes('\\') ||
		path.isAbsolute(cited) ||
		segments.some((segment) => segment === '' || segment === '.' || segment === '..')
	) {
		return 'is not a plain repo-relative path (forward slashes, no leading /, no ..)';
	}
	if (UNCITABLE.includes(segments[0] ?? '')) {
		return `is under ${segments[0]}/, which is not in the repository`;
	}
	let folder = root;
	for (const [index, segment] of segments.entries()) {
		const names = await readdir(folder).catch(() => []);
		if (!names.includes(segment)) {
			return 'does not exist (names are case-sensitive)';
		}
		folder = path.join(folder, segment);
		const stats = await lstat(folder);
		const isLast = index === segments.length - 1;
		if (isLast ? !stats.isFile() : !stats.isDirectory()) {
			return 'is not a regular file in a real folder (no symlinks, no directories)';
		}
	}
	return undefined;
};

/** @type {(value: unknown) => value is Record<string, unknown>} */
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** @type {(value: unknown) => value is string} */
const isText = (value) => typeof value === 'string' && value !== '';

/** @type {(name: string, value: unknown, keys: string[]) => Record<string, unknown>} */
const recordWithKeys = (name, value, keys) => {
	if (!isRecord(value)) {
		throw new Error(`${FOLDER}/${name}: must be a JSON object`);
	}
	const unknown = Object.keys(value).filter((key) => !keys.includes(key));
	const missing = keys.filter((key) => !(key in value));
	if (unknown.length > 0 || missing.length > 0) {
		throw new Error(
			`${FOLDER}/${name}: needs exactly the keys ${keys.join(', ')}${
				unknown.length > 0 ? `; unknown: ${unknown.join(', ')}` : ''
			}${missing.length > 0 ? `; missing: ${missing.join(', ')}` : ''}`,
		);
	}
	return value;
};

/** @type {(name: string, text: string) => unknown} */
const parseJson = (name, text) => {
	try {
		return JSON.parse(text);
	} catch (error) {
		throw new Error(`${FOLDER}/${name}: not valid JSON (${String(error)})`, { cause: error });
	}
};

/** Only the fields the gate reads; the rest is Archify's schema. @type {(text: string) => Diagram} */
export const parseDiagram = (text) => {
	const value = parseJson('diagram.json', text);
	const fail = () =>
		new Error(
			`${FOLDER}/diagram.json: needs meta.title, components[] with id and label (and sources[].path), connections[] with from and to, and boundaries[] with label and wraps`,
		);
	if (!isRecord(value) || !Array.isArray(value.components) || !isRecord(value.meta)) {
		throw fail();
	}
	const connections = value.connections ?? [];
	const boundaries = value.boundaries ?? [];
	const cards = value.cards ?? [];
	if (!Array.isArray(connections) || !Array.isArray(boundaries) || !Array.isArray(cards)) {
		throw fail();
	}
	// Every string a reader sees; the gate checks the rendered page still holds each one.
	const texts = [
		value.meta.title,
		...[...value.components, ...connections, ...boundaries].flatMap((entry) =>
			isRecord(entry) ? [entry.label, entry.sublabel] : [],
		),
		...cards.flatMap((card) =>
			isRecord(card)
				? [card.title, .../** @type {unknown[]} */ (Array.isArray(card.items) ? card.items : [])]
				: [],
		),
	].filter(isText);
	if (!isText(value.meta.title)) {
		throw fail();
	}
	return {
		texts,
		boundaries: boundaries.map((boundary) => {
			if (
				!isRecord(boundary) ||
				!isText(boundary.label) ||
				!Array.isArray(boundary.wraps) ||
				!boundary.wraps.every(isText)
			) {
				throw fail();
			}
			return { label: boundary.label, wraps: boundary.wraps };
		}),
		components: value.components.map((component) => {
			const sources = isRecord(component) ? (component.sources ?? []) : undefined;
			if (!isRecord(component) || !isText(component.id) || !Array.isArray(sources)) {
				throw fail();
			}
			return {
				id: component.id,
				sources: sources.map((ref) => {
					if (!isRecord(ref) || !isText(ref.path)) {
						throw fail();
					}
					return { path: ref.path, label: typeof ref.label === 'string' ? ref.label : '' };
				}),
			};
		}),
		connections: connections.map((connection) => {
			if (!isRecord(connection) || !isText(connection.from) || !isText(connection.to)) {
				throw fail();
			}
			return { from: connection.from, to: connection.to };
		}),
	};
};

/** @type {(text: string) => DocMap} */
export const parseDocMap = (text) => {
	const name = 'doc-map.json';
	const value = recordWithKeys(name, parseJson(name, text), [
		'watched',
		'flowchartSource',
		'docIds',
		'notDrawn',
	]);
	const { watched, flowchartSource, docIds, notDrawn } = value;
	if (!Array.isArray(watched) || watched.length === 0 || !watched.every(isText)) {
		throw new Error(`${FOLDER}/${name}: watched must be a non-empty list of path or path#anchor`);
	}
	if (!isText(flowchartSource)) {
		throw new Error(`${FOLDER}/${name}: flowchartSource must be one path#anchor`);
	}
	if (!watched.includes(flowchartSource)) {
		throw new Error(`${FOLDER}/${name}: flowchartSource must also be listed in watched`);
	}
	if (
		!isRecord(docIds) ||
		!Object.values(docIds).every((ids) => Array.isArray(ids) && ids.length > 0 && ids.every(isText))
	) {
		throw new Error(`${FOLDER}/${name}: docIds maps each Mermaid id to a non-empty list of ids`);
	}
	if (
		!Array.isArray(notDrawn) ||
		!notDrawn.every((entry) => isRecord(entry) && isText(entry.edge) && isText(entry.reason))
	) {
		throw new Error(`${FOLDER}/${name}: notDrawn entries need an edge and a non-empty reason`);
	}
	return {
		watched,
		flowchartSource,
		docIds: /** @type {Record<string, string[]>} */ (docIds),
		notDrawn: /** @type {{ edge: string, reason: string }[]} */ (notDrawn),
	};
};

/** @type {(text: string) => Stamp} */
export const parseStamp = (text) => {
	const name = 'stamp.json';
	const value = recordWithKeys(name, parseJson(name, text), [
		'archifyCommit',
		'renderedAt',
		'sourceSha256',
		'htmlSha256',
		'reviewed',
	]);
	const { archifyCommit, renderedAt, sourceSha256: source, htmlSha256, reviewed } = value;
	/** @type {(pattern: RegExp, text: unknown) => boolean} */
	const matches = (pattern, text) => typeof text === 'string' && pattern.test(text);
	const sha256 = /^[0-9a-f]{64}$/;
	if (
		!matches(/^[0-9a-f]{40}$/, archifyCommit) ||
		!matches(/^\d{4}-\d{2}-\d{2}$/, renderedAt) ||
		!matches(sha256, source) ||
		!matches(sha256, htmlSha256) ||
		!isRecord(reviewed) ||
		!Object.values(reviewed).every((hash) => matches(sha256, hash))
	) {
		throw new Error(`${FOLDER}/${name}: malformed, run ${RENDER}`);
	}
	return /** @type {Stamp} */ ({
		archifyCommit,
		renderedAt,
		sourceSha256: source,
		htmlSha256,
		reviewed,
	});
};

/** The page embeds texts as HTML and as JSON, so either escaped form counts. @type {(page: string, text: string) => boolean} */
const pageHolds = (page, text) => {
	const html = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
	const attribute = html.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
	return [text, html, attribute, JSON.stringify(text).slice(1, -1)].some((form) =>
		page.includes(form),
	);
};

/** The camelCase identifier a source label starts with, if any. @type {(label: string) => string | undefined} */
export const namedSymbol = (label) => /^[a-z]+[A-Z]\w*/.exec(label)?.[0];

/** @type {(name: string, root: string) => Promise<string | undefined>} */
const readFolderFile = (name, root) =>
	readFile(path.join(root, FOLDER, name), 'utf8').catch(() => undefined);

/** @type {(root?: string) => Promise<Hit[]>} */
export const collectArchitectureHits = async (root = REPO_ROOT) => {
	/** @type {Hit[]} */
	const hits = [];
	const diagramText = await readFolderFile('diagram.json', root);
	const docMapText = await readFolderFile('doc-map.json', root);
	const stampText = await readFolderFile('stamp.json', root);
	const html = await readFile(path.join(root, FOLDER, 'architecture.html')).catch(() => undefined);
	if (diagramText === undefined || docMapText === undefined) {
		return [{ path: FOLDER, message: 'diagram.json or doc-map.json is missing' }];
	}
	if (stampText === undefined || html === undefined) {
		return [{ path: `${FOLDER}/stamp.json`, message: `not rendered yet: run ${RENDER}` }];
	}
	const diagram = parseDiagram(diagramText);
	const docMap = parseDocMap(docMapText);
	const stamp = parseStamp(stampText);

	// 1. Watched docs read as they did at the last recorded review.
	for (const entry of docMap.watched) {
		const text = await entryText(entry, root);
		const file = entry.split('#')[0] ?? entry;
		if (text === undefined) {
			hits.push({
				path: `${FOLDER}/doc-map.json`,
				message: `watched ${entry} does not exist: fix the entry`,
			});
		} else if (stamp.reviewed[entry] !== reviewHash(text)) {
			hits.push({
				path: entry,
				message:
					`changed since the architecture diagram was last reviewed against it. Read the change ` +
					`(git log -p -- ${file}); if the diagram no longer matches, edit ${FOLDER}/diagram.json ` +
					`and run ${RENDER}; then record the review: ${REVIEWED}`,
			});
		}
	}
	for (const entry of Object.keys(stamp.reviewed).filter((key) => !docMap.watched.includes(key))) {
		hits.push({
			path: `${FOLDER}/stamp.json`,
			message: `reviews ${entry}, which is no longer watched: ${REVIEWED}`,
		});
	}

	// 2. Every node and edge of the docs flowchart is drawn, or listed as not drawn.
	const flowchartText = await entryText(docMap.flowchartSource, root);
	const charts = flowchartText === undefined ? [] : flowchartsIn(flowchartText);
	if (charts.length === 0) {
		hits.push({ path: docMap.flowchartSource, message: 'no Mermaid flowchart found' });
	}
	for (const gap of coverageGaps({ charts, docMap, diagram })) {
		hits.push({
			path: gap.startsWith('Mermaid') ? docMap.flowchartSource : `${FOLDER}/doc-map.json`,
			message: gap,
		});
	}

	// 3. Every cited path exists, and still holds the symbol its label names.
	for (const cited of citedPathsIn(diagram)) {
		const problem = await citedPathProblem(cited, root);
		if (problem !== undefined) {
			hits.push({
				path: `${FOLDER}/diagram.json`,
				message: `cites ${cited}, which ${problem}: fix the path, then ${RENDER}`,
			});
		}
	}
	for (const { path: cited, label } of diagram.components.flatMap(
		(component) => component.sources,
	)) {
		const symbol = namedSymbol(label);
		const code =
			symbol === undefined ? '' : await readFile(path.join(root, cited), 'utf8').catch(() => '');
		if (symbol !== undefined && !new RegExp(String.raw`\b${symbol}\b`).test(code)) {
			hits.push({
				path: `${FOLDER}/diagram.json`,
				message: `source label "${label}" names ${symbol}, which ${cited} no longer holds: cite the file that owns it, then ${RENDER}`,
			});
		}
	}

	// 4. architecture.html is the render of the current source and was not edited by hand.
	if (sourceSha256(diagramText) !== stamp.sourceSha256) {
		hits.push({
			path: `${FOLDER}/architecture.html`,
			message: `diagram.json changed after the last render: ${RENDER}`,
		});
	}
	if (stamp.archifyCommit !== ARCHIFY_COMMIT) {
		hits.push({
			path: `${FOLDER}/stamp.json`,
			message: `rendered with Archify ${stamp.archifyCommit}, but ARCHIFY_COMMIT pins ${ARCHIFY_COMMIT}: ${RENDER}`,
		});
	}
	// A hand-recomputed sourceSha256 would hide a stale page: the page must still hold every text.
	const page = html.toString('utf8');
	const missingTexts = diagram.texts.filter((text) => !pageHolds(page, text));
	if (missingTexts.length > 0) {
		hits.push({
			path: `${FOLDER}/architecture.html`,
			message: `does not show "${missingTexts[0]}" from diagram.json (${missingTexts.length} texts missing): ${RENDER}`,
		});
	}
	// Bundle names in region labels come from the pack config, not from memory.
	const packConfig = await readFile(path.join(root, 'vite.config.ts'), 'utf8').catch(() => '');
	const bundles = new Set([...packConfig.matchAll(/entry: \{ (\w+):/g)].map((match) => match[1]));
	for (const boundary of diagram.boundaries) {
		for (const [file, name] of boundary.label.matchAll(/dist\/(\w+)\.js/g)) {
			if (!bundles.has(name)) {
				hits.push({
					path: `${FOLDER}/diagram.json`,
					message: `region "${boundary.label}" names ${file}, which is not a pack entry in vite.config.ts`,
				});
			}
		}
	}
	if (sha256Hex(html) !== stamp.htmlSha256) {
		hits.push({
			path: `${FOLDER}/architecture.html`,
			message: `does not match stamp.json: it is generated, never edit it by hand; ${RENDER}`,
		});
	}
	return hits;
};

// `import.meta.main`, not an argv comparison: that one never matches under a symlinked path.
if (import.meta.main) {
	const hits = await collectArchitectureHits().catch((/** @type {unknown} */ error) => [
		{ path: 'architecture', message: error instanceof Error ? error.message : String(error) },
	]);
	for (const hit of hits) {
		console.error(`architecture: ${hit.path}: ${hit.message}`);
	}
	process.exit(hits.length > 0 ? 1 : 0);
}
