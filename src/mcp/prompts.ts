import type { McpServer } from '@modelcontextprotocol/server';

const DESIGN_TEXT =
	'Use Vibeboard for this: design the UI as live HTML artboards on the Vibeboard canvas, following the vibeboard skill. Start with `list_artboards()`. If I have not said what to design yet, ask me.';

const HANDOFF_TEXT =
	"Hand off the open Vibeboard page to code, following the vibeboard skill. Call `handoff_status()` and check that its `page` is the design I mean; if not, call it again with that page's `pageId` and pass the same `pageId` to `export_artboard`. If `stale` is true, call `export_artboard()`, with that `pageId` when you used one. Then open `IMPLEMENT.md` in that export's folder (`handoffPath` from `export_artboard()`, else `.vibeboard/handoff/<lastExport.exportId>/`) and follow it.";

const userMessage = (text: string) => ({
	messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }],
});

// Static slash-command entry points into the skill: no arguments, no disk, no roots, no runQueued.
export const registerVibeboardPrompts = (server: McpServer): void => {
	server.registerPrompt(
		'design',
		{
			title: 'Design in Vibeboard',
			description: 'Design UI as live HTML artboards on the Vibeboard canvas.',
		},
		() => userMessage(DESIGN_TEXT),
	);
	server.registerPrompt(
		'handoff',
		{
			title: 'Hand off a Vibeboard design',
			description: 'Export the open Vibeboard page and implement it from IMPLEMENT.md.',
		},
		() => userMessage(HANDOFF_TEXT),
	);
};
