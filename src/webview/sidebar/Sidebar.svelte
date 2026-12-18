<script lang="ts">
	import Badge from '../ui/Badge.svelte';
	import Button from '../ui/Button.svelte';
	import Link from '../ui/Link.svelte';
	import AgentCard from './AgentCard.svelte';
	import DesignSkillsCard from './DesignSkillsCard.svelte';
	import { DESIGN_SKILLS } from './designSkills';
	import { SidebarBridge } from './sidebarBridge.svelte';

	// The sidebar's container: owns the bridge and renders what the host last posted.
	type Props = { logoSrc: string };

	let { logoSrc }: Props = $props();

	const ISSUES_URL = 'https://github.com/MarekBombera/vibeboard/issues';
	const CHANGELOG_URL = 'https://github.com/MarekBombera/vibeboard/blob/main/CHANGELOG.md';

	const bridge = new SidebarBridge();

	const current = $derived(bridge.state);
	const showCard = $derived(
		current !== undefined &&
			(current.mcp !== null ||
				current.agents.length > 0 ||
				current.copySetup ||
				current.moreAgents.length > 0 ||
				current.agentRule !== null),
	);
</script>

<div class="sidebar">
	<header class="header">
		{#if logoSrc !== ''}
			<img class="logo" src={logoSrc} alt="" />
		{/if}
		<div class="title">
			<h1 class="wordmark">Vibeboard</h1>
			<p class="meta">
				{#if current !== undefined}
					<span class="version">v{current.version}</span>
				{/if}
				<Badge tone="accent" label="Beta" />
			</p>
		</div>
	</header>
	<div class="open">
		<Button variant="secondary" block icon="artboard" onclick={() => bridge.post({ type: 'sidebar:open' })}
			>Open Vibeboard</Button
		>
		<Button
			variant="secondary"
			block
			icon="window"
			onclick={() => bridge.post({ type: 'sidebar:open-window' })}>Open in new window</Button
		>
		<p class="hint">
			Also in the Command Palette: <span class="command">Vibeboard: Open</span>
		</p>
		<Button
			variant="ghost"
			block
			icon="question"
			onclick={() => bridge.post({ type: 'sidebar:get-started' })}>Get started</Button
		>
	</div>
	{#if current !== undefined && showCard}
		<AgentCard
			mcp={current.mcp}
			agents={current.agents}
			copySetup={current.copySetup}
			moreAgents={current.moreAgents}
			agentRule={current.agentRule}
			onConnect={(agent) => bridge.post({ type: 'sidebar:connect', agent })}
			onCopySetup={() => bridge.post({ type: 'sidebar:copy-setup' })}
			onCopyRule={() => bridge.post({ type: 'sidebar:copy-rule' })}
		/>
	{/if}
	<DesignSkillsCard
		skills={DESIGN_SKILLS}
		installed={current?.installedSkills ?? []}
		onInstall={(skill) => bridge.post({ type: 'sidebar:install-skill', skill })}
	/>
	<footer class="footer">
		<Link href={ISSUES_URL} icon="bug">Report an issue</Link>
		<Link href={CHANGELOG_URL} icon="notes">Changelog</Link>
	</footer>
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: var(--cd-space-16);
		padding: var(--cd-space-12) var(--cd-space-12) var(--cd-space-16);
	}
	.header {
		display: flex;
		align-items: center;
		gap: var(--cd-space-10);
		min-width: 0;
	}
	.logo {
		flex: none;
		width: var(--cd-logo);
		height: var(--cd-logo);
		border-radius: var(--cd-radius-md);
	}
	.title {
		min-width: 0;
	}
	.wordmark {
		margin: 0;
		font-size: var(--cd-fs-lg);
		line-height: var(--cd-lh-lg);
		font-weight: var(--cd-weight-strong);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--cd-space-6);
		margin: 0;
	}
	.version {
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-xs);
		line-height: var(--cd-lh-sm);
	}
	.open {
		display: flex;
		flex-direction: column;
		gap: var(--cd-space-6);
	}
	.hint {
		margin: 0;
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-xs);
		line-height: var(--cd-lh-sm);
	}
	/* The command name wraps as one unit, never mid-name. */
	.command {
		display: inline-block;
		color: var(--cd-fg);
	}
	.footer {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--cd-space-6);
	}
</style>
