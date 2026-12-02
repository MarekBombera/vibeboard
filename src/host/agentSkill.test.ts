import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';
import type * as vscode from 'vscode';

import { fake } from '../testing/fake';
import { syncAgentSkill } from './agentSkill';

// hostFs (logDiskError) imports vscode at runtime; the sync itself uses only node:fs.
vi.mock('vscode', () => ({}));

const tempDirs: string[] = [];

afterEach(async () => {
	await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const makeTemp = async (): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), 'vibeboard-skill-'));
	tempDirs.push(dir);
	return dir;
};

const setup = async () => {
	const extensionRoot = await makeTemp();
	const home = await makeTemp();
	await mkdir(join(extensionRoot, 'skills', 'vibeboard'), { recursive: true });
	await writeFile(join(extensionRoot, 'skills', 'vibeboard', 'SKILL.md'), '# skill\n');
	const lines: string[] = [];
	const args = {
		extensionUri: fake<vscode.Uri>({ fsPath: extensionRoot }),
		outputChannel: fake<vscode.OutputChannel>({ appendLine: (line: string) => lines.push(line) }),
		home,
	};
	return { home, lines, args };
};

const installedDir = (home: string): string => join(home, '.cursor', 'skills', 'vibeboard');

test('copies the skill once, rewrites nothing when equal, and leaves no temp file', async () => {
	const { home, lines, args } = await setup();
	await Promise.all([syncAgentSkill(args), syncAgentSkill(args)]);
	const installed = join(installedDir(home), 'SKILL.md');
	assert.equal(await readFile(installed, 'utf8'), '# skill\n');
	assert.deepEqual(await readdir(installedDir(home)), ['SKILL.md']);
	const { mtimeMs } = await stat(installed);
	await syncAgentSkill(args);
	assert.equal((await stat(installed)).mtimeMs, mtimeMs);
	assert.deepEqual(lines, []);
});

test('a symlinked skill folder is left alone', async () => {
	const { home, lines, args } = await setup();
	const elsewhere = await makeTemp();
	await mkdir(join(home, '.cursor', 'skills'), { recursive: true });
	await symlink(elsewhere, installedDir(home));
	await syncAgentSkill(args);
	assert.deepEqual(await readdir(elsewhere), []);
	assert.deepEqual(lines, [
		'agentSkill.sync: ~/.cursor/skills/vibeboard (or its SKILL.md) is a symlink; leaving it unchanged.',
	]);
});

test('a symlinked SKILL.md is left alone', async () => {
	const { home, lines, args } = await setup();
	const elsewhere = await makeTemp();
	const ownSkill = join(elsewhere, 'SKILL.md');
	await writeFile(ownSkill, '# mine\n');
	await mkdir(installedDir(home), { recursive: true });
	await symlink(ownSkill, join(installedDir(home), 'SKILL.md'));
	await syncAgentSkill(args);
	assert.equal(await readFile(ownSkill, 'utf8'), '# mine\n');
	assert.deepEqual(lines, [
		'agentSkill.sync: ~/.cursor/skills/vibeboard (or its SKILL.md) is a symlink; leaving it unchanged.',
	]);
});
