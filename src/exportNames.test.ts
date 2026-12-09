import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'vite-plus/test';

// One job, one owner (rules 03 and 05): a second module exporting the same name is a twin
// helper. Grep the owner before writing one; extend it instead. Leading whitespace: .svelte
// <script module> exports are indented.
// ponytail: same name only; a twin under a new name still needs review.
const EXPORT =
	/^\s*export (?:declare )?(?:abstract )?(?:async )?(?:const|let|function\*?|class|type|interface|enum) ([\w$]+)/gm;
// Export lists (`export { a, b as c }`) count too: a re-export makes a second owner.
const EXPORT_LIST = /^\s*export (?:type )?\{([^}]*)\}/gm;
// Deliberate same-name exports, each with a comment saying why. Keep it empty if you can.
const ALLOWED = new Set<string>([]);

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return sourceFiles(path);
		}
		return /\.(ts|svelte)$/.test(entry.name) && !/\.(test|spec)\.ts$/.test(entry.name)
			? [path]
			: [];
	});

test('no two source modules export the same name', () => {
	const root = process.cwd();
	const owners = new Map<string, string[]>();
	for (const file of sourceFiles(join(root, 'src'))) {
		const text = readFileSync(file, 'utf8');
		const declared = [...text.matchAll(EXPORT)].map(({ 1: name = '' }) => name);
		const listed = [...text.matchAll(EXPORT_LIST)].flatMap(({ 1: list = '' }) =>
			list.split(',').map(
				(item) =>
					item
						.trim()
						.split(/\s+as\s+/)
						.at(-1) ?? '',
			),
		);
		// One file counts once: overloads and a `type X` next to `const X` are not twins.
		for (const name of new Set([...declared, ...listed].filter(Boolean))) {
			owners.set(name, [...(owners.get(name) ?? []), relative(root, file)]);
		}
	}
	const twins = [...owners]
		.filter(([name, files]) => files.length > 1 && !ALLOWED.has(name))
		.map(([name, files]) => `${name}: ${files.join(', ')}`);
	assert.deepEqual(twins, []);
});
