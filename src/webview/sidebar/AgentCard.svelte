<script lang="ts">
	import Badge from '../ui/Badge.svelte';
	import type { BadgeProps } from '../ui/badge';
	import Button from '../ui/Button.svelte';
	import Link from '../ui/Link.svelte';
	import type { SidebarAgentRow, SidebarStateMessage } from './sidebarMessages';

	// The "Connect your agent" card: the host decides which rows exist (12f-D5); this only draws them.
	type Props = {
		mcp: SidebarStateMessage['mcp'];
		agents: readonly SidebarAgentRow[];
		copySetup: boolean;
		moreAgents: readonly string[];
		agentRule: SidebarStateMessage['agentRule'];
		onConnect: (agent: string) => void;
		onCopySetup: () => void;
		onCopyRule: () => void;
	};

	let {
		mcp,
		agents,
		copySetup,
		moreAgents,
		agentRule,
		onConnect,
		onCopySetup,
		onCopyRule,
	}: Props = $props();

	const headingId = $props.id();

	const QUICK_START_URL = 'https://github.com/MarekBombera/vibeboard#quick-start';
	const BY_HAND_URL = 'https://github.com/MarekBombera/vibeboard#use-with-any-agent';

	const AGENT_BADGES = {
		current: { tone: 'success', icon: 'check', label: 'Set up' },
		stale: { tone: 'warning', icon: 'warning', label: 'Out of date' },
		found: { tone: 'neutral', label: 'Not connected' },
		missing: { tone: 'neutral', label: 'CLI not found' },
	} as const satisfies Record<SidebarAgentRow['status'], BadgeProps>;
</script>

<section class="card" aria-labelledby={headingId}>
	<h2 class="heading" id={headingId}>Connect your agent</h2>
	<ul class="rows">
		{#if mcp !== null}
			<li class="row">
				<span class="label">MCP server</span>
				<span class="status">
					{#if mcp === 'registered'}
						<Badge tone="success" icon="dot" label="Registered" />
					{:else}
						<Badge tone="warning" icon="warning" label="Not registered" />
					{/if}
				</span>
				{#if mcp === 'registered'}
					<p class="note">
						If your agent does not see it, allow it in the editor's MCP settings. <Link
							href={QUICK_START_URL}>Quick start</Link
						>
					</p>
				{:else}
					<p class="note">
						Check the Output panel: Vibeboard, or <Link href={BY_HAND_URL}
							>add it to your agent by hand</Link
						>.
					</p>
				{/if}
			</li>
		{/if}
		{#each agents as row (row.agent)}
			<li class="row">
				<span class="label">{row.label}</span>
				<span class="status"><Badge {...AGENT_BADGES[row.status]} /></span>
				{#if row.status === 'stale'}
					<span class="actions">
						<Button
							variant="primary"
							size="sm"
							aria-label="Reconnect {row.label}"
							onclick={() => onConnect(row.agent)}>Reconnect</Button
						>
					</span>
				{:else if row.status === 'found'}
					<span class="actions">
						<Button
							variant="primary"
							size="sm"
							aria-label="Connect {row.label}"
							onclick={() => onConnect(row.agent)}>Connect</Button
						>
					</span>
				{:else if row.status === 'missing'}
					<span class="actions">
						{#if row.installUrl !== undefined}
							<Link href={row.installUrl} aria-label="Install {row.label}">Install</Link>
						{/if}
						<Button
							variant="ghost"
							size="sm"
							aria-label="Connect anyway: {row.label}"
							onclick={() => onConnect(row.agent)}>Connect anyway</Button
						>
					</span>
				{/if}
			</li>
		{/each}
		{#if moreAgents.length > 0}
			<li class="row">
				<p class="note">
					Also supported when installed:
					{#each moreAgents as name, index (name)}
						{@const last = index === moreAgents.length - 1}
						<span class="name">{name}{last ? '' : ','}</span>{last ? '' : ' '}
					{/each}
				</p>
			</li>
		{/if}
		{#if agentRule !== null}
			<li class="row">
				<span class="label">Agent rule</span>
				<span class="status">
					{#if agentRule === 'found'}
						<Badge tone="success" icon="check" label="Found" />
					{:else}
						<Badge tone="neutral" label="Not found" />
					{/if}
				</span>
				{#if agentRule === 'missing'}
					<p class="note">Add it to AGENTS.md or CLAUDE.md so agents always use Vibeboard.</p>
					<span class="actions">
						<Button variant="secondary" size="sm" aria-label="Copy rule for agents" onclick={onCopyRule}
							>Copy rule</Button
						>
					</span>
				{/if}
			</li>
		{/if}
		{#if copySetup}
			<li class="row">
				<span class="label">Other agents</span>
				<span class="status">
					<Button variant="secondary" size="sm" onclick={onCopySetup}>Copy MCP setup</Button>
				</span>
			</li>
		{/if}
	</ul>
</section>

<style>
	.card {
		padding: var(--cd-space-10) var(--cd-space-12) var(--cd-space-2);
		border: 1px solid var(--cd-edge);
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-card);
	}
	.heading {
		margin: 0 0 var(--cd-space-2);
		font-size: var(--cd-fs-md);
		line-height: var(--cd-lh-md);
		font-weight: var(--cd-weight-strong);
	}
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* Label left, status right; the status, then the action, wrap under the label when the view is
	   too narrow, and stay right-aligned so every status reads down one column. */
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--cd-space-6) var(--cd-space-8);
		padding: var(--cd-space-8) 0;
	}
	.row + .row {
		border-top: 1px solid var(--cd-divider);
	}
	.label {
		flex: 1 1 auto;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.status {
		display: flex;
		margin-left: auto;
	}
	.actions {
		display: flex;
		flex: 1 0 100%;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--cd-space-4) var(--cd-space-12);
	}
	/* An agent name and its comma wrap as one unit, never mid-name (12f-D11). */
	.name {
		display: inline-block;
	}
	.note {
		flex: 1 0 100%;
		margin: 0;
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-sm);
		line-height: var(--cd-lh-sm);
	}
</style>
