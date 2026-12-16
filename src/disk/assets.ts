import { constants } from 'node:fs';
import { mkdir, open, realpath, stat } from 'node:fs/promises';
import { extname, sep } from 'node:path';

import { AssetRefusedError, DiskError, isErrno, throwDiskError } from './errors';
import {
	ASSETS_DIR,
	ASSET_MIME_TYPES,
	MAX_ASSET_BYTES,
	MAX_ASSET_MB,
	VIBEBOARD_DIR,
} from './layout';
import { directoryRequiredMessage, lstatOrUndefined, workspaceJoin, writeUtf8 } from './layoutFs';

// The host's read of a frame's asset (asset:read). The webview serves no workspace folder because
// its roots check follows symlinks; this read refuses a symlink at any level instead.

const MAX_SEGMENTS = 8;

// `:` is a Windows stream or drive; `\` a Windows separator.
const FORBIDDEN_CHARACTERS = /[\\:]/;

// A control character (a newline, NUL) would break or forge a line in the Output log.
const hasControlCharacter = (name: string): boolean => {
	for (let index = 0; index < name.length; index += 1) {
		const code = name.charCodeAt(index);
		if (code < 0x20 || code === 0x7f) {
			return true;
		}
	}
	return false;
};

// Win32 trims a trailing dot or space, so such a segment can alias another name. Covers `.` and `..`.
const ALIASING_SEGMENT_END = /[. ]$/;

// Absent on Windows: 0 adds nothing to the open flags.
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

const nameSegments = (name: string): string[] | undefined => {
	if (
		name === '' ||
		name.startsWith('/') ||
		FORBIDDEN_CHARACTERS.test(name) ||
		hasControlCharacter(name)
	) {
		return undefined;
	}
	const segments = name.split('/');
	return segments.length > MAX_SEGMENTS ||
		segments.some((segment) => segment === '' || ALIASING_SEGMENT_END.test(segment))
		? undefined
		: segments;
};

// The name as one plain Output line: JSON.stringify escapes C0 controls but leaves C1, the line and
// paragraph separators, format characters (bidi, zero-width, soft hyphen, tags) and the combining
// grapheme joiner, which spoof how the line reads. Each UTF-16 unit is escaped, as JSON would.
export const quoteAssetName = (name: string): string =>
	JSON.stringify(name).replace(
		/[\p{Cf}\p{Zl}\p{Zp}\u0080-\u009f\u2060-\u206f]|\u034f/gu,
		(character) =>
			Array.from(
				{ length: character.length },
				(_, index) => `\\u${character.charCodeAt(index).toString(16).padStart(4, '0')}`,
			).join(''),
	);

// The reason only; readAsset adds the name.
const refuse = (reason: string): never => {
	throw new AssetRefusedError(reason);
};

const readCapped = async (filePath: string, assetsPath: string): Promise<Buffer> => {
	const handle = await open(filePath, OPEN_FLAGS);
	try {
		const stats = await handle.stat();
		if (!stats.isFile()) {
			refuse('not a regular file');
		}
		if (stats.size > MAX_ASSET_BYTES) {
			refuse(`over ${MAX_ASSET_MB} MB`);
		}
		// ponytail: defense in depth past the lstat walk (O_NOFOLLOW untested: the walk refuses a
		// symlinked file first): O_NOFOLLOW covers the file itself; realpath catches a folder swapped for a
		// symlink after the walk (and a Windows junction, where O_NOFOLLOW is 0); the dev/ino match
		// catches a swap back between the open and realpath. A swap after these checks is still
		// followed, and a hard link inside assets/ reads its target (git cannot carry one, so it needs
		// local access). Upgrade path: openat-style per-segment opens, which Node does not offer.
		const [fileReal, assetsReal] = await Promise.all([realpath(filePath), realpath(assetsPath)]);
		if (!fileReal.startsWith(`${assetsReal}${sep}`)) {
			refuse('outside the assets folder');
		}
		const realStats = await stat(fileReal);
		if (realStats.dev !== stats.dev || realStats.ino !== stats.ino) {
			refuse('changed while it was checked');
		}
		// One buffer one byte past the size, so a file that grows while read is caught without a copy.
		const bytes = Buffer.allocUnsafe(stats.size + 1);
		let total = 0;
		while (total < bytes.length) {
			const { bytesRead } = await handle.read(bytes, total, bytes.length - total, total);
			if (bytesRead === 0) {
				return total === stats.size
					? bytes.subarray(0, total)
					: refuse('changed while it was read');
			}
			total += bytesRead;
		}
		return refuse('changed while it was read');
	} finally {
		await handle.close();
	}
};

/** One asset under .vibeboard/assets/ as bytes and its type; never throws, a failure is `refused`. */
export const readAssetBytes = async ({
	workspaceRoot,
	name,
	signal,
}: {
	workspaceRoot: string;
	name: string;
	// Aborted when the caller gave up: the read stops before its next costly step.
	signal?: AbortSignal;
}): Promise<{ bytes: Buffer; mimeType: string } | { refused: AssetRefusedError }> => {
	try {
		const segments = nameSegments(name) ?? refuse('not a plain path under assets/');
		const extension = extname(segments.at(-1) ?? '')
			.slice(1)
			.toLowerCase();
		const mimeType =
			(Object.hasOwn(ASSET_MIME_TYPES, extension) ? ASSET_MIME_TYPES[extension] : undefined) ??
			refuse(`".${extension}" is not an asset type`);
		const folders = [VIBEBOARD_DIR, ASSETS_DIR, ...segments.slice(0, -1)];
		for (let depth = 1; depth <= folders.length; depth += 1) {
			const stats = await lstatOrUndefined(workspaceJoin(workspaceRoot, folders.slice(0, depth)));
			if (stats?.isDirectory() !== true) {
				refuse('a folder on its path is missing or a symlink');
			}
		}
		const filePath = workspaceJoin(workspaceRoot, [...folders, ...segments.slice(-1)]);
		const fileStats = await lstatOrUndefined(filePath);
		if (fileStats?.isFile() !== true) {
			refuse('missing, a symlink or not a regular file');
		}
		signal?.throwIfAborted();
		const bytes = await readCapped(
			filePath,
			workspaceJoin(workspaceRoot, [VIBEBOARD_DIR, ASSETS_DIR]),
		);
		signal?.throwIfAborted();
		return { bytes, mimeType };
	} catch (error: unknown) {
		const reason = error instanceof AssetRefusedError ? error.message : 'it could not be read';
		return {
			refused: new AssetRefusedError(`Asset ${quoteAssetName(name)} refused: ${reason}.`, {
				cause: error instanceof AssetRefusedError ? undefined : error,
			}),
		};
	}
};

/** One asset under .vibeboard/assets/ as a data: URL; never throws, a failure is `refused`. */
export const readAsset = async (args: {
	workspaceRoot: string;
	name: string;
	signal?: AbortSignal;
}): Promise<{ dataUrl: string } | { refused: AssetRefusedError }> => {
	const read = await readAssetBytes(args);
	return 'refused' in read
		? read
		: { dataUrl: `data:${read.mimeType};base64,${read.bytes.toString('base64')}` };
};

// The names extract_images writes: content-hashed, one segment.
const WRITTEN_ASSET_NAME = /^[0-9a-f]{16}\.[a-z]+$/;

const ASSETS_RELATIVE = `${VIBEBOARD_DIR}/${ASSETS_DIR}/`;

/**
 * Writes one content-named asset (temp file, then rename); reuses an identical file, never
 * overwrites a different one or follows a symlink. A bad assets folder throws DiskError.
 */
export const writeAsset = async ({
	workspaceRoot,
	name,
	bytes,
}: {
	workspaceRoot: string;
	name: string;
	bytes: Uint8Array;
}): Promise<'written' | 'reused' | 'conflict'> => {
	if (!WRITTEN_ASSET_NAME.test(name)) {
		throw new RangeError(`writeAsset: ${JSON.stringify(name)} is not a content-hashed name.`);
	}
	const vibeboardPath = workspaceJoin(workspaceRoot, [VIBEBOARD_DIR]);
	const assetsPath = workspaceJoin(workspaceRoot, [VIBEBOARD_DIR, ASSETS_DIR]);
	if ((await lstatOrUndefined(vibeboardPath))?.isDirectory() !== true) {
		throw new DiskError(directoryRequiredMessage(ASSETS_RELATIVE));
	}
	if ((await lstatOrUndefined(assetsPath)) === undefined) {
		try {
			await mkdir(assetsPath);
		} catch (error: unknown) {
			// Another writer made it meanwhile: checked below like any folder.
			if (!isErrno(error, 'EEXIST')) {
				throwDiskError(error);
			}
		}
	}
	if ((await lstatOrUndefined(assetsPath))?.isDirectory() !== true) {
		throw new DiskError(directoryRequiredMessage(ASSETS_RELATIVE));
	}
	const filePath = workspaceJoin(workspaceRoot, [VIBEBOARD_DIR, ASSETS_DIR, name]);
	const existing = await lstatOrUndefined(filePath);
	if (existing === undefined) {
		await writeUtf8({ filePath, contents: bytes, relativePath: `${ASSETS_RELATIVE}${name}` });
		return 'written';
	}
	if (!existing.isFile()) {
		return 'conflict';
	}
	const read = await readAssetBytes({ workspaceRoot, name });
	return 'refused' in read || !read.bytes.equals(bytes) ? 'conflict' : 'reused';
};
