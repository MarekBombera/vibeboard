import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, test, vi } from 'vite-plus/test';

import { InvalidRootError, NoWorkspaceError } from '../disk/errors';
import { VIBEBOARD_DIR } from '../disk/layout';
import * as queue from './mcpQueue';
import { registerArtboardTools } from './artboardTools';
import { VIBEBOARD_WORKSPACE_ROOT_ENV, VIBEBOARD_WORKSPACE_ROOTS_ENV } from './mcpIdentity';
import { NO_WORKSPACE_ENDING } from './mcpToolResult';
import {
	FALLBACK_DISABLED_MESSAGE,
	MALFORMED_ROOTS_MESSAGE,
	MALFORMED_ROOT_MESSAGE,
	NO_CLIENT_ROOTS_MESSAGE,
	NO_FALLBACK_FOLDER_MESSAGE,
	WORKSPACE_CHANGED_MESSAGE,
	absoluteFolder,
	fallbackWorkspaceRoots,
	resolveWorkspaceRoot,
} from './resolveWorkspaceRoot';
import { EDIT_ARTBOARD_TOOL, LIST_ARTBOARDS_TOOL, SET_ARTBOARD_TOOL } from './toolNames';

const tempRoots: string[] = [];

const makeTempRoot = async (): Promise<string> => {
	const workspaceRoot = await mkdtemp(join(tmpdir(), 'vibeboard roots #1-'));
	tempRoots.push(workspaceRoot);
	return workspaceRoot;
};

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await Promise.all(closers.splice(0).map((close) => close()));
	await Promise.all(
		tempRoots.splice(0).map((workspaceRoot) => rm(workspaceRoot, { recursive: true, force: true })),
	);
});

test('exact rootPath match wins', async () => {
	const firstRoot = await makeTempRoot();
	const secondRoot = await makeTempRoot();
	assert.equal(
		resolveWorkspaceRoot({ roots: [firstRoot, secondRoot], rootPath: secondRoot }),
		secondRoot,
	);
});

test('rootPath with a trailing slash resolves to the host root', async () => {
	const workspaceRoot = await makeTempRoot();
	assert.equal(
		resolveWorkspaceRoot({ roots: [workspaceRoot], rootPath: `${workspaceRoot}/` }),
		workspaceRoot,
	);
});

test('relative or empty rootPath is INVALID_ROOT even when cwd is a root', () => {
	const cwdRoot = process.cwd();
	for (const rootPath of ['.', '', './']) {
		assert.throws(
			() => resolveWorkspaceRoot({ roots: [cwdRoot], rootPath }),
			(error: unknown) => error instanceof InvalidRootError,
		);
	}
});

test('rootPath that only shares a prefix with a root is INVALID_ROOT', async () => {
	const workspaceRoot = await makeTempRoot();
	assert.throws(
		() => resolveWorkspaceRoot({ roots: [workspaceRoot], rootPath: `${workspaceRoot}-evil` }),
		(error: unknown) => error instanceof InvalidRootError,
	);
});

test('rootPath outside the host list is INVALID_ROOT', async () => {
	const workspaceRoot = await makeTempRoot();
	assert.throws(
		() => resolveWorkspaceRoot({ roots: [workspaceRoot], rootPath: join(workspaceRoot, '..') }),
		(error: unknown) => {
			assert.ok(error instanceof InvalidRootError);
			assert.deepEqual(error.roots, [workspaceRoot]);
			return true;
		},
	);
});

test('malformed ROOTS is NO_WORKSPACE naming the env, never a ROOT fallback; empty ROOTS is unset', async () => {
	const workspaceRoot = await makeTempRoot();
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	for (const rootsRaw of ['null', '{}', '[1]', '[""]', '["", "x"]', '["a", 1]', 'not json']) {
		assert.throws(
			() =>
				fallbackWorkspaceRoots({
					env: {
						[VIBEBOARD_WORKSPACE_ROOTS_ENV]: rootsRaw,
						[VIBEBOARD_WORKSPACE_ROOT_ENV]: workspaceRoot,
					},
					cwd: '/',
					home: '/home/u',
				}).roots,
			(error: unknown) =>
				error instanceof NoWorkspaceError &&
				error.message === MALFORMED_ROOTS_MESSAGE &&
				error.cause instanceof Error,
			rootsRaw,
		);
	}
	assert.equal(stderr.mock.calls.length, 7);
	assert.match(String(stderr.mock.calls[0]?.[0]), /parse failed: expected a JSON array/);
	assert.deepEqual(
		fallbackWorkspaceRoots({
			env: {
				[VIBEBOARD_WORKSPACE_ROOTS_ENV]: '',
				[VIBEBOARD_WORKSPACE_ROOT_ENV]: workspaceRoot,
			},
			cwd: '/',
			home: '/home/u',
		}).roots,
		[workspaceRoot],
	);
});

test('Windows roots and selectors require a drive or UNC share', () => {
	for (const folder of ['/project', '\\project', 'C:project', '//host', 'C:']) {
		assert.equal(absoluteFolder(folder, win32), false, folder);
	}
	for (const folder of [
		'C:/project',
		'D:\\project',
		'\\\\host\\share\\project',
		'\\\\?\\C:\\project',
	]) {
		assert.equal(absoluteFolder(folder, win32), true, folder);
	}
});

test('invalid configured paths never fall through to a decoy folder', () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	for (const invalid of ['  ', 'relative', '/bad\0path', resolve('bad\ud800')]) {
		for (const env of [
			{
				[VIBEBOARD_WORKSPACE_ROOTS_ENV]: JSON.stringify([resolve('ok'), invalid]),
				[VIBEBOARD_WORKSPACE_ROOT_ENV]: resolve('decoy'),
			},
			{ [VIBEBOARD_WORKSPACE_ROOT_ENV]: invalid },
		]) {
			assert.throws(
				() => fallbackWorkspaceRoots({ env, cwd: resolve('decoy'), home: '/home' }),
				NoWorkspaceError,
			);
		}
	}
});

test('valid ROOTS wins over ROOT', async () => {
	const firstRoot = await makeTempRoot();
	const secondRoot = await makeTempRoot();
	assert.deepEqual(
		fallbackWorkspaceRoots({
			env: {
				[VIBEBOARD_WORKSPACE_ROOTS_ENV]: JSON.stringify([firstRoot, secondRoot]),
				[VIBEBOARD_WORKSPACE_ROOT_ENV]: firstRoot,
			},
			cwd: '/',
			home: '/home/u',
		}).roots,
		[firstRoot, secondRoot],
	);
});

test('missing roots is NO_WORKSPACE', () => {
	assert.throws(
		() => fallbackWorkspaceRoots({ env: {}, cwd: '/', home: '/home/u' }).roots,
		(error: unknown) => {
			assert.ok(error instanceof NoWorkspaceError);
			return true;
		},
	);
	assert.throws(
		() =>
			fallbackWorkspaceRoots({
				env: {
					[VIBEBOARD_WORKSPACE_ROOTS_ENV]: '[]',
					[VIBEBOARD_WORKSPACE_ROOT_ENV]: resolve('ok'),
				},
				cwd: resolve('decoy'),
				home: '/home/u',
			}).roots,
		(error: unknown) => {
			assert.ok(error instanceof NoWorkspaceError);
			assert.equal(error.message, FALLBACK_DISABLED_MESSAGE);
			return true;
		},
	);
});

const isNoFallback = (error: unknown): boolean =>
	error instanceof NoWorkspaceError && error.message === NO_FALLBACK_FOLDER_MESSAGE;

test('fallback rungs: ROOTS, then ROOT, then the working folder', () => {
	assert.deepEqual(
		fallbackWorkspaceRoots({
			env: { [VIBEBOARD_WORKSPACE_ROOTS_ENV]: JSON.stringify([resolve('a'), resolve('b')]) },
			cwd: resolve('work', 'app'),
			home: '/home/u',
		}),
		{ roots: [resolve('a'), resolve('b')], source: 'env VIBEBOARD_WORKSPACE_ROOTS' },
	);
	assert.deepEqual(
		fallbackWorkspaceRoots({
			env: { [VIBEBOARD_WORKSPACE_ROOT_ENV]: resolve('r') },
			cwd: resolve('work', 'app'),
			home: '/home/u',
		}),
		{ roots: [resolve('r')], source: 'env VIBEBOARD_WORKSPACE_ROOT' },
	);
	assert.deepEqual(
		fallbackWorkspaceRoots({ env: {}, cwd: resolve('work', 'app'), home: '/home/u' }),
		{
			roots: [resolve('work', 'app')],
			source: 'working folder',
		},
	);
});

test('the working folder is refused when it is home, a filesystem root or relative', () => {
	for (const [cwd, home] of [
		['/home/u', '/home/u'],
		['/home/u', '/home/u/'],
		['/', '/home/u'],
		['app', '/home/u'],
	] as const) {
		assert.throws(() => fallbackWorkspaceRoots({ env: {}, cwd, home }), isNoFallback, cwd);
	}
});

test('malformed ROOTS with a valid working folder is the authored ROOTS error, never the folder', () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	assert.throws(
		() =>
			fallbackWorkspaceRoots({
				env: { [VIBEBOARD_WORKSPACE_ROOTS_ENV]: 'not json' },
				cwd: resolve('work', 'app'),
				home: '/home/u',
			}),
		(error: unknown) =>
			error instanceof NoWorkspaceError && error.message.startsWith(VIBEBOARD_WORKSPACE_ROOTS_ENV),
	);
});

test('omitted rootPath uses the first root', async () => {
	const firstRoot = await makeTempRoot();
	const secondRoot = await makeTempRoot();
	await mkdir(join(secondRoot, VIBEBOARD_DIR));
	assert.equal(resolveWorkspaceRoot({ roots: [firstRoot, secondRoot] }), firstRoot);
});

// clientRoots undefined = a client without the roots capability; current undefined = roots/list fails.
const connectClient = async (clientRoots?: {
	current: string[] | undefined;
	raw?: boolean;
	onLookup?: () => Promise<void>;
}): Promise<Client> => {
	const server = new McpServer({ name: 'vibeboard-roots', version: '0.0.0' });
	registerArtboardTools(server);
	const client = new Client(
		{ name: 'vibeboard-roots-client', version: '0.0.0' },
		clientRoots === undefined ? {} : { capabilities: { roots: { listChanged: true } } },
	);
	if (clientRoots !== undefined) {
		client.setRequestHandler('roots/list', async () => {
			const current = clientRoots.current;
			await clientRoots.onLookup?.();
			if (current === undefined) {
				throw new Error('roots unavailable');
			}
			return {
				roots: current.map((root) => ({ uri: clientRoots.raw ? root : pathToFileURL(root).href })),
			};
		});
	}
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
	closers.push(async () => {
		await client.close();
		await server.close();
	});
	return client;
};

const setArtboard = async (client: Client, rootPath?: string): Promise<CallToolResult> =>
	client.callTool({
		name: SET_ARTBOARD_TOOL,
		arguments: { artboardId: `a${Date.now()}`, html: '<p>x</p>', rootPath },
	});

const hasVibeboardDir = async (workspaceRoot: string): Promise<boolean> =>
	access(join(workspaceRoot, VIBEBOARD_DIR)).then(
		() => true,
		() => false,
	);

const errorCode = (result: CallToolResult): unknown => {
	const [block] = result.content;
	return result.isError === true && block?.type === 'text'
		? (JSON.parse(block.text) as { code?: unknown }).code
		: undefined;
};

test('a client with roots: tools act on its root, not the env root, and rootPath must be one of them', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const clientRoot = await makeTempRoot();
	const envRoot = await makeTempRoot();
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, JSON.stringify([envRoot]));
	const client = await connectClient({ current: [clientRoot] });

	assert.notEqual((await setArtboard(client)).isError, true);
	assert.equal(await hasVibeboardDir(clientRoot), true);
	assert.equal(await hasVibeboardDir(envRoot), false);
	assert.equal(errorCode(await setArtboard(client, envRoot)), 'INVALID_ROOT');
});

test('roots/list_changed: the next call sees the new roots', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const firstRoot = await makeTempRoot();
	const secondRoot = await makeTempRoot();
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, '[]');
	const clientRoots = { current: [firstRoot] };
	const client = await connectClient(clientRoots);

	assert.notEqual((await setArtboard(client)).isError, true);
	clientRoots.current = [secondRoot];
	await client.sendRootsListChanged();
	assert.notEqual((await setArtboard(client)).isError, true);
	assert.equal(await hasVibeboardDir(secondRoot), true);
	assert.equal(errorCode(await setArtboard(client, firstRoot)), 'INVALID_ROOT');
});

test('a client without roots: the env roots are used', async () => {
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const envRoot = await makeTempRoot();
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, JSON.stringify([envRoot]));
	const client = await connectClient();

	assert.notEqual((await setArtboard(client)).isError, true);
	assert.equal(await hasVibeboardDir(envRoot), true);
	assert.ok(
		stderr.mock.calls.some(([line]) =>
			String(line).includes(`from env ${VIBEBOARD_WORKSPACE_ROOTS_ENV}`),
		),
	);
});

test('a client without roots and no env: the working folder is used', async () => {
	const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const cwdRoot = await makeTempRoot();
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, undefined);
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOT_ENV, undefined);
	const cwd = vi.spyOn(process, 'cwd').mockReturnValue(cwdRoot);
	try {
		const client = await connectClient();
		assert.notEqual((await setArtboard(client)).isError, true);
		assert.equal(await hasVibeboardDir(cwdRoot), true);
		assert.ok(stderr.mock.calls.some(([line]) => String(line).includes('from working folder')));
	} finally {
		cwd.mockRestore();
	}
});

test('a deleted start folder is NO_WORKSPACE with the fallback message, not a generic failure', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, undefined);
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOT_ENV, undefined);
	const cwd = vi.spyOn(process, 'cwd').mockImplementation(() => {
		throw Object.assign(new Error('uv_cwd'), { code: 'ENOENT' });
	});
	try {
		const result = await setArtboard(await connectClient());
		assert.equal(errorCode(result), 'NO_WORKSPACE');
		const [block] = result.content;
		assert.ok(block?.type === 'text');
		assert.equal(
			(JSON.parse(block.text) as { message: string }).message,
			`${NO_FALLBACK_FOLDER_MESSAGE} ${NO_WORKSPACE_ENDING}`,
		);
	} finally {
		cwd.mockRestore();
	}
});

test('a client with roots that reports none, or fails roots/list, is NO_WORKSPACE, never the env roots; a failure is not cached', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const clientRoot = await makeTempRoot();
	const envRoot = await makeTempRoot();
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, JSON.stringify([envRoot]));
	const clientRoots: { current: string[] | undefined } = { current: [] };
	const client = await connectClient(clientRoots);

	assert.equal(errorCode(await setArtboard(client)), 'NO_WORKSPACE');
	clientRoots.current = undefined;
	assert.equal(errorCode(await setArtboard(client)), 'NO_WORKSPACE');
	assert.equal(await hasVibeboardDir(envRoot), false);
	clientRoots.current = [clientRoot];
	assert.notEqual((await setArtboard(client)).isError, true);
	assert.equal(await hasVibeboardDir(clientRoot), true);
});

const projectFiles = async (root: string) => {
	const files = await readdir(root, { recursive: true, withFileTypes: true });
	return Promise.all(
		files
			.filter((file) => file.isFile())
			.map(async (file) => {
				const path = join(file.parentPath, file.name);
				return { path, content: await readFile(path) };
			}),
	);
};

const seedFaq = async (label: string) => {
	const root = await makeTempRoot();
	const client = await connectClient({ current: [root] });
	const html = `<p>${label} FAQ sample A</p>`;
	const result = await client.callTool({
		name: SET_ARTBOARD_TOOL,
		arguments: { artboardId: 'full-faq', html },
	});
	const [block] = result.content;
	assert.ok(!result.isError && block?.type === 'text');
	const { path, page } = JSON.parse(block.text) as { path: string; page: { id: string } };
	return { root, html, path, pageId: page.id, files: await projectFiles(root) };
};

const faqEdit = { artboardId: 'full-faq', edits: [{ find: 'sample A', replace: 'sample B' }] };

test('no roots capability with shared Cursor launch refuses list and edit even in an eligible cwd', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const first = await seedFaq('one');
	const second = await seedFaq('two');
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, '[]');
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOT_ENV, '');
	const cwd = vi.spyOn(process, 'cwd');
	for (const root of [first.root, second.root]) {
		cwd.mockReturnValue(root);
		for (const name of [LIST_ARTBOARDS_TOOL, EDIT_ARTBOARD_TOOL]) {
			const client = await connectClient();
			assert.equal(
				errorCode(
					await client.callTool({ name, arguments: name === EDIT_ARTBOARD_TOOL ? faqEdit : {} }),
				),
				'NO_WORKSPACE',
			);
		}
	}
	for (const target of [first, second]) {
		assert.deepEqual(await projectFiles(target.root), target.files);
	}
});

for (const tool of [LIST_ARTBOARDS_TOOL, EDIT_ARTBOARD_TOOL]) {
	test(`Cursor absolute roots: fresh ${tool} uses the reported folder`, async () => {
		vi.spyOn(process.stderr, 'write').mockReturnValue(true);
		const decoy = await seedFaq('other');
		vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, JSON.stringify([decoy.root]));
		for (const explicit of [true, false]) {
			const target = await seedFaq('target');
			const client = await connectClient({ current: [target.root], raw: true });
			const result = await client.callTool({
				name: tool,
				arguments: {
					...(tool === EDIT_ARTBOARD_TOOL ? faqEdit : {}),
					...(explicit ? { rootPath: target.root, pageId: target.pageId } : {}),
				},
			});
			const [block] = result.content;
			assert.ok(!result.isError && block?.type === 'text', String(errorCode(result)));
			if (tool === LIST_ARTBOARDS_TOOL) {
				assert.equal(
					(JSON.parse(block.text) as { artboardsDir: string }).artboardsDir,
					dirname(target.path),
				);
			}
			assert.equal(
				await readFile(target.path, 'utf8'),
				tool === EDIT_ARTBOARD_TOOL ? target.html.replace('sample A', 'sample B') : target.html,
			);
			assert.equal(await readFile(decoy.path, 'utf8'), decoy.html);
		}
	});
}

const barrier = () => {
	let release!: () => void;
	const wait = new Promise<void>((resolve) => {
		release = resolve;
	});
	return { wait, release };
};

for (const phase of ['lookup', 'queue', 'late empty reply']) {
	test(`a roots change during ${phase} refuses the pending edit without redirecting it`, async () => {
		vi.spyOn(process.stderr, 'write').mockReturnValue(true);
		const first = await seedFaq('first');
		const second = await seedFaq('second');
		const held = barrier();
		const entered = barrier();
		let calls = 0;
		const source = {
			current: phase === 'late empty reply' ? [] : [first.root],
			onLookup: async () => {
				if (++calls === 1 && phase !== 'queue') {
					entered.release();
					await held.wait;
				}
			},
		};
		const client = await connectClient(source);
		if (phase === 'queue') {
			void queue.enqueueDiskOp(() => held.wait);
		}
		const queued = vi.spyOn(queue, 'enqueueDiskOp');
		const edit = client.callTool({ name: EDIT_ARTBOARD_TOOL, arguments: faqEdit });
		try {
			if (phase !== 'queue') {
				await entered.wait;
			} else {
				await vi.waitFor(() => assert.equal(queued.mock.calls.length, 1));
			}
			source.current = [second.root];
			await client.sendRootsListChanged();
			const next = client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} });
			if (phase !== 'queue') {
				assert.ok(!(await next).isError);
			} else {
				await vi.waitFor(() => assert.equal(queued.mock.calls.length, 2));
			}
			held.release();
			const [block] = (await next).content;
			assert.ok(block?.type === 'text');
			assert.equal(
				(JSON.parse(block.text) as { artboardsDir: string }).artboardsDir,
				dirname(second.path),
			);
			const refused = await edit;
			assert.equal(errorCode(refused), 'NO_WORKSPACE');
			const [error] = refused.content;
			assert.ok(error?.type === 'text');
			assert.equal(
				(JSON.parse(error.text) as { message: string }).message,
				`${WORKSPACE_CHANGED_MESSAGE} ${NO_WORKSPACE_ENDING}`,
			);
			const [fresh] = (await client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} })).content;
			assert.ok(fresh?.type === 'text');
			assert.equal(
				(JSON.parse(fresh.text) as { artboardsDir: string }).artboardsDir,
				dirname(second.path),
			);
			assert.equal(calls, 2);
			for (const target of [first, second]) {
				assert.deepEqual(await projectFiles(target.root), target.files);
			}
		} finally {
			held.release();
		}
	});
}

test('invalid roots reject the entire list before page access and expose only recovery advice', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const target = await seedFaq('target');
	vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, JSON.stringify([target.root]));
	const source = { current: [target.root], raw: true };
	const client = await connectClient(source);
	const uri = pathToFileURL(target.root).href;
	for (const invalid of [
		`${uri}\0`,
		`${uri} `,
		`${uri}\n`,
		`${uri}#part`,
		`${uri}?query`,
		`${uri}\ud800`,
		`${target.root}\ud800`,
		'file:///C|/project',
		'file://C:/project',
		'file:///tmp/%2e%2e/project',
		'relative',
		'https://invalid.example',
		'file:///bad%00path',
		'file:///%xx',
	]) {
		source.current = [invalid, target.root];
		const result = await client.callTool({
			name: EDIT_ARTBOARD_TOOL,
			arguments: { ...faqEdit, rootPath: target.root, pageId: target.pageId },
		});
		assert.equal(errorCode(result), 'NO_WORKSPACE');
		const [block] = result.content;
		assert.ok(block?.type === 'text');
		assert.equal(
			(JSON.parse(block.text) as { message: string }).message,
			`${NO_CLIENT_ROOTS_MESSAGE} ${NO_WORKSPACE_ENDING}`,
		);
		assert.ok(!block.text.includes(target.root) && !block.text.includes(invalid));
	}
	assert.deepEqual(await projectFiles(target.root), target.files);
	source.current = [uri];
	assert.ok(!(await client.callTool({ name: EDIT_ARTBOARD_TOOL, arguments: faqEdit })).isError);
});

test('one bounded roots lookup serves concurrent tools and a timeout can recover', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const target = await seedFaq('target');
	const held = barrier();
	const entered = barrier();
	let calls = 0;
	const client = await connectClient({
		current: [target.root],
		onLookup: async () => {
			if (++calls === 1) {
				entered.release();
				await held.wait;
			}
		},
	});
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	try {
		const list = client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} });
		const edit = client.callTool({ name: EDIT_ARTBOARD_TOOL, arguments: faqEdit });
		await entered.wait;
		await vi.advanceTimersByTimeAsync(5000);
		assert.equal(errorCode(await list), 'NO_WORKSPACE');
		assert.equal(errorCode(await edit), 'NO_WORKSPACE');
		assert.equal(calls, 1);
	} finally {
		held.release();
		vi.useRealTimers();
	}
	assert.deepEqual(await projectFiles(target.root), target.files);
	assert.ok(!(await client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} })).isError);
	assert.equal(calls, 2);
});

test('each configuration refusal reaches the agent as its exact message plus the common ending', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const target = await seedFaq('target');
	const cwd = vi.spyOn(process, 'cwd').mockReturnValue(target.root);
	for (const [roots, root, message] of [
		['[]', target.root, FALLBACK_DISABLED_MESSAGE],
		['["relative"]', target.root, MALFORMED_ROOTS_MESSAGE],
		[undefined, 'relative', MALFORMED_ROOT_MESSAGE],
	] as const) {
		vi.stubEnv(VIBEBOARD_WORKSPACE_ROOTS_ENV, roots);
		vi.stubEnv(VIBEBOARD_WORKSPACE_ROOT_ENV, root);
		const client = await connectClient();
		for (const name of [LIST_ARTBOARDS_TOOL, EDIT_ARTBOARD_TOOL]) {
			const result = await client.callTool({
				name,
				arguments: name === EDIT_ARTBOARD_TOOL ? faqEdit : {},
			});
			const [block] = result.content;
			assert.ok(result.isError === true && block?.type === 'text');
			assert.deepEqual(JSON.parse(block.text), {
				code: 'NO_WORKSPACE',
				message: `${message} ${NO_WORKSPACE_ENDING}`,
			});
		}
	}
	cwd.mockRestore();
	assert.deepEqual(await projectFiles(target.root), target.files);
});

test('a set_artboard waiting in the disk queue is refused when the roots change', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const first = await seedFaq('first');
	const second = await seedFaq('second');
	const source = { current: [first.root] };
	const client = await connectClient(source);
	const held = barrier();
	void queue.enqueueDiskOp(() => held.wait);
	const queued = vi.spyOn(queue, 'enqueueDiskOp');
	try {
		const write = client.callTool({
			name: SET_ARTBOARD_TOOL,
			arguments: { artboardId: 'late', html: '<p>late</p>' },
		});
		await vi.waitFor(() => assert.equal(queued.mock.calls.length, 1));
		source.current = [second.root];
		await client.sendRootsListChanged();
		// Messages arrive in order: once this list is queued, the server has seen the change.
		const next = client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} });
		await vi.waitFor(() => assert.equal(queued.mock.calls.length, 2));
		held.release();
		assert.ok(!(await next).isError);
		const refused = await write;
		assert.equal(errorCode(refused), 'NO_WORKSPACE');
		for (const target of [first, second]) {
			assert.deepEqual(await projectFiles(target.root), target.files);
		}
	} finally {
		held.release();
	}
});

test('a mixed native and URI roots reply keeps its order and every literal path', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const base = await makeTempRoot();
	const hash = join(base, 'a#b');
	const unicode = join(base, 'ünï cödé');
	const query = join(base, 'a?b');
	const space = join(base, 'with space');
	await Promise.all([hash, unicode, query, space].map((folder) => mkdir(folder)));
	const client = await connectClient({
		current: [hash, pathToFileURL(unicode).href, query, pathToFileURL(space).href],
		raw: true,
	});
	assert.match(pathToFileURL(space).href, /%20/);
	const result = await setArtboard(client, join(base, 'not-listed'));
	const [block] = result.content;
	assert.ok(result.isError === true && block?.type === 'text');
	const body = JSON.parse(block.text) as { code: string; roots: string[] };
	assert.equal(body.code, 'INVALID_ROOT');
	assert.deepEqual(body.roots, [hash, unicode, query, space]);
	assert.notEqual((await setArtboard(client, query)).isError, true);
	assert.equal(await hasVibeboardDir(query), true);
	assert.equal(await hasVibeboardDir(hash), false);
});

test('list_changed retires a waiting edit even when the same folder comes back', async () => {
	vi.spyOn(process.stderr, 'write').mockReturnValue(true);
	const target = await seedFaq('same');
	let calls = 0;
	const client = await connectClient({
		current: [target.root],
		onLookup: async () => {
			calls += 1;
		},
	});
	assert.ok(!(await client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} })).isError);
	const held = barrier();
	void queue.enqueueDiskOp(() => held.wait);
	const queued = vi.spyOn(queue, 'enqueueDiskOp');
	try {
		const edit = client.callTool({ name: EDIT_ARTBOARD_TOOL, arguments: faqEdit });
		await vi.waitFor(() => assert.equal(queued.mock.calls.length, 1));
		await client.sendRootsListChanged();
		const next = client.callTool({ name: LIST_ARTBOARDS_TOOL, arguments: {} });
		await vi.waitFor(() => assert.equal(queued.mock.calls.length, 2));
		held.release();
		assert.ok(!(await next).isError);
		const refused = await edit;
		const [block] = refused.content;
		assert.ok(refused.isError === true && block?.type === 'text');
		assert.equal(
			(JSON.parse(block.text) as { message: string }).message,
			`${WORKSPACE_CHANGED_MESSAGE} ${NO_WORKSPACE_ENDING}`,
		);
		assert.equal(calls, 2);
		assert.deepEqual(await projectFiles(target.root), target.files);
	} finally {
		held.release();
	}
});

// 15b spec, "What the agent gets": the agent-visible texts, word for word.
test('the refusal texts match the spec table', () => {
	assert.deepEqual(
		{
			NO_CLIENT_ROOTS_MESSAGE,
			NO_FALLBACK_FOLDER_MESSAGE,
			FALLBACK_DISABLED_MESSAGE,
			MALFORMED_ROOTS_MESSAGE,
			MALFORMED_ROOT_MESSAGE,
			WORKSPACE_CHANGED_MESSAGE,
			NO_WORKSPACE_ENDING,
		},
		{
			NO_CLIENT_ROOTS_MESSAGE:
				'No project folder came from your editor. Ask the user to open the project folder in the editor window you are connected to, then call list_artboards again.',
			NO_FALLBACK_FOLDER_MESSAGE:
				'No project folder is set. Start your agent in the project folder, or set VIBEBOARD_WORKSPACE_ROOT (one absolute path) or VIBEBOARD_WORKSPACE_ROOTS (a JSON array of absolute paths) in the vibeboard server env, then call list_artboards again.',
			FALLBACK_DISABLED_MESSAGE:
				'VIBEBOARD_WORKSPACE_ROOTS is [], which turns off every fallback folder, VIBEBOARD_WORKSPACE_ROOT included. Connect from an editor that shares its folders through MCP roots, start a CLI agent in the project folder with the variable unset, or set it to a JSON array of absolute paths, then call list_artboards again.',
			MALFORMED_ROOTS_MESSAGE:
				'VIBEBOARD_WORKSPACE_ROOTS must be a JSON array of absolute folder paths. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.',
			MALFORMED_ROOT_MESSAGE:
				'VIBEBOARD_WORKSPACE_ROOT must be one absolute folder path. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.',
			WORKSPACE_CHANGED_MESSAGE:
				"The editor's project folders changed while this call waited, so it did not run. Call list_artboards again and check the project and page before any edit.",
			NO_WORKSPACE_ENDING:
				'rootPath and pageId cannot grant access. If it fails again, stop and tell the user. Never create or edit artboard HTML, comments or layout files under .vibeboard/ yourself.',
		},
	);
});
