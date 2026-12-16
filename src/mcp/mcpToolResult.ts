import {
	type CallToolResult,
	type McpServer,
	type StandardSchemaWithJSON,
} from '@modelcontextprotocol/server';
import * as z from 'zod/mini';

import {
	ConflictError,
	VibeboardError,
	DiskError,
	InvalidArgsError,
	InvalidRootError,
} from '../disk/errors';
import { PAGE_ID_PATTERN } from '../disk/layout';
import { type PageLocation, readProjectFile } from '../disk/layoutFs';
import { resolveOpenPage, resolveRequestedPage } from '../disk/openPage';
import { PAGE_ID_MESSAGE, pageSummary } from '../disk/pageOps';
import { enqueueDiskOp } from './mcpQueue';
import { allowedWorkspaceRoots, resolveWorkspaceRoot } from './resolveWorkspaceRoot';

type McpErrorBody = {
	code: string;
	artboardId?: string;
	expectedGeneration?: number;
	actualGeneration?: number;
	expectedHash?: string;
	actualHash?: string;
	roots?: readonly string[];
	message: string;
};

const ROOT_PATH_DESCRIPTION = 'Workspace folder path; only when more than one folder is open.';

export const rootPathArg = z.optional(
	z
		.string({ error: 'rootPath must be a string. Fix args and retry.' })
		.check(z.describe(ROOT_PATH_DESCRIPTION)),
);

const PAGE_ID_DESCRIPTION = 'Page id (page-2). Default: the open page. The panel does not move.';

// Malformed is INVALID_ARGS here, before roots or disk; an unknown id is PAGE_NOT_FOUND from the
// resolver (open_page's codes for the same inputs). The message never echoes the value.
export const pageIdArgWith = (
	message: string,
	description: string,
): z.ZodMiniOptional<z.ZodMiniString<string>> =>
	z.optional(
		z
			.string({ error: message })
			.check(z.regex(PAGE_ID_PATTERN, { error: message }), z.describe(description)),
	);

export const pageIdArg = pageIdArgWith(PAGE_ID_MESSAGE, PAGE_ID_DESCRIPTION);

type ToolArgsSchema = z.ZodMiniType<{ rootPath?: string | undefined }, unknown>;

type PageToolArgsSchema = z.ZodMiniType<
	{ rootPath?: string | undefined; pageId?: string | undefined },
	unknown
>;

// get_guide takes no rootPath: the advertised schema and the parse accept any object schema.
type AnyToolArgsSchema = z.ZodMiniType<object, unknown>;

// The advertised schema. validate passes everything through so the SDK never answers with its own
// text (it would drop our { code } body); parseToolArgs is the one parse.
export const zodToolInput = (
	schema: AnyToolArgsSchema,
): StandardSchemaWithJSON<Record<string, unknown>, Record<string, unknown>> => {
	// No `$schema` key: MCP reads an input schema as 2020-12 by default, and the key would repeat
	// in every tool of every session's tools/list.
	const jsonSchema = (): Record<string, unknown> => {
		const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
			io: 'input',
			target: 'draft-2020-12',
		});
		return rest;
	};
	return {
		'~standard': {
			version: 1,
			vendor: 'vibeboard',
			validate: (value) => ({ value: value as Record<string, unknown> }),
			jsonSchema: { input: jsonSchema, output: jsonSchema },
		},
	};
};

const MAX_LISTED_KEYS = 3;

const MAX_LISTED_KEY_CHARS = 64;

// Agent-supplied key names: at most 3, each cut, so a flood of keys cannot flood the message.
const listedKeys = (keys: readonly string[]): string => {
	const listed = keys
		.slice(0, MAX_LISTED_KEYS)
		.map((key) => key.slice(0, MAX_LISTED_KEY_CHARS))
		.join(', ');
	return keys.length > MAX_LISTED_KEYS
		? `${listed} and ${keys.length - MAX_LISTED_KEYS} more`
		: listed;
};

// Args this server added after 0.5.1: when one is refused as unknown, this server may be the old
// one still running after an update (F-135). Later items append the args they introduce.
const NEWER_SERVER_ARGS = ['pageId', 'offset', 'limit', 'after', 'group', 'width'];

// zod lists field issues before unrecognized_keys, so the unknown key is looked for first; it also
// has path [], so it must be matched before the root invalid_type case.
const toolArgsMessage = (tool: string, issues: readonly z.core.$ZodIssue[]): string => {
	const unknownKeys = issues.find((issue) => issue.code === 'unrecognized_keys');
	if (unknownKeys !== undefined) {
		const newerKey = unknownKeys.keys.find((key) => NEWER_SERVER_ARGS.includes(key));
		return newerKey === undefined
			? `${tool} does not take ${listedKeys(unknownKeys.keys)}. Fix args and retry.`
			: `${tool} does not take ${listedKeys(unknownKeys.keys)}. If the vibeboard instructions list ${newerKey} for ${tool}, this server is older than the extension: ask the user to restart the agent or editor, and never retry without ${newerKey}. Otherwise fix the args and retry.`;
	}
	const [first] = issues;
	if (first === undefined || (first.code === 'invalid_type' && first.path.length === 0)) {
		return `${tool} args must be an object. Fix args and retry.`;
	}
	return first.message;
};

export const parseToolArgs = <Schema extends AnyToolArgsSchema>({
	tool,
	schema,
	args,
}: {
	tool: string;
	schema: Schema;
	args: unknown;
}): z.output<Schema> => {
	const parsed = schema.safeParse(args ?? {});
	if (!parsed.success) {
		throw new InvalidArgsError(toolArgsMessage(tool, parsed.error.issues), {
			cause: parsed.error,
		});
	}
	return parsed.data;
};

// ponytail: readOnlyHint describes the steady state. A read (every read-only tool but get_guide)
// resolves the open page first, which can migrate an older design folder once, rebuild a lost
// project.json or restore a missing tombstone or README.md (openPage.ts); the descriptions say so.
// Upgrade path: drop the hint, or make reads never write, if a client ever auto-approves reads on a
// folder that still needs settling.
export const READ_ONLY_ANNOTATIONS = { readOnlyHint: true, openWorldHint: false } as const;

// 15b: every NO_WORKSPACE ends the same way, so a truncated guide still gets the safe path.
/** @internal */
export const NO_WORKSPACE_ENDING =
	'rootPath and pageId cannot grant access. If it fails again, stop and tell the user. Never create or edit artboard HTML, comments or layout files under .vibeboard/ yourself.';

const jsonResult = (body: unknown, isError = false): CallToolResult => ({
	content: [{ type: 'text', text: JSON.stringify(body) }],
	isError,
});

const logMcpError = (error: unknown): void => {
	process.stderr.write(
		`vibeboard MCP: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
	);
};

// The one error-to-body mapping (toMcpToolError, set_artboard's placementError): logs a DiskError
// or a foreign error; a foreign error's text never reaches the body.
export const mcpErrorBody = (error: unknown): McpErrorBody => {
	if (error instanceof VibeboardError) {
		if (error instanceof DiskError) {
			logMcpError(error);
			if (error.cause !== undefined) {
				logMcpError(error.cause);
			}
		}
		const body: McpErrorBody = {
			code: error.code,
			message: error.message,
		};
		if (
			'artboardId' in error &&
			typeof error.artboardId === 'string' &&
			error.artboardId.length > 0
		) {
			body.artboardId = error.artboardId;
		}
		if (error.code === 'NO_WORKSPACE') {
			body.message += ` ${NO_WORKSPACE_ENDING}`;
		}
		if (error instanceof ConflictError) {
			Object.assign(body, error.compared);
		}
		if (error instanceof InvalidRootError) {
			body.roots = error.roots;
		}
		return body;
	}
	logMcpError(error);
	return {
		code: 'DISK_ERROR',
		message: 'Could not read or write artboard files. Check Output/stderr; fix folder permissions.',
	};
};

export const toMcpToolError = (error: unknown): CallToolResult =>
	jsonResult(mcpErrorBody(error), true);

// isFirstRoot: the host watches only its first folder for `.ensure-panel`, so only that one gets it.
// Args are parsed first, so a schema error answers before roots/list and never touches disk.
export const runQueued = async <Schema extends ToolArgsSchema>(
	{
		server,
		tool,
		schema,
		args,
	}: { server: McpServer; tool: string; schema: Schema; args: unknown },
	operation: (
		parsed: z.output<Schema>,
		workspaceRoot: string,
		isFirstRoot: boolean,
	) => Promise<unknown>,
): Promise<CallToolResult> => {
	try {
		const parsed = parseToolArgs({ tool, schema, args });
		// Outside the queue: a slow client roots/list must not hold up other writes.
		const currentRoots = await allowedWorkspaceRoots(server);
		const result = await enqueueDiskOp(async () => {
			// First thing in the queue: a lookup retired while this call waited refuses it.
			const roots = currentRoots();
			const workspaceRoot = resolveWorkspaceRoot({ roots, rootPath: parsed.rootPath });
			return operation(parsed, workspaceRoot, workspaceRoot === roots[0]);
		});
		return jsonResult(result);
	} catch (error: unknown) {
		return toMcpToolError(error);
	}
};

// Every page tool's handler: resolve the open page, or the page pageId names, once; then add `page`
// to the success result unless the operation set its own (Object.hasOwn: the comment tools name the
// page holding the comment). The title is read before the operation so no read after a write can
// fail (a corrupt index already fails in the resolver). page is null when the read found no
// project.json or no entry (a fresh folder, or a race). beforeResolve refuses args the schema
// cannot judge (set_artboard's id characters) before a fresh project is created.
// ensurePanel: the first root and the open page, so a write to another page never moves the panel.
// ponytail: the open-page check reads project.json outside the lock, so a panel page switch between
// this read and the write can give the marker to the page just left or withhold it from the page
// just opened (as the marker could before pageId). Upgrade path: decide inside the write's lock.
export const runOnPage = async <Schema extends PageToolArgsSchema>({
	server,
	tool,
	schema,
	args,
	createIfFresh,
	beforeResolve,
	operation,
}: {
	server: McpServer;
	tool: string;
	schema: Schema;
	args: unknown;
	// A predicate when one tool creates a project for some args only (set_artboard: not a copy).
	createIfFresh: boolean | ((parsed: z.output<Schema>) => boolean);
	beforeResolve?: (parsed: z.output<Schema>) => void;
	operation: (
		parsed: z.output<Schema>,
		page: PageLocation,
		ensurePanel: boolean,
	) => Promise<object>;
}): Promise<CallToolResult> =>
	runQueued({ server, tool, schema, args }, async (parsed, workspaceRoot, isFirstRoot) => {
		beforeResolve?.(parsed);
		const createsProject =
			typeof createIfFresh === 'function' ? createIfFresh(parsed) : createIfFresh;
		const page =
			parsed.pageId === undefined
				? await resolveOpenPage({ workspaceRoot, createIfFresh: createsProject })
				: await resolveRequestedPage({
						workspaceRoot,
						pageId: parsed.pageId,
						createIfFresh: createsProject,
					});
		const project = await readProjectFile(workspaceRoot);
		const summary = pageSummary(project, page.pageId);
		const isOpenPage = project === undefined || project.openPageId === page.pageId;
		const result = await operation(parsed, page, isFirstRoot && isOpenPage);
		return Object.hasOwn(result, 'page') ? result : { ...result, page: summary };
	});
