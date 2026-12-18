import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vite-plus/test';

const resolved = vi.hoisted(() => [] as string[]);
vi.mock('node:fs/promises', async (importOriginal) => {
	const original = await importOriginal<typeof import('node:fs/promises')>();
	return {
		...original,
		realpath: (filePath: string) => {
			resolved.push(filePath);
			return original.realpath(filePath);
		},
	};
});

const { installedDesignSkills } = await import('./designSkillStatus');

let root = '';
let folder = '';
let home = '';
let logs: string[] = [];

beforeEach(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'vb-skills-'));
	folder = path.join(root, 'project');
	home = path.join(root, 'home');
	logs = [];
	resolved.length = 0;
	await mkdir(folder);
	await mkdir(home);
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

const detect = (env: NodeJS.Dict<string> = {}): Promise<string[]> =>
	installedDesignSkills({
		folder,
		home,
		env,
		log: (line) => {
			logs.push(line);
		},
	});

const addSkill = async (agentDir: string, id: string): Promise<string> => {
	const skillDir = path.join(agentDir, 'skills', id);
	await mkdir(skillDir, { recursive: true });
	await writeFile(path.join(skillDir, 'SKILL.md'), '---\n');
	return skillDir;
};

const writePlugins = async (claudeDir: string, text: string): Promise<void> => {
	await mkdir(path.join(claudeDir, 'plugins'), { recursive: true });
	await writeFile(path.join(claudeDir, 'plugins', 'installed_plugins.json'), text);
};

// The shape Claude Code writes, extra keys included.
const pluginList = (plugins: Record<string, unknown>): string =>
	JSON.stringify({ version: 2, plugins });

const pluginEntry = (fields: Record<string, unknown>): Record<string, unknown> => ({
	installPath: '/cache/x/1.0.0',
	version: '1.0.0',
	installedAt: '2026-12-18T10:00:00.000Z',
	lastUpdated: '2026-12-18T10:00:00.000Z',
	gitCommitSha: 'abc',
	entryDeclarations: { strict: true },
	...fields,
});

test('nothing installed: no ids and no log line', async () => {
	assert.deepEqual(await detect(), []);
	assert.deepEqual(logs, []);
});

test('a project skill and a user skill, in list order', async () => {
	await addSkill(path.join(home, '.agents'), 'hallmark');
	await addSkill(path.join(folder, '.cursor'), 'impeccable');
	assert.deepEqual(await detect(), ['impeccable', 'hallmark']);
});

test('a linked folder counts; a dangling link and a folder without SKILL.md do not', async () => {
	const skills = path.join(folder, '.claude', 'skills');
	await mkdir(path.join(skills, 'better-ui'), { recursive: true });
	const real = await addSkill(path.join(root, 'elsewhere'), 'hallmark');
	await symlink(real, path.join(skills, 'hallmark'), 'dir');
	await symlink(path.join(root, 'gone'), path.join(skills, 'impeccable'), 'dir');
	assert.deepEqual(await detect(), ['hallmark']);
	assert.deepEqual(logs, []);
});

test('CLAUDE_CONFIG_DIR replaces ~/.claude; an empty value does not', async () => {
	const moved = path.join(root, 'claude');
	await addSkill(moved, 'hallmark');
	await writePlugins(moved, pluginList({ 'emil@x': [pluginEntry({ scope: 'user' })] }));
	await addSkill(path.join(home, '.claude'), 'impeccable');
	assert.deepEqual(await detect({ CLAUDE_CONFIG_DIR: moved }), ['hallmark', 'emil-design-eng']);
	assert.deepEqual(await detect({ CLAUDE_CONFIG_DIR: '' }), ['impeccable']);
});

test("another agent's folder comes from its spec: CODEX_HOME", async () => {
	const codex = path.join(root, 'codex');
	await addSkill(codex, 'frontend-design');
	assert.deepEqual(await detect({ CODEX_HOME: codex }), ['frontend-design']);
});

test('a Claude plugin counts by its own name, for the user or for this folder only', async () => {
	const linked = path.join(root, 'linked');
	await symlink(folder, linked, 'dir');
	await writePlugins(
		path.join(home, '.claude'),
		pluginList({
			'interfaces@interfaces': [pluginEntry({ scope: 'user' })],
			'taste-skill@taste-skill': [pluginEntry({ scope: 'project', projectPath: linked })],
			'hallmark@hallmark': [pluginEntry({ scope: 'project', projectPath: root })],
		}),
	);
	assert.deepEqual(await detect(), ['design-taste-frontend', 'better-ui']);
});

test('a plugin matches by the name before the last @; a key without a name never does', async () => {
	await writePlugins(
		path.join(home, '.claude'),
		pluginList({
			'hallmark@acme@x': [pluginEntry({ scope: 'user' })],
			hallmarks: [pluginEntry({ scope: 'user' })],
			'@x': [pluginEntry({ scope: 'user' })],
		}),
	);
	assert.deepEqual(await detect(), []);
});

test("another plugin's project path is never resolved: it may be on a drive that hangs", async () => {
	await writePlugins(
		path.join(home, '.claude'),
		pluginList({ 'unrelated@x': [pluginEntry({ scope: 'project', projectPath: '/other' })] }),
	);
	assert.deepEqual(await detect(), []);
	assert.ok(!resolved.includes('/other'));
});

test('a malformed plugin entry drops only itself', async () => {
	await writePlugins(
		path.join(home, '.claude'),
		pluginList({
			'hallmark@x': 'nope',
			'emil@x': [null, { projectPath: 7 }],
			'impeccable@x': [{ scope: 3 }, pluginEntry({ scope: 'user' })],
		}),
	);
	assert.deepEqual(await detect(), ['impeccable']);
});

test.each(['{ "plugins"', '[]', '{"version":2}'])(
	'a plugin list that is %s logs one line without its content, and skills still count',
	async (text) => {
		await writePlugins(path.join(home, '.claude'), text);
		await addSkill(path.join(folder, '.agents'), 'impeccable');
		assert.deepEqual(await detect(), ['impeccable']);
		assert.equal(logs.length, 1);
		assert.ok(logs[0]?.startsWith('designSkills.read: the Claude Code plugin list'));
		assert.ok(!logs[0]?.includes('version'));
	},
);

test.each([
	'.agents',
	'.claude',
	'.cursor',
	'.codex',
	'.gemini',
	'.github',
	'.qwen',
	'.opencode',
	'.grok',
])('a project skill under %s counts', async (dir) => {
	await addSkill(path.join(folder, dir), 'hallmark');
	assert.deepEqual(await detect(), ['hallmark']);
});

test('a user skill under ~/.cursor counts', async () => {
	await addSkill(path.join(home, '.cursor'), 'hallmark');
	assert.deepEqual(await detect(), ['hallmark']);
});

test('only regular files count: a folder named SKILL.md or installed_plugins.json is skipped', async () => {
	await mkdir(path.join(folder, '.agents', 'skills', 'hallmark', 'SKILL.md'), { recursive: true });
	await mkdir(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), {
		recursive: true,
	});
	assert.deepEqual(await detect(), []);
	assert.deepEqual(logs, []);
});

test('one unreadable skills folder logs one line that names its agent folder', async () => {
	const agentDir = path.join(folder, '.claude');
	await mkdir(agentDir);
	const loop = path.join(agentDir, 'skills');
	await symlink(loop, loop);
	assert.deepEqual(await detect(), []);
	assert.deepEqual(logs, [
		'designSkills.read: a skills folder in .claude could not be read (ELOOP).',
	]);
});

test('an unreadable plugin list is named in the log', async () => {
	const claudeDir = path.join(home, '.claude');
	await mkdir(claudeDir);
	const loop = path.join(claudeDir, 'plugins');
	await symlink(loop, loop);
	assert.deepEqual(await detect(), []);
	assert.deepEqual(logs, [
		'designSkills.read: the Claude Code plugin list could not be read (ELOOP).',
	]);
});

test('an error other than absence is logged and counts as not installed', async () => {
	const skills = path.join(folder, '.claude', 'skills');
	await mkdir(skills, { recursive: true });
	const loop = path.join(skills, 'impeccable');
	await symlink(loop, loop);
	assert.deepEqual(await detect(), []);
	assert.equal(logs.length, 1);
	assert.ok(logs[0]?.includes('ELOOP'));
});
