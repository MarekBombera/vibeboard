import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/mini';

import { MAX_PAGE_TITLE_CHARS } from '../disk/layout';
import { artboardFilePath } from '../disk/layoutFs';
import { PAGE_ID_MESSAGE, createPage, openPage, requirePageId } from '../disk/pageOps';
import { PAGE_TITLE_MESSAGE, parsePageTitle } from '../disk/parse';
import { rootPathArg, runQueued, zodToolInput } from './mcpToolResult';
import { CREATE_PAGE_TOOL, OPEN_PAGE_TOOL } from './toolNames';

const createPageInputSchema = z.strictObject({
	title: z
		.string({ error: PAGE_TITLE_MESSAGE })
		.check(z.describe(`Page title, 1 to ${MAX_PAGE_TITLE_CHARS} characters.`)),
	open: z.optional(
		z
			.boolean({ error: 'open must be true or false. Fix args and retry.' })
			.check(
				z.describe(
					'Default true. false: the panel does not move; reach the page with pageId = the returned page.id.',
				),
			),
	),
	rootPath: rootPathArg,
});

const openPageInputSchema = z.strictObject({
	pageId: z
		.string({ error: PAGE_ID_MESSAGE })
		.check(z.describe('Page id from list_artboards pages, e.g. page-2.')),
	rootPath: rootPathArg,
});

// Exported for tests: agentSkill.test.ts reads the tool names (skill drift guard).
/** @internal */
export const pageToolInputSchemas = {
	[CREATE_PAGE_TOOL]: createPageInputSchema,
	[OPEN_PAGE_TOOL]: openPageInputSchema,
};

// Plain runQueued, not runOnPage: each result carries its own page fields.
export const registerPageTools = (server: McpServer): void => {
	server.registerTool(
		CREATE_PAGE_TOOL,
		{
			title: 'Create page',
			description:
				'Create a page holding one blank artboard "artboard" and open it (the panel moves: tell the user), unless open: false. Fill it with update_artboard and the returned hash as baseHash. Returns page, artboardId, generation, hash and path. WORKSPACE_BUSY: retry (a retry may use a new page id).',
			inputSchema: zodToolInput(createPageInputSchema),
			annotations: { destructiveHint: false, openWorldHint: false },
		},
		async (args) =>
			runQueued(
				{ server, tool: CREATE_PAGE_TOOL, schema: createPageInputSchema, args },
				async ({ title, open }, workspaceRoot, isFirstRoot) => {
					const created = await createPage({
						workspaceRoot,
						// Required here; createPage's omitted-title default is the 10d New blank page.
						title: parsePageTitle(title),
						open: open ?? true,
						writeEnsurePanelMarker: isFirstRoot,
					});
					return {
						...created,
						path: artboardFilePath({ workspaceRoot, pageId: created.page.id }, created.artboardId),
					};
				},
			),
	);

	server.registerTool(
		OPEN_PAGE_TOOL,
		{
			title: 'Open page',
			description:
				"Open a page: the user's panel moves there (tell them) and tools without pageId act on it. To work on a page without moving the panel, pass pageId to the tool instead.",
			inputSchema: zodToolInput(openPageInputSchema),
			annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
		},
		async (args) =>
			runQueued(
				{ server, tool: OPEN_PAGE_TOOL, schema: openPageInputSchema, args },
				async ({ pageId }, workspaceRoot) =>
					openPage({ workspaceRoot, pageId: requirePageId(pageId) }),
			),
	);
};
