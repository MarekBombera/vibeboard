import * as z from 'zod/mini';

// Node-free: the sidebar bundle and the host both value-import it. Every object is strict: one
// unknown key, or one bad row, rejects the whole message (the sidebar keeps its last state).

const agentKey = z.string().check(z.minLength(1), z.maxLength(32));

const skillId = z.string().check(z.minLength(1), z.maxLength(32));

const agentLabel = z.string().check(z.minLength(1), z.maxLength(64));

// installUrl only on a `missing` row, where it is the CLI's install page (12e-D2).
const agentRowSchema = z
	.strictObject({
		agent: agentKey,
		label: agentLabel,
		status: z.enum(['current', 'stale', 'found', 'missing']),
		installUrl: z.optional(
			z.string().check(z.minLength(1), z.maxLength(200), z.startsWith('https://')),
		),
	})
	.check(
		z.refine((row) => row.installUrl === undefined || row.status === 'missing', {
			message: 'installUrl is only allowed on a missing row.',
		}),
	);

// Host → sidebar: the whole state every time (12f-D7).
const sidebarStateSchema = z.strictObject({
	type: z.literal('sidebar:state'),
	version: z.string().check(z.minLength(1), z.maxLength(32)),
	mcp: z.nullable(z.enum(['registered', 'unavailable'])),
	// Unique keys: AgentCard keys its rows by agent, and a duplicate would throw instead of refusing.
	agents: z.array(agentRowSchema).check(
		z.maxLength(16),
		z.refine((rows) => new Set(rows.map((row) => row.agent)).size === rows.length, {
			message: 'Each agent may appear only once.',
		}),
	),
	copySetup: z.boolean(),
	// Labels of the supported agents that show no row (12f-D11), in `AGENT_SPECS` order; unique,
	// since AgentCard keys them.
	moreAgents: z.array(agentLabel).check(
		z.maxLength(16),
		z.refine((labels) => new Set(labels).size === labels.length, {
			message: 'Each agent may appear only once.',
		}),
	),
	// 13a: null until a read in a trusted folder stored a value (no Agent rule row).
	agentRule: z.nullable(z.enum(['found', 'missing'])),
	// Installed `DESIGN_SKILLS` ids; empty until a read in a trusted folder. The card ignores others.
	installedSkills: z.array(skillId).check(
		z.maxLength(32),
		z.refine((ids) => new Set(ids).size === ids.length, {
			message: 'Each skill may appear only once.',
		}),
	),
});

// Sidebar → host: fire-and-forget commands, no request ids.
const sidebarActionSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('sidebar:ready') }),
	z.strictObject({ type: z.literal('sidebar:open') }),
	z.strictObject({ type: z.literal('sidebar:open-window') }),
	z.strictObject({ type: z.literal('sidebar:connect'), agent: agentKey }),
	z.strictObject({ type: z.literal('sidebar:copy-setup') }),
	z.strictObject({ type: z.literal('sidebar:copy-rule') }),
	z.strictObject({ type: z.literal('sidebar:get-started') }),
	// 13q: a `DESIGN_SKILLS` id; the host looks it up and never types text from a message.
	z.strictObject({
		type: z.literal('sidebar:install-skill'),
		skill: skillId,
	}),
]);

export type SidebarStateMessage = z.output<typeof sidebarStateSchema>;

export type SidebarAgentRow = SidebarStateMessage['agents'][number];

export type SidebarAction = z.output<typeof sidebarActionSchema>;

export const parseSidebarState = (raw: unknown): ReturnType<typeof sidebarStateSchema.safeParse> =>
	sidebarStateSchema.safeParse(raw);

export const parseSidebarAction = (
	raw: unknown,
): ReturnType<typeof sidebarActionSchema.safeParse> => sidebarActionSchema.safeParse(raw);
