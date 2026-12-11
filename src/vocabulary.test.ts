import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import {
	EditRefusedError,
	type EditRefusedReason,
	toSafeArtboardErrorMessage,
} from './disk/errors';

// 13j one vocabulary: what a person reads says Vibeboard, canvas or frame, never artboard. The
// agent contract (tool names, args, results, skill tool prose, .vibeboard/ paths) keeps
// "artboard"; ids, classes and icon names are all-lowercase quoted tokens and pass.

const ROOT = process.cwd();

// Agent-facing files, never shown to a person as UI.
const ALLOWED_FILES: Record<string, string> = {
	'src/host/agentConnect.ts': 'the agent rule (AGENT_RULE_TEXT) and agent CLI copy',
	'src/host/commentPrompt.ts': 'Copy for Agent prompts',
};

const sourceFiles = (dir: string): string[] =>
	readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return path === join('src', 'webview', 'frame') ? [] : sourceFiles(path);
		}
		return /\.(ts|svelte)$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : [];
	});

// Block comments become blank lines, so line numbers stay true.
const withoutComments = (text: string): string[] =>
	text
		.replaceAll(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (block) => block.replaceAll(/[^\n]/g, ''))
		.split('\n')
		.map((line) => (/^\s*(\/\/|\*)/.test(line) ? '' : line.replace(/ \/\/ .*$/, '')));

const WORD = /(?<![A-Za-z0-9_$.\-:/])artboards?(?![A-Za-z0-9_$\-:/])/gi;

const hitsIn = (line: string): string[] =>
	[...line.matchAll(WORD)]
		.filter((match) => {
			const before = line[match.index - 1];
			const after = line[match.index + match[0].length];
			const quotedToken = before !== undefined && `'"\``.includes(before) && after === before;
			return !(quotedToken && match[0] === match[0].toLowerCase());
		})
		.map((match) => match[0]);

test('chrome and host strings say frame, canvas or Vibeboard, never artboard', () => {
	const files = [
		...sourceFiles(join('src', 'webview')),
		...sourceFiles(join('src', 'host')),
		...sourceFiles(join('src', 'commands')),
		...sourceFiles(join('src', 'panel')),
		join('src', 'extension.ts'),
	].filter((file) => ALLOWED_FILES[file.split('\\').join('/')] === undefined);
	const hits = files.flatMap((file) =>
		withoutComments(readFileSync(join(ROOT, file), 'utf8')).flatMap((line, index) =>
			hitsIn(line).length > 0 ? [`${file}:${String(index + 1)}: ${line.trim()}`] : [],
		),
	);
	assert.deepEqual(hits, []);
});

const SKIPPED_KEYS = new Set(['command', 'when', 'id', 'icon', 'enablement', 'keywords']);

const stringsOf = (value: unknown, key = ''): string[] => {
	if (SKIPPED_KEYS.has(key)) {
		return [];
	}
	if (typeof value === 'string') {
		return [value.replaceAll(/\]\(command:[^)]*\)/g, ']')];
	}
	if (Array.isArray(value)) {
		return value.flatMap((entry) => stringsOf(entry));
	}
	if (typeof value === 'object' && value !== null) {
		return Object.entries(value).flatMap(([childKey, child]) => stringsOf(child, childKey));
	}
	return [];
};

test('package.json titles and descriptions never say artboard', () => {
	const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Record<
		string,
		unknown
	>;
	const strings = stringsOf({
		contributes: manifest.contributes,
		description: manifest.description,
		capabilities: manifest.capabilities,
	});
	assert.deepEqual(
		strings.filter((text) => /\bartboards?\b/i.test(text)),
		[],
	);
});

test('nothing shipped names the old Open Artboard command (CHANGELOG keeps history)', () => {
	const files = [
		...sourceFiles('src'),
		...readdirSync(join(ROOT, 'skills'), { recursive: true, encoding: 'utf8' })
			.filter((name) => name.endsWith('.md'))
			.map((name) => join('skills', name)),
		'README.md',
		'CONTRIBUTING.md',
	];
	assert.deepEqual(
		files.filter((file) => readFileSync(join(ROOT, file), 'utf8').includes('Open Artboard')),
		[],
	);
});

// Type-pinned: a new refusal reason fails type-checking here.
const REFUSAL_REASONS: Record<EditRefusedReason, true> = {
	'unknown-number': true,
	'shared-number': true,
	'not-plain-text': true,
	'not-inline-text': true,
	'text-changed': true,
	'invalid-value': true,
	'unsupported-style': true,
	'too-large': true,
	'not-removable': true,
	'not-movable': true,
	'no-sibling': true,
};

test('the disk copy a person sees never says artboard', () => {
	for (const reason of Object.keys(REFUSAL_REASONS) as EditRefusedReason[]) {
		assert.doesNotMatch(new EditRefusedError(reason).message, /\bartboards?\b/i, reason);
	}
	assert.doesNotMatch(toSafeArtboardErrorMessage(new Error('x')), /\bartboards?\b/i);
});
