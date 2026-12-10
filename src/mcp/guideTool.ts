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

const GUIDE_SECTION_KEYS = [
	'background',
	'tools',
	'html',
	'workflows',
	'edit',
	'comments',
	'errors',
] as const;

/** @internal */
export type GuideSection = (typeof GUIDE_SECTION_KEYS)[number];

// Section keys → the skill's own heading lines, so a section can never drift from the skill
// (guideTool.test.ts fails when the skill gains a `##` heading without a key or renames a mapped `###`).
/** @internal */
export const GUIDE_HEADINGS: Readonly<Record<GuideSection, string>> = {
	background: '## Background',
	tools: '## Tools',
	html: '## Writing artboard HTML',
	workflows: '## Workflows',
	edit: '### Edit an artboard',
	comments: '### Act on comments',
	errors: '## Errors',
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
					'Optional. One section: background, tools, html, workflows, edit, comments or errors. edit and comments are those workflows. Omitted returns the whole guide.',
				),
			),
	),
});

// Exported for tests: agentSkill.test.ts reads the tool names (skill drift guard).
/** @internal */
export const guideToolInputSchemas = { [GET_GUIDE_TOOL]: getGuideInputSchema };

/**
 * One section of the guide, heading line included, up to the next heading of its level or higher;
 * `undefined` when the heading is absent.
 * @internal
 */
export const guideSection = (instructions: string, section: GuideSection): string | undefined => {
	const heading = GUIDE_HEADINGS[section];
	const lines = instructions.split(/\r?\n/);
	const start = lines.indexOf(heading);
	if (start === -1) {
		return undefined;
	}
	const end = new RegExp(`^#{1,${heading.indexOf(' ')}} `);
	const next = lines.findIndex((line, index) => index > start && end.test(line));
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
				'Vibeboard design canvas: the Vibeboard guide as markdown, whole or one section. It is not needed when the server instructions you got end with the line End of guide. When they are cut off or missing, call it before your first design, or pass section for one part (edit or comments for those workflows).',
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
