import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import assert from 'node:assert/strict';
import { join, parse } from 'node:path';
import { afterEach, test, vi } from 'vite-plus/test';

import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from './mcpIdentity';
import { createVibeboardMcpServer } from './vibeboardMcpServer';

// The advertised contract every client sees, and proof that our parse (not the SDK's) answers.
const REQUIRED: Record<string, readonly string[]> = {
	set_artboard: ['artboardId'],
	update_artboard: ['artboardId', 'html'],
	edit_artboard: ['artboardId', 'edits'],
	read_artboard: [],
	list_artboards: [],
	set_active_artboard: ['artboardId'],
	export_artboard: [],
	place_frame: ['id'],
	delete_artboard: ['artboardId'],
	list_comments: [],
	get_comment: ['id'],
	resolve_comment: ['id', 'note'],
	create_page: ['title'],
	open_page: ['pageId'],
	get_guide: [],
	extract_images: ['artboardId'],
};

// Read before any test stubs process.cwd(): get_guide needs the shipped skill.
const bundleDir = join(process.cwd(), 'dist');

const connect = async (): Promise<{ client: Client; close: () => Promise<void> }> => {
	const server = createVibeboardMcpServer(bundleDir);
	const client = new Client({ name: 'vibeboard-tool-schemas', version: '0.0.0' });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
	return {
		client,
		close: async () => {
			await client.close();
			await server.close();
		},
	};
};

const bodyOf = (result: CallToolResult): Record<string, unknown> => {
	const [block] = result.content;
	assert.equal(block?.type, 'text');
	return JSON.parse(block?.type === 'text' ? block.text : '') as Record<string, unknown>;
};

test('every tool advertises a strict, typed, described input schema', async () => {
	const { client, close } = await connect();
	try {
		const { tools } = await client.listTools();
		assert.deepEqual(tools.map(({ name }) => name).sort(), Object.keys(REQUIRED).sort());
		for (const { name, inputSchema } of tools) {
			assert.equal(inputSchema.type, 'object', name);
			assert.equal(inputSchema.additionalProperties, false, name);
			const required = Array.isArray(inputSchema.required) ? inputSchema.required : [];
			assert.deepEqual([...required].sort(), [...(REQUIRED[name] ?? [])].sort(), name);
			for (const [key, property] of Object.entries(inputSchema.properties ?? {})) {
				const field = property as Record<string, unknown>;
				assert.ok('type' in field || 'enum' in field, `${name}.${key} has no type`);
				assert.equal(typeof field.description, 'string', `${name}.${key} has no description`);
			}
		}
		const property = (tool: string, key: string): Record<string, unknown> =>
			tools.find(({ name }) => name === tool)?.inputSchema.properties?.[key] as Record<
				string,
				unknown
			>;
		assert.equal(property('update_artboard', 'baseGeneration').type, 'integer');
		assert.equal(property('update_artboard', 'baseGeneration').minimum, 1);
		assert.deepEqual(property('list_comments', 'status').enum, ['open', 'sent', 'resolved']);
		assert.equal(property('set_artboard', 'pageId').pattern, '^page-[1-9][0-9]{0,5}$');
		assert.equal(property('create_page', 'open').type, 'boolean');
		// The lone-surrogate rule is a refine: a `pattern` would be a regex every client re-runs.
		const editItem = property('edit_artboard', 'edits').items as {
			properties: Record<string, Record<string, unknown>>;
		};
		for (const key of ['find', 'replace']) {
			assert.equal(editItem.properties[key]?.type, 'string', key);
			assert.equal('pattern' in (editItem.properties[key] ?? {}), false, key);
		}
		const resolve = property('edit_artboard', 'resolve') as {
			properties: Record<string, Record<string, unknown>>;
			required: string[];
		};
		assert.deepEqual([...resolve.required].sort(), ['commentId', 'note']);
		for (const key of ['commentId', 'note']) {
			assert.equal(typeof resolve.properties[key]?.description, 'string', key);
		}
	} finally {
		await close();
	}
});

test('the design tools lead with the product words', async () => {
	const { client, close } = await connect();
	try {
		const { tools } = await client.listTools();
		for (const name of [
			'set_artboard',
			'list_artboards',
			'update_artboard',
			'get_guide',
			'extract_images',
		]) {
			const description = tools.find((tool) => tool.name === name)?.description ?? '';
			assert.ok(description.startsWith('Vibeboard design canvas: '), name);
		}
	} finally {
		await close();
	}
});

// Each tool names its schema twice (zodToolInput and the handler's parse): a call that sends every
// advertised field must pass the parse and reach the roots, which answer NO_WORKSPACE with no env
// and a filesystem root as the working folder. get_guide resolves no roots: it succeeds.
const EVERY_FIELD_ARGS: Record<string, Record<string, unknown>> = {
	set_artboard: {
		artboardId: 'hero',
		html: '',
		from: 'start',
		fromPageId: 'page-2',
		edits: [{ find: 'a', replace: 'b' }],
		title: 'Hero',
		width: 390,
		group: 'Pricing',
		after: 'start',
		pageId: 'page-1',
		rootPath: '/x',
	},
	update_artboard: {
		artboardId: 'hero',
		html: '',
		baseGeneration: 1,
		baseHash: `sha256:${'0'.repeat(64)}`,
		title: 'Hero',
		pageId: 'page-1',
		rootPath: '/x',
	},
	edit_artboard: {
		artboardId: 'hero',
		baseHash: `sha256:${'0'.repeat(64)}`,
		edits: [{ find: 'a', replace: '' }],
		resolve: { commentId: 'c1', note: 'done' },
		pageId: 'page-1',
		rootPath: '/x',
	},
	read_artboard: {
		artboardId: 'hero',
		selector: 'main',
		offset: 0,
		limit: 10,
		pageId: 'page-1',
		rootPath: '/x',
	},
	list_artboards: { pageId: 'page-1', rootPath: '/x' },
	set_active_artboard: { artboardId: 'hero', pageId: 'page-1', rootPath: '/x' },
	export_artboard: { pageId: 'page-1', rootPath: '/x' },
	place_frame: {
		id: 'hero',
		x: 0,
		y: 0,
		width: 400,
		label: 'Hero',
		group: '',
		after: 'start',
		pageId: 'page-1',
		rootPath: '/x',
	},
	delete_artboard: { artboardId: 'hero', pageId: 'page-2', rootPath: '/x' },
	list_comments: { status: 'open', pageId: 'page-1', rootPath: '/x' },
	get_comment: { id: 'c1', rootPath: '/x' },
	resolve_comment: { id: 'c1', note: 'done', rootPath: '/x' },
	create_page: { title: 'Page', open: true, rootPath: '/x' },
	open_page: { pageId: 'page-2', rootPath: '/x' },
	get_guide: { section: 'tools' },
	extract_images: { artboardId: 'hero', pageId: 'page-1', rootPath: '/x' },
};

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

test('every tool parses a call carrying every field it advertises', async () => {
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, '');
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOT_ENV, '');
	vi.spyOn(process, 'cwd').mockReturnValue(parse(process.cwd()).root);
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const { client, close } = await connect();
	try {
		const { tools } = await client.listTools();
		assert.deepEqual(Object.keys(EVERY_FIELD_ARGS).sort(), Object.keys(REQUIRED).sort());
		for (const { name, inputSchema } of tools) {
			const args = EVERY_FIELD_ARGS[name] ?? {};
			assert.deepEqual(
				Object.keys(args).sort(),
				Object.keys(inputSchema.properties ?? {}).sort(),
				name,
			);
			const result = await client.callTool({ name, arguments: args });
			if (name === 'get_guide') {
				assert.notEqual(result.isError, true, name);
				continue;
			}
			const body = bodyOf(result);
			assert.equal(body.code, 'NO_WORKSPACE', `${name}: ${String(body.message)}`);
		}
	} finally {
		await close();
	}
});

test('every tool answers an unknown key with our INVALID_ARGS body, never SDK text', async () => {
	const { client, close } = await connect();
	try {
		for (const name of Object.keys(REQUIRED)) {
			const result = await client.callTool({ name, arguments: { notAnArg: 1 } });
			assert.equal(result.isError, true, name);
			const body = bodyOf(result);
			assert.equal(body.code, 'INVALID_ARGS', name);
			assert.match(String(body.message), new RegExp(`^${name} does not take notAnArg\\.`), name);
		}
	} finally {
		await close();
	}
});

// 15g1: registered last, so a client's cached tool list keeps its prefix.
test('extract_images is the last tool and refuses an unknown key or a missing artboardId', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const { client, close } = await connect();
	try {
		const { tools } = await client.listTools();
		assert.equal(tools.at(-1)?.name, 'extract_images');
		for (const args of [{ artboardId: 'hero', html: '' }, {}]) {
			const result = await client.callTool({ name: 'extract_images', arguments: args });
			assert.equal(result.isError, true);
			assert.equal(bodyOf(result).code, 'INVALID_ARGS', JSON.stringify(args));
		}
	} finally {
		await close();
	}
});
