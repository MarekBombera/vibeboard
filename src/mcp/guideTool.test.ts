import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import { GUIDE_HEADINGS, type GuideSection, guideSection } from './guideTool';
import { GET_GUIDE_TOOL } from './toolNames';
import { createVibeboardMcpServer } from './vibeboardMcpServer';

const withClient = async (
	bundleDir: string,
	run: (client: Client) => Promise<void>,
): Promise<void> => {
	const server = createVibeboardMcpServer(bundleDir);
	const client = new Client({ name: 'vibeboard-guide-test', version: '0.0.0' });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
	try {
		await run(client);
	} finally {
		await client.close();
		await server.close();
	}
};

const repoBundleDir = join(process.cwd(), 'dist');

const textOf = (result: CallToolResult): string => {
	const [block] = result.content;
	assert.equal(block?.type, 'text');
	return block?.type === 'text' ? block.text : '';
};

const errorOf = (result: CallToolResult): Record<string, unknown> => {
	assert.equal(result.isError, true);
	return JSON.parse(textOf(result)) as Record<string, unknown>;
};

const callGuide = async (client: Client, args: Record<string, unknown>): Promise<CallToolResult> =>
	await client.callTool({ name: GET_GUIDE_TOOL, arguments: args });

const SECTIONS = Object.keys(GUIDE_HEADINGS) as GuideSection[];

afterEach(() => {
	vi.restoreAllMocks();
});

test('no section returns exactly the instructions initialize sent', async () => {
	await withClient(repoBundleDir, async (client) => {
		const result = await callGuide(client, {});
		assert.notEqual(result.isError, true);
		assert.equal(textOf(result), client.getInstructions());
	});
});

test('each section runs from its heading to the line before the next heading', async () => {
	await withClient(repoBundleDir, async (client) => {
		const instructions = client.getInstructions() ?? '';
		for (const section of SECTIONS) {
			const text = textOf(await callGuide(client, { section }));
			const heading = `## ${GUIDE_HEADINGS[section]}`;
			assert.ok(text.startsWith(`${heading}\n`), `${section} starts at its heading`);
			assert.ok(!text.slice(heading.length).includes('\n## '), `${section} stops at the next ##`);
			const after = instructions.slice(instructions.indexOf(text) + text.length);
			assert.ok(after === '' || /^\s*\n## /.test(after), `${section} ends right before a ##`);
		}
	});
});

test('every ## heading of the guide but Essentials is a section key', async () => {
	await withClient(repoBundleDir, async (client) => {
		const headings = [...(client.getInstructions() ?? '').matchAll(/^## (.+)$/gm)].map(
			(match) => match[1],
		);
		assert.deepEqual(
			headings.filter((heading) => heading !== 'Essentials'),
			Object.values(GUIDE_HEADINGS),
		);
	});
});

test('guideSection slices CRLF text like LF and misses an absent heading', () => {
	const lf = '# vibeboard\n\n## Tools\n\n- a\n- b\n\n## Errors\n\nx\n';
	assert.equal(guideSection(lf, 'tools'), '## Tools\n\n- a\n- b');
	assert.equal(guideSection(lf.replaceAll('\n', '\r\n'), 'tools'), '## Tools\n\n- a\n- b');
	assert.equal(guideSection(lf, 'errors'), '## Errors\n\nx');
	assert.equal(guideSection(lf, 'html'), undefined);
	// `### Tools` and a heading with a suffix are not the section.
	assert.equal(guideSection('### Tools\n## Tools extra\n', 'tools'), undefined);
});

test('a bad section or an unknown key is INVALID_ARGS with our message', async () => {
	await withClient(repoBundleDir, async (client) => {
		assert.deepEqual(errorOf(await callGuide(client, { section: 'nope' })), {
			code: 'INVALID_ARGS',
			message:
				'section must be one of background, tools, html, workflows, errors. Fix args and retry.',
		});
		assert.deepEqual(errorOf(await callGuide(client, { rootPath: '/' })), {
			code: 'INVALID_ARGS',
			message: 'get_guide does not take rootPath. Fix args and retry.',
		});
	});
});

test('a server with no shipped skill answers DISK_ERROR', async () => {
	const root = await mkdtemp(join(tmpdir(), 'vibeboard-guide-'));
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	try {
		await withClient(join(root, 'dist'), async (client) => {
			for (const args of [{}, { section: 'tools' }]) {
				assert.deepEqual(errorOf(await callGuide(client, args)), {
					code: 'DISK_ERROR',
					message:
						'The Vibeboard guide is missing from this install. Update or reinstall the Vibeboard extension, then restart the agent.',
				});
			}
		});
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
