import { McpServer } from '@modelcontextprotocol/server';
import { join } from 'node:path';

import { readAgentInstructions } from './agentInstructions';
import { registerArtboardTools, registerExtractImagesTool } from './artboardTools';
import { registerCommentTools } from './commentTools';
import { registerGuideTool } from './guideTool';
import { VIBEBOARD_MCP_SERVER_NAME, VIBEBOARD_VERSION } from './mcpIdentity';
import { registerPageTools } from './pageTools';
import { registerVibeboardPrompts } from './prompts';

// `bundleDir` is the folder holding dist/mcp.js; skills/ sits beside it in the extension root.
export const createVibeboardMcpServer = (bundleDir: string): McpServer => {
	// Read once: get_guide returns exactly what `initialize` sent.
	const instructions = readAgentInstructions(join(bundleDir, '..'));
	const server = new McpServer(
		{
			name: VIBEBOARD_MCP_SERVER_NAME,
			version: VIBEBOARD_VERSION,
		},
		{ instructions },
	);
	registerArtboardTools(server);
	registerCommentTools(server);
	registerPageTools(server);
	registerGuideTool(server, instructions);
	registerExtractImagesTool(server);
	registerVibeboardPrompts(server);
	return server;
};
