// Node-free, DOM-free: the sidebar bundle and the host both value-import it (13q-D2).

export type DesignSkill = {
	/** The folder it installs into (its SKILL.md `name`): the host finds an install by it. */
	id: string;
	name: string;
	summary: string;
	creators: readonly string[];
	maintainers: readonly string[];
	githubUrl: string;
	license: string;
	installCommand: string;
	/** Its Claude Code plugin's name, when that is not the id. */
	claudePlugin?: string;
};

// The credit names are what each repo says about itself; keep them verbatim (13q).
// ponytail: install commands are unpinned `npx` runs, and the user reviews each before pressing
// Enter. Upgrade path: pin versions in `installCommand`.
export const DESIGN_SKILLS: readonly DesignSkill[] = [
	{
		id: 'impeccable',
		name: 'Impeccable',
		summary: 'Design vocabulary and review for your agent: polish, critique and audit a design.',
		creators: ['Paul Bakaus'],
		maintainers: ['Paul Bakaus'],
		githubUrl: 'https://github.com/pbakaus/impeccable',
		license: 'Apache-2.0',
		installCommand: 'npx impeccable install',
	},
	{
		id: 'frontend-design',
		name: 'Frontend Design',
		summary:
			'Distinctive, intentional visual design: aesthetic direction, typography, no templated defaults.',
		creators: ['Anthropic'],
		maintainers: ['Anthropic'],
		githubUrl: 'https://github.com/anthropics/skills/tree/main/skills/frontend-design',
		license: 'Apache-2.0',
		installCommand: 'npx skills add anthropics/skills --skill frontend-design',
	},
	{
		id: 'web-design-guidelines',
		name: 'Web Design Guidelines',
		summary:
			'Reviews UI against the Web Interface Guidelines: accessibility, interaction and polish.',
		creators: ['Vercel'],
		maintainers: ['Vercel'],
		githubUrl: 'https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines',
		license: 'MIT',
		installCommand: 'npx skills add vercel-labs/agent-skills --skill web-design-guidelines',
	},
	{
		id: 'design-taste-frontend',
		name: 'Taste',
		summary:
			'Original websites, landing pages and dashboards, with art direction from your brief. Adds its own check when Claude Code stops.',
		creators: ['Leonxlnx'],
		maintainers: ['Leonxlnx'],
		githubUrl: 'https://github.com/Leonxlnx/taste-skill',
		license: 'MIT',
		installCommand: 'npx skills add Leonxlnx/taste-skill --skill design-taste-frontend',
		claudePlugin: 'taste-skill',
	},
	{
		id: 'hallmark',
		name: 'Hallmark',
		summary:
			'New pages that look designed, not generated. Also redesigns or audits a page you name.',
		creators: ['Nutlope', 'Together AI'],
		maintainers: ['Nutlope', 'Together AI'],
		githubUrl: 'https://github.com/Nutlope/hallmark',
		license: 'MIT',
		installCommand: 'npx skills add Nutlope/hallmark --skill hallmark',
	},
	{
		id: 'emil-design-eng',
		name: 'Emil Design Engineering',
		summary: 'Polish and motion: easing, timing, press and hover states, and the small details.',
		creators: ['Emil Kowalski'],
		maintainers: ['Emil Kowalski'],
		githubUrl: 'https://github.com/emilkowalski/skills',
		license: 'MIT',
		installCommand: 'npx skills add emilkowalski/skills --skill emil-design-eng',
		claudePlugin: 'emil',
	},
	// One row for a set of four; `better-ui` stands for it when the host looks for an install.
	{
		id: 'better-ui',
		name: 'Interfaces',
		summary:
			'Exact values and checks for typography, color, layout and UI polish. Installs four skills.',
		creators: ['Jakub Krehel'],
		maintainers: ['Jakub Krehel'],
		githubUrl: 'https://github.com/jakubkrehel/skills',
		license: 'MIT',
		installCommand:
			'npx skills add jakubkrehel/skills --skill better-ui better-typography better-colors better-layout',
		claudePlugin: 'interfaces',
	},
];

/** Own entries only: `__proto__` or `toString` finds nothing. */
export const designSkillById = (id: string): DesignSkill | undefined =>
	DESIGN_SKILLS.find((skill) => skill.id === id);

/** The one credit text; no trailing period, each consumer adds its own punctuation. */
export const creditLine = (skill: DesignSkill): string => {
	const creators = skill.creators.join(', ');
	const same =
		skill.creators.length === skill.maintainers.length &&
		skill.creators.every((name, index) => name === skill.maintainers[index]);
	return same
		? `Created and maintained by ${creators}`
		: `Created by ${creators}; maintained by ${skill.maintainers.join(', ')}`;
};

export const githubText = (skill: DesignSkill): string =>
	skill.githubUrl.replace(/^https:\/\//, '');
