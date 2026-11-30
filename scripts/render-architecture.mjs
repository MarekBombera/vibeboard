// Renders docs/architecture/architecture.html from diagram.json with Archify at the pinned commit,
// then rewrites stamp.json (docs/architecture/README.md). Developer machine only: needs git,
// GitHub access and a local Chrome. `--reviewed` only records the review of the watched docs.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
	ARCHIFY_COMMIT,
	ARCHIFY_REPOSITORY,
	FOLDER,
	REPO_ROOT,
	currentReviewHashes,
	parseDiagram,
	parseDocMap,
	parseStamp,
	sha256Hex,
	sourceSha256,
} from './check-architecture.mjs';

const run = promisify(execFile);
const PROJECT_REPOSITORY = 'https://github.com/MarekBombera/vibeboard';
const folderPath = (/** @type {string} */ name) => path.join(REPO_ROOT, FOLDER, name);

/** @type {(args: string[]) => Promise<string>} */
const git = async (args) => (await run('git', args)).stdout.trim();

/** @type {(stamp: import('./check-architecture.mjs').Stamp) => Promise<void>} */
const writeStamp = (stamp) =>
	writeFile(folderPath('stamp.json'), `${JSON.stringify(stamp, null, '\t')}\n`);

/** @type {() => Promise<import('./check-architecture.mjs').Stamp | undefined>} */
const readPreviousStamp = async () => {
	const text = await readFile(folderPath('stamp.json'), 'utf8').catch(() => undefined);
	if (text === undefined) {
		return undefined;
	}
	try {
		return parseStamp(text);
	} catch (error) {
		throw new Error(
			`${FOLDER}/stamp.json is unreadable (a merge conflict?): delete it, run pnpm architecture:render, check the diagram against every watched section, then pnpm architecture:reviewed`,
			{ cause: error },
		);
	}
};

const recordReview = async () => {
	const stamp = await readPreviousStamp();
	if (stamp === undefined) {
		throw new Error(`${FOLDER}/stamp.json is missing: run pnpm architecture:render first`);
	}
	const docMap = parseDocMap(await readFile(folderPath('doc-map.json'), 'utf8'));
	await writeStamp({ ...stamp, reviewed: await currentReviewHashes(docMap.watched) });
	console.log(`Recorded the review of ${docMap.watched.length} watched entries.`);
};

/** Archify prints a JSON receipt; anything else (a crash, a banner) is a failed render. */
const receiptPasses = (/** @type {string} */ stdout) => {
	try {
		const receipt = /** @type {unknown} */ (JSON.parse(stdout));
		return (
			typeof receipt === 'object' &&
			receipt !== null &&
			'ok' in receipt &&
			receipt.ok === true &&
			(!('diagnostics' in receipt) ||
				(Array.isArray(receipt.diagnostics) && receipt.diagnostics.length === 0))
		);
	} catch {
		return false;
	}
};

const render = async () => {
	const diagramText = await readFile(folderPath('diagram.json'), 'utf8');
	const docMap = parseDocMap(await readFile(folderPath('doc-map.json'), 'utf8'));
	const previous = await readPreviousStamp();
	// Fails before any network or write when a watched file or anchor is gone.
	await currentReviewHashes(docMap.watched);
	// A commit already on main: a branch commit would vanish on a squash merge.
	const revision = await git(['-C', REPO_ROOT, 'merge-base', 'HEAD', 'origin/main']).catch(() => {
		throw new Error('No merge-base with origin/main: run `git fetch origin` first');
	});

	const work = await mkdtemp(path.join(tmpdir(), 'vibeboard-architecture-'));
	try {
		const clone = path.join(work, 'repo');
		// Fetching by SHA is content-addressed: what runs is exactly the pinned commit.
		await git(['init', '--quiet', clone]);
		await git([
			'-C',
			clone,
			'fetch',
			'--quiet',
			'--depth',
			'1',
			ARCHIFY_REPOSITORY,
			ARCHIFY_COMMIT,
		]);
		await git([
			'-C',
			clone,
			'-c',
			'advice.detachedHead=false',
			'checkout',
			'--quiet',
			'FETCH_HEAD',
		]);
		if ((await git(['-C', clone, 'rev-parse', 'HEAD'])) !== ARCHIFY_COMMIT) {
			throw new Error(`Fetched Archify is not the pinned commit ${ARCHIFY_COMMIT}`);
		}

		parseDiagram(diagramText);
		const spec = /** @type {{ meta: Record<string, unknown> }} */ (JSON.parse(diagramText));
		spec.meta.repository = {
			url: PROJECT_REPOSITORY,
			provider: 'github',
			link_mode: 'web',
			revision,
		};
		const specPath = path.join(work, 'spec.json');
		const outputPath = path.join(work, 'architecture.html');
		await writeFile(specPath, JSON.stringify(spec, null, 2));

		/** @type {NodeJS.ProcessEnv} */
		const env = {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			TMPDIR: process.env.TMPDIR,
			ARCHIFY_UPDATE_CHECK_DISABLED: '1',
		};
		if (process.env.ARCHIFY_CHROME !== undefined) {
			env.ARCHIFY_CHROME = process.env.ARCHIFY_CHROME;
		}
		const finalize = await run(
			process.execPath,
			[
				path.join(clone, 'archify/bin/archify.mjs'),
				'finalize',
				'architecture',
				specPath,
				outputPath,
				'--repo-root',
				REPO_ROOT,
				'--quality',
				'showcase',
				'--out-dir',
				path.join(work, 'review'),
				'--json',
			],
			{ env, timeout: 180_000, maxBuffer: 32 * 1024 * 1024 },
		).catch((/** @type {{ stdout?: string, stderr?: string }} */ error) => ({
			stdout: error.stdout ?? '',
			stderr: error.stderr ?? 'Archify did not start',
		}));
		if (!receiptPasses(finalize.stdout)) {
			console.error(finalize.stdout, finalize.stderr);
			throw new Error('Archify finalize did not pass cleanly (a failed gate or diagnostics)');
		}

		// ponytail: code links go to `main`, not the render commit, so they stay current; the gate
		// proves every cited path exists. The page still names `revision` as the render base.
		const html = (await readFile(outputPath, 'utf8'))
			.replaceAll(`/blob/${revision}/`, '/blob/main/')
			.replaceAll(`/tree/${revision}"`, '/tree/main"');
		const leaked = [REPO_ROOT, tmpdir(), homedir()].find((local) => html.includes(local));
		if (leaked !== undefined) {
			throw new Error(`The rendered page contains a local path (${leaked}); nothing written`);
		}
		await writeFile(folderPath('architecture.html'), html);
		await writeStamp({
			archifyCommit: ARCHIFY_COMMIT,
			renderedAt: new Date().toISOString().slice(0, 10),
			sourceSha256: sourceSha256(diagramText),
			htmlSha256: sha256Hex(html),
			// A first render records no review: `--reviewed` is a separate, deliberate step.
			reviewed: previous?.reviewed ?? {},
		});
		console.log('Rendered. Open docs/architecture/architecture.html and look at it.');
	} finally {
		await rm(work, { recursive: true, force: true });
	}
};

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--reviewed')) {
	console.error('Usage: node scripts/render-architecture.mjs [--reviewed]');
	process.exit(1);
}
await (args[0] === '--reviewed' ? recordReview() : render()).catch(
	(/** @type {unknown} */ error) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	},
);
