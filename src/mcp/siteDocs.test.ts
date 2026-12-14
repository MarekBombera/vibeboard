import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { test } from 'vite-plus/test';

import { MAX_ASSET_MB, MAX_FRAME_ASSETS, MAX_PATCH_EDITS } from '../disk/layout';
import { MAX_READ_TEXT } from '../disk/readSlice';
import { artboardToolInputSchemas } from './artboardTools';
import { commentToolInputSchemas } from './commentTools';
import { guideToolInputSchemas } from './guideTool';
import { pageToolInputSchemas } from './pageTools';

// Drift guard for the website docs (docs/site/, published at getvibeboard.dev/docs/): a tool,
// command, limit or version change that lands without its page fails here. AGENTS.md covers the
// prose a test cannot see. The site fetches these pages at build time, so they also keep the
// site's rules: images from media/ only, no raw HTML that a strict CSP would block.

const SITE_DOCS = 'docs/site';

const readRepoFile = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8');

const readPage = (page: string): string => readRepoFile(`${SITE_DOCS}/${page}`);

const sitePages = readdirSync(join(process.cwd(), SITE_DOCS), { recursive: true, encoding: 'utf8' })
	.filter((name) => name.endsWith('.md'))
	.map((name) => name.replaceAll('\\', '/'))
	.sort();

// The body of one `## heading` section, up to the next `## `.
const section = (markdown: string, heading: string): string => {
	const start = markdown.indexOf(`\n## ${heading}\n`);
	assert.ok(start >= 0, `missing section ## ${heading}`);
	const end = markdown.indexOf('\n## ', start + 1);
	return markdown.slice(start, end < 0 ? undefined : end);
};

type ContributedCommand = { command: string; title: string; category?: string };
type PaletteEntry = { command: string; when?: string };

const manifest = JSON.parse(readRepoFile('package.json')) as {
	version: string;
	engines: { vscode: string };
	contributes: {
		commands: ContributedCommand[];
		menus: { commandPalette: PaletteEntry[] };
	};
};

const paletteWhen = new Map(
	manifest.contributes.menus.commandPalette.map((entry) => [entry.command, entry.when ?? '']),
);

const paletteCommands = manifest.contributes.commands.filter(
	(command) => paletteWhen.get(command.command) !== 'false',
);

const isPanelAction = (command: ContributedCommand): boolean =>
	(paletteWhen.get(command.command) ?? '').includes('activeWebviewPanelId');

const DOCUMENTED_TOOLS = new Set([
	...Object.keys(artboardToolInputSchemas),
	...Object.keys(commentToolInputSchemas),
	...Object.keys(pageToolInputSchemas),
	...Object.keys(guideToolInputSchemas),
]);

test('the MCP tools page names every registered tool and only those', () => {
	const page = readPage('reference/mcp-tools.md');
	for (const name of DOCUMENTED_TOOLS) {
		assert.ok(page.includes(`\`${name}\``), `reference/mcp-tools.md lacks \`${name}\``);
	}
	for (const [, word] of page.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
		assert.ok(DOCUMENTED_TOOLS.has(word ?? ''), `reference/mcp-tools.md names unknown \`${word}\``);
	}
});

test('the MCP tools page states the tool count', () => {
	const page = readPage('reference/mcp-tools.md');
	const counts = [...page.matchAll(/offers (\d+) tools/g)].map((match) => Number(match[1]));
	assert.ok(counts.length >= 1, 'reference/mcp-tools.md states no "offers N tools" count');
	for (const count of counts) {
		assert.equal(count, DOCUMENTED_TOOLS.size);
	}
});

test('the commands page lists every palette command, panel actions on their own', () => {
	const page = readPage('reference/commands.md');
	const commands = section(page, 'Commands');
	const panelActions = section(page, 'Panel actions');
	for (const command of paletteCommands) {
		if (isPanelAction(command)) {
			assert.ok(
				panelActions.includes(`\n- **${command.title}**`),
				`Panel actions lacks **${command.title}**`,
			);
		} else {
			const label = `**${command.category}: ${command.title}**`;
			assert.ok(commands.includes(label), `Commands lacks ${label}`);
		}
	}
});

test('every command on the commands page is a contributed palette command', () => {
	const page = readPage('reference/commands.md');
	const labels = new Set(
		paletteCommands
			.filter((command) => !isPanelAction(command))
			.map((command) => `${command.category}: ${command.title}`),
	);
	// The first cell of each table row, whatever its category.
	for (const [, label] of section(page, 'Commands').matchAll(/^\| \*\*([^*]+)\*\*/gm)) {
		assert.ok(labels.has(label ?? ''), `Commands lists unknown **${label}**`);
	}
	const titles = new Set(paletteCommands.filter(isPanelAction).map((command) => command.title));
	for (const [, title] of section(page, 'Panel actions').matchAll(/^- \*\*([^*]+)\*\*/gm)) {
		assert.ok(titles.has(title ?? ''), `Panel actions lists unknown **${title}**`);
	}
});

test('the limits page states the asset, read and edit caps', () => {
	const page = readPage('reference/limits.md');
	for (const phrase of [
		`over ${MAX_ASSET_MB} MB`,
		`${MAX_FRAME_ASSETS} different asset files`,
		`at most ${MAX_READ_TEXT} UTF-16 units`,
		`at most ${MAX_PATCH_EDITS} edits`,
	]) {
		assert.ok(page.includes(phrase), `reference/limits.md lacks "${phrase}"`);
	}
});

test('the install page names the current .vsix and VS Code version', () => {
	const page = readPage('getting-started/install.md');
	const packageFile = `vibeboard-${manifest.version}.vsix`;
	const named = page.match(/vibeboard-[\w.-]+\.vsix/g) ?? [];
	assert.ok(named.length > 0, 'getting-started/install.md names no .vsix file');
	for (const name of named) {
		assert.equal(name, packageFile);
	}
	const vscodeVersion = manifest.engines.vscode.replace(/^\^/, '');
	for (const [, version] of page.matchAll(/VS Code (\d+\.\d+\.\d+)/g)) {
		assert.equal(version, vscodeVersion);
	}
	assert.ok(page.includes(`VS Code ${vscodeVersion}`), `install.md lacks VS Code ${vscodeVersion}`);
});

// Markup the site must never ship (its rules: same origin, CSP-ready), outside code: any raw HTML
// tag or comment, any link reference definition (a reference-style image or link hides its target
// from these checks), and script or data links. Every `![` must also be a plain image link, so one
// the regex can't parse (brackets in its alt) fails too. The site's fetch checks the same.
const UNSAFE_MARKUP = [/<[a-z!/]/i, /^ {0,3}\[[^\]]+\]:/m, /\]\(\s*(?:javascript|data|vbscript):/i];

test('site pages link only images in media/ and carry no raw HTML', () => {
	for (const page of sitePages) {
		const markdown = readPage(page);
		// Code shows markup as text; escaped backticks render literally, so they don't open code.
		const prose = markdown
			.replace(/```[\s\S]*?```/g, '')
			.replace(/\\`/g, '')
			.replace(/`[^`\n]*`/g, '');
		const imageLinks = [...prose.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)];
		assert.equal(
			(prose.match(/!\[/g) ?? []).length,
			imageLinks.length,
			`${page}: an image is not a plain link`,
		);
		for (const [, target] of imageLinks) {
			const link = target ?? '';
			assert.ok(!/^(?:[a-z]+:|\/\/)/i.test(link), `${page}: image ${link} is not relative`);
			// posix: the check compares forward-slash paths on every OS.
			const resolved = posix.join(SITE_DOCS, posix.dirname(page), link);
			assert.ok(resolved.startsWith('media/'), `${page}: image ${link} is outside media/`);
			assert.ok(existsSync(join(process.cwd(), resolved)), `${page}: image ${link} is missing`);
		}
		for (const pattern of UNSAFE_MARKUP) {
			assert.ok(!pattern.test(prose), `${page}: ${pattern} is not allowed outside code`);
		}
	}
});
