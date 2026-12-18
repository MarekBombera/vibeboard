import { readFile, realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import * as z from 'zod/mini';

import { isErrno } from '../disk/errors';
import { isJsonRecord } from '../disk/parse';
import { type DesignSkill, DESIGN_SKILLS } from '../webview/sidebar/designSkills';
import { AGENT_SPECS, CONNECT_AGENTS, readFailureReason } from './agentConnect';
import { projectKey } from './agentEntries';

type Log = (line: string) => void;

/** Where an agent keeps a project's skills, each under `<dir>/skills/<id>/SKILL.md`. */
const PROJECT_AGENT_DIRS = [
	'.agents',
	'.claude',
	'.cursor',
	'.codex',
	'.gemini',
	'.github',
	'.qwen',
	'.opencode',
	'.grok',
] as const;

// Loose, as Claude Code adds fields; each entry parses on its own, so a bad one drops only itself.
const pluginEntrySchema = z.object({ scope: z.string(), projectPath: z.optional(z.string()) });

const pluginNameOf = ({ id, claudePlugin = id }: DesignSkill): string => claudePlugin;

// Any failure reads as "not there"; only one that is not plain absence is logged.
const isFile = async ({
	filePath,
	what,
	log,
}: {
	filePath: string;
	what: string;
	log: Log;
}): Promise<boolean> => {
	try {
		return (await stat(filePath)).isFile();
	} catch (error: unknown) {
		if (!isErrno(error, 'ENOENT') && !isErrno(error, 'ENOTDIR')) {
			log(`designSkills.read: ${what} could not be read (${readFailureReason(error)}).`);
		}
		return false;
	}
};

const folderKey = async (folder: string): Promise<string> =>
	projectKey(await realpath(folder).catch(() => folder));

const PLUGIN_LIST = 'the Claude Code plugin list';

/** The design skills' Claude Code plugins installed for the user or for this folder, by name. */
const claudePlugins = async ({
	claudeDir,
	folder,
	log,
}: {
	claudeDir: string;
	folder: string;
	log: Log;
}): Promise<Set<string>> => {
	const filePath = path.join(claudeDir, 'plugins', 'installed_plugins.json');
	const names = new Set<string>();
	if (!(await isFile({ filePath, what: PLUGIN_LIST, log }))) {
		return names;
	}
	let plugins: unknown;
	try {
		const root: unknown = JSON.parse(await readFile(filePath, 'utf8'));
		plugins = isJsonRecord(root) ? root.plugins : undefined;
	} catch (error: unknown) {
		// The reason only: a parse message quotes the file.
		log(`designSkills.read: ${PLUGIN_LIST} could not be read (${readFailureReason(error)}).`);
		return names;
	}
	if (!isJsonRecord(plugins)) {
		log(`designSkills.read: ${PLUGIN_LIST} has no plugins.`);
		return names;
	}
	const wanted = await folderKey(folder);
	const isForFolder = async (raw: unknown): Promise<boolean> => {
		const entry = pluginEntrySchema.safeParse(raw);
		if (!entry.success) {
			return false;
		}
		const { scope, projectPath } = entry.data;
		return (
			scope === 'user' || (projectPath !== undefined && (await folderKey(projectPath)) === wanted)
		);
	};
	// Only these names: another plugin's projectPath may sit on a drive that hangs, on every focus.
	const known = new Set(DESIGN_SKILLS.map(pluginNameOf));
	await Promise.all(
		Object.entries(plugins).map(async ([key, entries]) => {
			const name = key.slice(0, Math.max(0, key.lastIndexOf('@')));
			if (!known.has(name)) {
				return;
			}
			const matches = await Promise.all(Array.isArray(entries) ? entries.map(isForFolder) : []);
			if (matches.includes(true)) {
				names.add(name);
			}
		}),
	);
	return names;
};

/**
 * Ids of the design skills installed for this folder or this user, in `DESIGN_SKILLS` order. Never
 * rejects: what cannot be read counts as not installed, so Install stays on offer.
 * ponytail: reads as not installed: a skill only in another agent's folder, a Cursor or Codex
 * plugin, an editor extension, a skill in a parent of the folder, a folder set by an env variable
 * the editor does not see. Reads as installed: a disabled Claude plugin, an unrelated plugin of the
 * same name, Interfaces from `better-ui` alone. Upgrade path: add the folder, or list every folder.
 */
export const installedDesignSkills = async ({
	folder,
	home,
	env,
	log: logLine,
}: {
	folder: string;
	home: string;
	env: NodeJS.Dict<string>;
	log: Log;
}): Promise<string[]> => {
	// One unreadable folder fails once per skill: say it once per call.
	const logged = new Set<string>();
	const log: Log = (line) => {
		if (!logged.has(line)) {
			logged.add(line);
			logLine(line);
		}
	};
	const claudeDir = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
	// Claude Code keeps its config file beside its folder, every other agent inside it.
	const agentDirs = await Promise.all(
		CONNECT_AGENTS.filter((agent) => agent !== 'claude').map(async (agent) =>
			path.dirname(
				await AGENT_SPECS[agent].configPath({ env, home, exists: () => Promise.resolve(true) }),
			),
		),
	);
	const dirs = [
		...PROJECT_AGENT_DIRS.map((dir) => path.join(folder, dir)),
		path.join(home, '.agents'),
		path.join(home, '.cursor'),
		claudeDir,
		...agentDirs,
	];
	const plugins = await claudePlugins({ claudeDir, folder, log });
	const isInstalled = async (skill: DesignSkill): Promise<boolean> => {
		if (plugins.has(pluginNameOf(skill))) {
			return true;
		}
		const found = await Promise.all(
			dirs.map((dir) =>
				isFile({
					filePath: path.join(dir, 'skills', skill.id, 'SKILL.md'),
					what: `a skills folder in ${path.basename(dir)}`,
					log,
				}),
			),
		);
		return found.includes(true);
	};
	const installed = await Promise.all(DESIGN_SKILLS.map(isInstalled));
	return DESIGN_SKILLS.filter((_, index) => installed[index]).map(({ id }) => id);
};
