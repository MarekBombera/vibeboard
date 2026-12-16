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

test('each section runs from its heading to the line before the next heading of its level', async () => {
	await withClient(repoBundleDir, async (client) => {
		const instructions = client.getInstructions() ?? '';
		for (const section of SECTIONS) {
			const text = textOf(await callGuide(client, { section }));
			const heading = GUIDE_HEADINGS[section];
			const stop = heading.startsWith('### ') ? '\n#{2,3} ' : '\n## ';
			assert.ok(text.startsWith(`${heading}\n`), `${section} starts at its heading`);
			assert.ok(
				!new RegExp(stop).test(text.slice(heading.length)),
				`${section} stops at the next heading`,
			);
			const after = instructions.slice(instructions.indexOf(text) + text.length);
			assert.ok(
				after === '' || new RegExp(`^\\s*${stop}`).test(after),
				`${section} ends right before a heading of its level`,
			);
		}
	});
});

test('edit and comments are workflows subsections, workflows keeps them all', async () => {
	await withClient(repoBundleDir, async (client) => {
		const edit = textOf(await callGuide(client, { section: 'edit' }));
		const comments = textOf(await callGuide(client, { section: 'comments' }));
		const workflows = textOf(await callGuide(client, { section: 'workflows' }));
		assert.ok(edit.startsWith('### Edit an artboard\n'));
		assert.ok(!edit.includes('### Act on comments'));
		assert.ok(comments.startsWith('### Act on comments\n'));
		assert.ok(comments.includes('Rules:'), 'comments keeps its Rules list');
		assert.ok(!comments.includes('### Hand off to code'));
		assert.ok(workflows.includes(edit) && workflows.includes(comments));
		assert.ok(workflows.includes('### Hand off to code'));
		assert.ok(textOf(await callGuide(client, {})).endsWith('End of guide.'));
		assert.ok(textOf(await callGuide(client, { section: 'errors' })).endsWith('End of guide.'));
	});
});

test('the guide ## headings but Essentials are the ## keys; each ### key is a guide line', async () => {
	await withClient(repoBundleDir, async (client) => {
		const instructions = client.getInstructions() ?? '';
		const values = Object.values(GUIDE_HEADINGS);
		assert.deepEqual(
			[...instructions.matchAll(/^## .+$/gm)]
				.map((match) => match[0])
				.filter((heading) => heading !== '## Essentials'),
			values.filter((heading) => heading.startsWith('## ')),
		);
		const lines = instructions.split(/\r?\n/);
		for (const heading of values.filter((value) => value.startsWith('### '))) {
			assert.ok(lines.includes(heading), `${heading} is a line of the guide`);
		}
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
	// A ### section ends at the next ### or ##, never at ####.
	const nested =
		'## Workflows\n\n### Edit an artboard\n\na\n#### deep\n\n### Act on comments\n\nb\n\n## Errors\n';
	assert.equal(guideSection(nested, 'edit'), '### Edit an artboard\n\na\n#### deep');
	assert.equal(guideSection(nested, 'comments'), '### Act on comments\n\nb');
	assert.equal(
		guideSection(nested, 'workflows'),
		'## Workflows\n\n### Edit an artboard\n\na\n#### deep\n\n### Act on comments\n\nb',
	);
});

test('the get_guide description says when it is not needed and names edit and comments', async () => {
	await withClient(repoBundleDir, async (client) => {
		const { tools } = await client.listTools();
		const description = tools.find((tool) => tool.name === GET_GUIDE_TOOL)?.description ?? '';
		for (const phrase of ['not needed', 'End of guide.', 'edit', 'comments']) {
			assert.ok(description.includes(phrase), phrase);
		}
	});
});

test('a bad section or an unknown key is INVALID_ARGS with our message', async () => {
	await withClient(repoBundleDir, async (client) => {
		assert.deepEqual(errorOf(await callGuide(client, { section: 'nope' })), {
			code: 'INVALID_ARGS',
			message:
				'section must be one of background, tools, html, workflows, edit, comments, errors. Fix args and retry.',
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

// 15b: the guide is how an agent learns to recover, so it must answer with no usable workspace.
test('get_guide answers when the client roots are unusable', async () => {
	const server = createVibeboardMcpServer(repoBundleDir);
	const client = new Client(
		{ name: 'vibeboard-guide-roots', version: '0.0.0' },
		{ capabilities: { roots: {} } },
	);
	client.setRequestHandler('roots/list', () => {
		throw new Error('roots unavailable');
	});
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
	try {
		const result = await callGuide(client, {});
		assert.notEqual(result.isError, true);
		assert.equal(textOf(result), client.getInstructions());
	} finally {
		await client.close();
		await server.close();
	}
});
