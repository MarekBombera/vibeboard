import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vite-plus/test';

import { AGENT_RULE_TEXT } from '../host/agentConnect';
import {
	DEFAULT_FRAME_WIDTH,
	FRAME_GAP,
	ROW_GAP,
	UNMEASURED_FRAME_HEIGHT,
	ASSET_MIME_TYPES,
	EMBEDDED_IMAGE_WARN_BYTES,
	MAX_ASSET_MB,
	MAX_FRAME_ASSETS,
	MAX_FRAME_HEIGHT,
	MAX_FRAME_WIDTH,
	MAX_PATCH_EDITS,
	MAX_POSTED_ARTBOARD_HTML_CHARS,
	MIN_FRAME_WIDTH,
	VIBEBOARD_README_TEXT,
} from '../disk/layout';
import { MAX_READ_TEXT } from '../disk/readSlice';
import type { CommentSource } from '../disk/commentViews';
import { artboardToolInputSchemas } from './artboardTools';
import { commentToolInputSchemas } from './commentTools';
import { guideToolInputSchemas } from './guideTool';
import { VIBEBOARD_WORKSPACE_ROOT_ENV } from './mcpIdentity';
import { pageToolInputSchemas } from './pageTools';
import { EXPORT_ARTBOARD_TOOL, LIST_ARTBOARDS_TOOL, SET_ARTBOARD_TOOL } from './toolNames';
import { createVibeboardMcpServer } from './vibeboardMcpServer';

// Drift guard for the shipped Agent skill (skills/vibeboard/SKILL.md): a tool, prompt,
// Agent-visible error code, frame limit or sandbox change that lands without the skill fails
// here. AGENTS.md covers the prose a test cannot see.

const readRepoFile = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8');

const skill = readRepoFile('skills/vibeboard/SKILL.md');

// 15b: the recovery order is fix first, one list retry, then stop; assets/ copies stay allowed.
test('the skill gives one safe NO_WORKSPACE recovery and keeps the asset copy', () => {
	assert.ok(
		skill.includes(
			'`NO_WORKSPACE`: the message says what the user must fix. After that, call `list_artboards` once and check the project and page before editing. If it fails again, stop and tell the user; `rootPath` and `pageId` never grant access.',
		),
	);
	assert.match(skill, /copy or download the file into `<workspace>\/\.vibeboard\/assets\/`/);
	assert.doesNotMatch(skill, /`NO_WORKSPACE`: retry once/);
});

const DOCUMENTED_TOOLS = new Set([
	...Object.keys(artboardToolInputSchemas),
	...Object.keys(commentToolInputSchemas),
	...Object.keys(pageToolInputSchemas),
	...Object.keys(guideToolInputSchemas),
]);

const ERROR_CODES = new Set(
	[...readRepoFile('src/disk/errors.ts').matchAll(/readonly code = '([A-Za-z_]+)'/g)].map(
		(match) => match[1] ?? '',
	),
);

// Instructions cap (UTF-16 units of the MCP `instructions` string): the Essentials must end before
// the smallest cap a Connect agent keeps, less 512 units of slack (which also covers a client that
// counts bytes: the skill holds a few non-ASCII characters), rounded down to 64.
// Measured 2026-12-06 (13a): Claude Code 2.1.332 keeps 4,060 units, defers tools (two runs agree).
// Codex, Gemini CLI and Copilot CLI were not installed on the measuring machine; Cursor is pending
// (a lower cap lowers this). floor((4060 - 512) / 64) * 64.
// Codex 0.174.0 (rollout read 2026-12-07) lists a deferred server by the first line of its
// instructions, cut at 250 characters, and once a vibeboard tool loads it appends the whole
// instructions to each vibeboard tool description: it sets no lower cap, only the first-line guard.
const ESSENTIALS_MAX_UNITS = 3520;

// 13a: an agent that sees only the first ~600 units still learns what Vibeboard requests look like.
const TRIGGER_WINDOW_UNITS = 600;

const TRIGGER_WORDS = [
	'vibeboard',
	'artboard',
	'board',
	'canvas',
	'frame',
	'mockup',
	'wireframe',
	'prototype',
	'variant',
	'design version',
];

// Panel-only codes: no MCP tool returns them.
const HOST_ONLY_CODES = new Set(['FRAME_MOVED', 'PICK_OUTDATED', 'EDIT_REFUSED', 'ASSET_REFUSED']);

// Result-only codes: carried in a success result (edit_artboard's resolveError), never thrown.
const RESULT_ONLY_CODES = new Set(['NOTHING_CHANGED']);

test('frontmatter names the skill and says when to use it', () => {
	const frontmatter = /^---\nname: vibeboard\ndescription: (.+)\n---\n/.exec(skill);
	assert.ok(frontmatter, 'frontmatter must start the file with name: vibeboard');
	const description = frontmatter[1] ?? '';
	assert.ok(description.trim().length > 0);
	// A plain YAML scalar: `: ` or ` #` would make it a mapping or cut it at a comment.
	assert.ok(!description.includes(': ') && !description.includes(' #'), description);
});

// 13f1: set_artboard places every new frame; the skill never asks for a coordinate pin.
test('the skill has no coordinate pin instruction', () => {
	assert.ok(!skill.includes('place_frame({ id, x: '));
	assert.doesNotMatch(skill, /Pin every new frame/i);
});

test('the skill states the embedded-image warning threshold', () => {
	assert.ok(skill.includes(`${EMBEDDED_IMAGE_WARN_BYTES / 1024} KB`));
});

test('the skill never sends the agent around the tools', () => {
	// 13a: no "ignore this skill" escape and no direct-edit path into .vibeboard/.
	assert.doesNotMatch(skill, /ignore this skill/i);
	assert.doesNotMatch(skill, /directly/i);
});

test('every registered MCP tool is documented in the skill', () => {
	for (const name of DOCUMENTED_TOOLS) {
		// `name` alone or as a call shape `name({ ... })`.
		assert.ok(
			skill.includes(`\`${name}\``) || skill.includes(`\`${name}(`),
			`skill does not mention \`${name}\``,
		);
	}
});

test('every snake_case name anywhere in the skill is a real tool', () => {
	for (const word of skill.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
		assert.ok(DOCUMENTED_TOOLS.has(word), `skill mentions unknown tool \`${word}\``);
	}
});

test('every snake_case name in the README and the agent rule is a real tool', () => {
	for (const text of [VIBEBOARD_README_TEXT, AGENT_RULE_TEXT]) {
		for (const word of text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
			assert.ok(DOCUMENTED_TOOLS.has(word), `unknown tool \`${word}\``);
		}
	}
});

// Typed against CommentSource: renaming a result key fails the type check, dropping it from the skill
// fails the test.
type CommentSourceKey =
	| keyof Extract<CommentSource, { source: string }>
	| keyof Extract<CommentSource, { noSource: string }>;
const COMMENT_SOURCE_KEYS = {
	source: true,
	sourceCount: true,
	sourceOccurrence: true,
	noSource: true,
} satisfies Record<CommentSourceKey, true>;

test('the get_comment bullet names every source key its result carries', () => {
	const bullet = skill.split('\n').find((line) => line.startsWith('- `get_comment({ id })`'));
	assert.ok(bullet, 'no get_comment bullet');
	for (const key of Object.keys(COMMENT_SOURCE_KEYS)) {
		assert.ok(bullet.includes(`\`${key}\``), `get_comment bullet does not name \`${key}\``);
	}
});

test('every Agent-visible error code is documented in the skill', () => {
	assert.ok(ERROR_CODES.size > 0);
	for (const code of ERROR_CODES) {
		if (!HOST_ONLY_CODES.has(code)) {
			assert.ok(skill.includes(`\`${code}\``), `skill does not mention \`${code}\``);
		}
	}
});

test('every error code in the skill exists', () => {
	for (const [, word] of skill.matchAll(/`([A-Z]+(?:_[A-Z]+)+)`/g)) {
		assert.ok(
			ERROR_CODES.has(word ?? '') || RESULT_ONLY_CODES.has(word ?? ''),
			`skill mentions unknown error code \`${word}\``,
		);
	}
});

test('the skill states the current frame limits', () => {
	assert.ok(skill.includes(`${MIN_FRAME_WIDTH}–${MAX_FRAME_WIDTH}`));
	assert.ok(skill.includes(`default ${DEFAULT_FRAME_WIDTH}`));
	assert.ok(skill.includes(`${FRAME_GAP} px gap`));
	assert.ok(skill.includes(`${ROW_GAP} px`));
	assert.ok(skill.includes(`${UNMEASURED_FRAME_HEIGHT} px`));
	assert.ok(skill.includes(`up to ${MAX_FRAME_HEIGHT} px`));
	assert.ok(skill.includes(`loads up to ${MAX_ASSET_MB} MB`));
	assert.ok(skill.includes(`at most ${MAX_FRAME_ASSETS} different asset files`));
	// readAsset refuses a symlink and any type outside ASSET_MIME_TYPES: the skill names both.
	assert.ok(skill.includes('never a symlink'));
	assert.ok(
		skill.includes(`these types load: ${Object.keys(ASSET_MIME_TYPES).join(', ')}.`),
		'the skill lists every ASSET_MIME_TYPES key, in order',
	);
	assert.ok(
		skill.includes(`under ${MAX_POSTED_ARTBOARD_HTML_CHARS.toLocaleString('en-US')} characters`),
	);
});

// Every grouped number (22,528) on a line that states the read cap must be the cap.
const assertStatesReadCap = (line: string | undefined, where: string): void => {
	const numbers = [...(line ?? '').matchAll(/\d{1,3}(?:,\d{3})+/g)].map((match) => match[0]);
	assert.ok(numbers.length > 0, `${where} must state the read cap`);
	for (const number of numbers) {
		assert.equal(number, MAX_READ_TEXT, `${where} states ${number}, not the read cap`);
	}
};

test('the skill and docs/limits.md state the read cap and the read_artboard slice args', () => {
	const lines = skill.split('\n');
	const readBullet = lines.find((line) => line.startsWith('- `read_artboard('));
	assert.ok(readBullet?.includes('offset') && readBullet.includes('limit'), 'read_artboard bullet');
	assertStatesReadCap(readBullet, 'the read_artboard bullet');
	assertStatesReadCap(
		lines.find(
			(line) => line.startsWith('1. ') && line.includes('`read_artboard({ artboardId, offset'),
		),
		'Edit an artboard step 1',
	);
	assertStatesReadCap(
		readRepoFile('docs/limits.md')
			.split('\n')
			.find((line) => line.startsWith('- **Reads:**')),
		'the docs/limits.md Reads line',
	);
});

test('the edit_artboard bullet and docs/limits.md state the edit cap', () => {
	const editBullet = skill.split('\n').find((line) => line.startsWith('- `edit_artboard('));
	assert.ok(editBullet, 'edit_artboard bullet');
	const args = /^- `edit_artboard\(\{ ([^}]*) \}\)`/.exec(editBullet)?.[1] ?? '';
	assert.deepEqual(args.split(', '), ['artboardId', 'baseHash', 'edits', 'resolve', 'pageId']);
	assert.ok(editBullet.includes(`1 to ${MAX_PATCH_EDITS} `), 'the bullet states MAX_PATCH_EDITS');
	const limitsLine = readRepoFile('docs/limits.md')
		.split('\n')
		.find((line) => line.startsWith('- **Edits:**'));
	assert.ok(limitsLine?.includes(`at most ${MAX_PATCH_EDITS} edits`), 'the limits Edits line');
});

test('the set_artboard bullet lists every set_artboard argument but rootPath', () => {
	const setBullet = skill.split('\n').find((line) => line.startsWith('- `set_artboard('));
	assert.ok(setBullet, 'set_artboard bullet');
	const args = /^- `set_artboard\(\{ ([^}]*) \}\)`/.exec(setBullet)?.[1] ?? '';
	assert.deepEqual(
		args.split(', ').sort(),
		Object.keys(artboardToolInputSchemas.set_artboard.shape)
			.filter((key) => key !== 'rootPath')
			.sort(),
	);
});

test('the skill states the frame sandbox the panel uses', () => {
	const sandbox = /sandbox="[^"]*"/.exec(readRepoFile('src/webview/Frame.svelte'))?.[0];
	assert.ok(sandbox);
	assert.ok(skill.includes(sandbox), `skill must state ${sandbox}`);
});

test('each Tools bullet lists pageId exactly when its tool takes pageId', () => {
	const schemas: Record<string, { shape: object }> = {
		...artboardToolInputSchemas,
		...commentToolInputSchemas,
		...pageToolInputSchemas,
		...guideToolInputSchemas,
	};
	const tools = skill.slice(skill.indexOf('## Tools'), skill.indexOf('## Writing artboard HTML'));
	const bullets = [...tools.matchAll(/^- `([a-z_]+)\(([^`]*)\)`/gm)];
	assert.equal(bullets.length, DOCUMENTED_TOOLS.size);
	for (const [, name = '', args = ''] of bullets) {
		assert.equal(/\bpageId\b/.test(args), 'pageId' in (schemas[name]?.shape ?? {}), name);
	}
});

test('the handoff prompt checks the page before it exports, with that pageId', async () => {
	await withClient(async (client) => {
		const text = await promptText(client, 'handoff');
		const check = text.indexOf('`list_artboards()`');
		const exportCall = text.indexOf('`export_artboard({ pageId })`');
		assert.ok(check >= 0 && exportCall > check);
	});
});

test('the skill never names the old artboards folder', () => {
	// `.vibeboard/artboards` is the tombstone file now; with a slash it reads as a folder to edit.
	assert.ok(!skill.includes('.vibeboard/artboards/'));
});

// The real server over an in-memory link (rule 09: never hand-built JSON-RPC).
const withClient = async (run: (client: Client) => Promise<void>): Promise<void> => {
	// The pack outDir: dist/mcp.js runs with __dirname = <extension>/dist.
	const server = createVibeboardMcpServer(join(process.cwd(), 'dist'));
	const client = new Client({ name: 'vibeboard-skill-test', version: '0.0.0' });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
	try {
		await run(client);
	} finally {
		await client.close();
		await server.close();
	}
};

test('the server advertises the skill body as MCP instructions, essentials first', async () => {
	await withClient(async (client) => {
		const instructions = client.getInstructions() ?? '';
		// No frontmatter and no Cursor-only managed-file note.
		// Codex 0.174.0 lists a deferred MCP server by this first line, cut at 250 characters (read
		// from a Codex rollout 2026-12-07); length counts UTF-16 units, equal to characters while
		// the line is ASCII.
		const firstLine = instructions.split(/\r?\n/)[0] ?? '';
		assert.ok(firstLine.startsWith('# vibeboard'), 'instructions start at the skill heading');
		assert.ok(firstLine.length <= 250, `first line is ${firstLine.length} units`);
		for (const word of ['vibeboard', 'design', 'canvas', 'frame', 'page', 'version']) {
			assert.match(firstLine, new RegExp(`\\b${word}s?\\b`, 'i'), `first line names ${word}`);
		}
		// Some clients cut long instructions: the essentials must survive the smallest measured cut.
		const essentialsEnd = instructions.indexOf('The sections below give every tool');
		assert.ok(
			essentialsEnd > 0 && essentialsEnd <= ESSENTIALS_MAX_UNITS,
			`essentials end at ${essentialsEnd}`,
		);
		assert.ok(instructions.includes('`DISK_ERROR`'), 'the full skill follows the essentials');
		assert.ok(instructions.endsWith('\nEnd of guide.'), 'the guide ends with its end marker');
	});
});

test('the trigger words open the instructions', async () => {
	await withClient(async (client) => {
		const instructions = client.getInstructions() ?? '';
		const afterHeading = instructions.slice(instructions.indexOf('\n') + 1);
		const opening = afterHeading.slice(0, TRIGGER_WINDOW_UNITS);
		for (const word of TRIGGER_WORDS) {
			assert.match(opening, new RegExp(`\\b${word}\\b`, 'i'), `the opening lacks "${word}"`);
		}
	});
});

// Every prompt test first asserts a non-empty list: a server with no prompts must not pass.
const listPromptNames = async (client: Client): Promise<string[]> => {
	const { prompts } = await client.listPrompts();
	assert.ok(prompts.length > 0, 'the server lists no prompts');
	return prompts.map((prompt) => prompt.name);
};

const promptText = async (client: Client, name: string): Promise<string> => {
	const { messages } = await client.getPrompt({ name });
	assert.equal(messages.length, 1, `prompt ${name} returns one message`);
	const [message] = messages;
	assert.equal(message?.role, 'user');
	assert.equal(message?.content.type, 'text');
	return message?.content.type === 'text' ? message.content.text : '';
};

test('every registered prompt is named in the skill', async () => {
	await withClient(async (client) => {
		for (const name of await listPromptNames(client)) {
			assert.ok(skill.includes(`\`${name}\``), `skill does not mention prompt \`${name}\``);
		}
	});
});

test('prompt text names only real tools', async () => {
	await withClient(async (client) => {
		for (const name of await listPromptNames(client)) {
			const words = (await promptText(client, name)).match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
			assert.ok(words.length > 0, `prompt ${name} names no tool`);
			for (const word of words) {
				assert.ok(DOCUMENTED_TOOLS.has(word), `prompt ${name} mentions unknown tool \`${word}\``);
			}
		}
	});
});

// ponytail: a length guard, not a duplication check. A prompt that needs more raises the cap in
// the same change, with the reason.
const MAX_PROMPT_TEXT_UNITS = 600;

test('each prompt stays short', async () => {
	await withClient(async (client) => {
		for (const name of await listPromptNames(client)) {
			const { length } = await promptText(client, name);
			assert.ok(length <= MAX_PROMPT_TEXT_UNITS, `prompt ${name} is ${length} units`);
		}
	});
});

const toolBody = (result: CallToolResult): unknown => {
	assert.notEqual(result.isError, true, 'tool call failed');
	const [block] = result.content;
	assert.ok(block?.type === 'text');
	const body: unknown = JSON.parse(block.text);
	assert.ok(body !== null && typeof body === 'object', 'tool result body is not an object');
	return body;
};

const keysDeep = (value: unknown, keys = new Set<string>()): Set<string> => {
	if (value !== null && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) {
			keys.add(key);
			keysDeep(child, keys);
		}
	}
	return keys;
};

test('the handoff prompt names only fields the list and export results carry', async () => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard-prompt-'));
	const previousRoot = process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
	process.env[VIBEBOARD_WORKSPACE_ROOT_ENV] = workspaceRoot;
	try {
		await withClient(async (client) => {
			await client.callTool({
				name: SET_ARTBOARD_TOOL,
				arguments: { artboardId: 'hero', html: '<p>hero</p>' },
			});
			const exported = toolBody(
				await client.callTool({ name: EXPORT_ARTBOARD_TOOL, arguments: {} }),
			);
			const listed = toolBody(await client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} }));
			// The prompt may also name the two tools' args (pageId).
			const resultKeys = keysDeep([listed, exported]);
			for (const tool of [LIST_ARTBOARDS_TOOL, EXPORT_ARTBOARD_TOOL] as const) {
				for (const arg of Object.keys(artboardToolInputSchemas[tool].shape)) {
					resultKeys.add(arg);
				}
			}
			const text = await promptText(client, 'handoff');
			// camelCase anywhere, bare backticked words and path placeholders (`<lastExport.exportId>`).
			const fields = [
				...(text.match(/\b[a-z]+[A-Z][A-Za-z]*\b/g) ?? []),
				...[...text.matchAll(/`([a-z]+)`/g)].map((match) => match[1] ?? ''),
				...[...text.matchAll(/<([A-Za-z.]+)>/g)].flatMap((match) => (match[1] ?? '').split('.')),
			];
			assert.ok(fields.length > 0, 'the handoff prompt names no result field');
			for (const field of fields) {
				assert.ok(resultKeys.has(field), `no tool result carries \`${field}\``);
			}
		});
	} finally {
		if (previousRoot === undefined) {
			delete process.env[VIBEBOARD_WORKSPACE_ROOT_ENV];
		} else {
			process.env[VIBEBOARD_WORKSPACE_ROOT_ENV] = previousRoot;
		}
		await rm(workspaceRoot, { recursive: true, force: true });
	}
});
