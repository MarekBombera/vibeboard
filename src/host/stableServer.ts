import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import { VIBEBOARD_DIR } from '../disk/layout';
import { ensureDir, layoutEntryKind, readUtf8IfExists, writeUtf8 } from '../disk/layoutFs';
import {
	STABLE_SERVER_FILES,
	STABLE_SERVER_SEGMENTS,
	STABLE_SERVER_SYMLINK_LINE,
	isNewerVersion,
	newerStableServerLine,
	stableServerRoot,
} from './agentConnect';

type SyncStableServerArgs = {
	extensionRoot: string;
	home: string;
	bundled: string;
	log: (line: string) => void;
};

// A ~/… relativePath keeps absolute home paths out of every DiskError message.
const homeRelative = (segments: readonly string[]): string =>
	['~', ...STABLE_SERVER_SEGMENTS, ...segments].join('/');

const VERSION_SEGMENTS = ['version'] as const;

// Every level from ~/.vibeboard down to each target file: a link anywhere means the user owns that
// part of the copy, so nothing is written through it.
const ownedPaths = (home: string): string[] => {
	const root = stableServerRoot(home);
	const targets = [...STABLE_SERVER_FILES.map(({ target }) => target), VERSION_SEGMENTS];
	return [
		path.join(home, VIBEBOARD_DIR),
		root,
		...targets.flatMap((target) =>
			target.map((_, index) => path.join(root, ...target.slice(0, index + 1))),
		),
	];
};

const hasSymlink = async (filePaths: readonly string[]): Promise<boolean> => {
	for (const filePath of filePaths) {
		if ((await layoutEntryKind(filePath)) === 'symlink') {
			return true;
		}
	}
	return false;
};

const copyIfChanged = async ({
	filePath,
	contents,
	relativePath,
}: {
	filePath: string;
	contents: string;
	relativePath: string;
}): Promise<void> => {
	if ((await readUtf8IfExists({ filePath, relativePath })) === contents) {
		return;
	}
	await ensureDir(path.dirname(filePath));
	await writeUtf8({ filePath, contents, relativePath });
};

const syncOnce = async ({
	extensionRoot,
	home,
	bundled,
	log,
}: SyncStableServerArgs): Promise<void> => {
	const root = stableServerRoot(home);
	if (await hasSymlink(ownedPaths(home))) {
		log(STABLE_SERVER_SYMLINK_LINE);
		return;
	}
	const versionPath = path.join(root, ...VERSION_SEGMENTS);
	const installed = await readUtf8IfExists({
		filePath: versionPath,
		relativePath: homeRelative(VERSION_SEGMENTS),
	});
	// D2: never over a newer copy another editor's Vibeboard installed.
	// ponytail: an intentional rollback keeps the newer copy (delete ~/.vibeboard/server to reset),
	// and two editors syncing at once in separate processes can leave the older one's bytes under
	// the newer version stamp; the newer editor's next sync compares bytes and repairs it. Upgrade
	// path: a cross-process lock around the sync.
	if (installed !== undefined && isNewerVersion({ installed, bundled })) {
		log(newerStableServerLine({ installed, bundled }));
		return;
	}
	for (const { source, target } of STABLE_SERVER_FILES) {
		await copyIfChanged({
			filePath: path.join(root, ...target),
			contents: await readFile(path.join(extensionRoot, ...source), 'utf8'),
			relativePath: homeRelative(target),
		});
	}
	// Last, so a failed file copy leaves the old version and the next sync retries.
	await copyIfChanged({
		filePath: versionPath,
		contents: `${bundled}\n`,
		relativePath: homeRelative(VERSION_SEGMENTS),
	});
};

// writeUtf8's temp name is per pid, so two syncs in one host must never overlap.
let queue: Promise<void> = Promise.resolve();

/** Copies the shipped server and skill to ~/.vibeboard/server/; rejects on any error. */
export const syncStableServer = (args: SyncStableServerArgs): Promise<void> => {
	const run = queue.then(() => syncOnce(args));
	queue = run.catch(() => undefined);
	return run;
};
