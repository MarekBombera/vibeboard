import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

// zod/mini is imported only as the namespace `z` (coding-standards: it keeps tree-shaking), so
// zod's compiler (`compile`, `withParser`: new Function, chrome CSP) is reachable only as a
// property, which lint bans. A named import or a re-export would slip past that ban. Leading
// whitespace: .svelte <script> imports are indented.
const ZOD_IMPORT = /^\s*(?:import|export)\b[^;]*?from\s*['"](zod[^'"]*)['"];?/gms;
const NAMESPACE = /^\s*import (type )?\* as z from 'zod\/mini';$/;

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return sourceFiles(path);
		}
		return /\.(ts|svelte)$/.test(entry.name) ? [path] : [];
	});

test('every zod import is the zod/mini namespace z', () => {
	const offenders = sourceFiles(join(process.cwd(), 'src')).flatMap((file) =>
		[...readFileSync(file, 'utf8').matchAll(ZOD_IMPORT)]
			.map(([statement]) => statement)
			.filter((statement) => !NAMESPACE.test(statement))
			.map((statement) => `${file}: ${statement}`),
	);
	assert.deepEqual(offenders, []);
});
