export const VIBEBOARD_MCP_SERVER_NAME = 'vibeboard' as const;

export const VIBEBOARD_WORKSPACE_ROOT_ENV = 'VIBEBOARD_WORKSPACE_ROOT' as const;

export const VIBEBOARD_WORKSPACE_ROOTS_ENV = 'VIBEBOARD_WORKSPACE_ROOTS' as const;

// VS Code MCP server list label; the provider id is VIBEBOARD_MCP_SERVER_NAME (package.json).
export const VIBEBOARD_MCP_LABEL = 'Vibeboard' as const;

// Both `vp pack` bundles replace `process.env.VIBEBOARD_VERSION` with package.json's version at
// build time (vite.config.ts `define`); unbundled runs (tests) see the fallback.
export const VIBEBOARD_VERSION = process.env.VIBEBOARD_VERSION ?? '0.0.0';
