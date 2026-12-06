import { type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/mini';

import { DiskError } from '../disk/errors';
import {
	READ_ONLY_ANNOTATIONS,
	parseToolArgs,
	toMcpToolError,
	zodToolInput,
} from './mcpToolResult';
import { GET_GUIDE_TOOL } from './toolNames';

const GUIDE_SECTION_KEYS = ['background', 'tools', 'html', 'workflows', 'errors'] as const;

/** @internal */
export type GuideSection = (typeof GUIDE_SECTION_KEYS)[number];

// Section keys → the skill's own `## ` headings, so a section can never drift from the skill
// (guideTool.test.ts fails when the skill gains a `##` heading without a key).
/** @internal */
export const GUIDE_HEADINGS: Readonly<Record<GuideSection, string>> = {
	background: 'Background',
	tools: 'Tools',
	html: 'Writing artboard HTML',
	workflows: 'Workflows',
	errors: 'Errors',
};

const GUIDE_MISSING_MESSAGE =
	'The Vibeboard guide is missing from this install. Update or reinstall the Vibeboard extension, then restart the agent.';

const getGuideInputSchema = z.strictObject({
	section: z.optional(
		z
			.enum(GUIDE_SECTION_KEYS, {
				error: `section must be one of ${GUIDE_SECTION_KEYS.join(', ')}. Fix args and retry.`,
			})
			.check(
				z.describe(
					'Optional. One section: background, tools, html, workflows or errors. Omitted returns the whole guide.',
				),
			),
	),
});

// Exported for tests: agentSkill.test.ts reads the tool names (skill drift guard).
/** @internal */
export const guideToolInputSchemas = { [GET_GUIDE_TOOL]: getGuideInputSchema };

/**
 * One `## ` section of the guide, heading line included; `undefined` when the heading is absent.
 * @internal
 */
export const guideSection = (instructions: string, section: GuideSection): string | undefined => {
	const lines = instructions.split(/\r?\n/);
	const start = lines.indexOf(`## ${GUIDE_HEADINGS[section]}`);
	if (start === -1) {
		return undefined;
	}
	const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
	return lines
		.slice(start, next === -1 ? undefined : next)
		.join('\n')
		.trim();
};

// No roots, no queue, no disk: it returns what `initialize` sent (read once by the server factory).
export const registerGuideTool = (server: McpServer, instructions: string | undefined): void => {
	server.registerTool(
		GET_GUIDE_TOOL,
		{
			title: 'Get guide',
			description:
				'Vibeboard design canvas: the full Vibeboard guide (tools, HTML rules, workflows, errors) as markdown. Call it before your first design when the server instructions you got are cut off, or pass section for one part.',
			inputSchema: zodToolInput(getGuideInputSchema),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args): CallToolResult => {
			try {
				const { section } = parseToolArgs({
					tool: GET_GUIDE_TOOL,
					schema: getGuideInputSchema,
					args,
				});
				const text =
					instructions === undefined || section === undefined
						? instructions
						: guideSection(instructions, section);
				if (text === undefined) {
					throw new DiskError(GUIDE_MISSING_MESSAGE);
				}
				return { content: [{ type: 'text', text }] };
			} catch (error: unknown) {
				return toMcpToolError(error);
			}
		},
	);
};
