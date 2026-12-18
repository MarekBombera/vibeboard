<script lang="ts">
	import Badge from '../ui/Badge.svelte';
	import Button from '../ui/Button.svelte';
	import Card from '../ui/Card.svelte';
	import Link from '../ui/Link.svelte';
	import { creditLine, type DesignSkill } from './designSkills';

	// The "Design skills" card (13q): the shipped list, each with its full credit; Install only asks.
	type Props = {
		skills: readonly DesignSkill[];
		/** Ids the host found installed. */
		installed: readonly string[];
		onInstall: (id: string) => void;
	};

	let { skills, installed, onInstall }: Props = $props();
	const headingId = $props.id();
</script>

<Card heading="Design skills" {headingId}>
	<p class="note">
		These skills shape design quality inside a frame. Install types the skill's command in a
		terminal, and you press Enter. Vibeboard never downloads or bundles them.
	</p>
	<ul class="rows">
		{#each skills as skill (skill.id)}
			{@const isInstalled = installed.includes(skill.id)}
			<li class="row">
				<span class="label">{skill.name}</span>
				<span class="status">
					{#if isInstalled}
						<Badge tone="success" icon="check" label="Installed" />
					{/if}
					<Badge tone="neutral" label={skill.license} />
				</span>
				<p class="note">{skill.summary}</p>
				<p class="note">{creditLine(skill)}</p>
				<span class="actions">
					<Link href={skill.githubUrl} aria-label="{skill.name} on GitHub">GitHub</Link>
					<!-- One button, so a refresh that flips the row keeps keyboard focus. -->
					<Button
						variant={isInstalled ? 'ghost' : 'secondary'}
						size="sm"
						aria-label={isInstalled ? `Install again: ${skill.name}` : `Install ${skill.name}`}
						onclick={() => onInstall(skill.id)}>{isInstalled ? 'Install again' : 'Install'}</Button
					>
				</span>
			</li>
		{/each}
	</ul>
</Card>

<style>
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}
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
		gap: var(--cd-space-6);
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
	.note {
		flex: 1 0 100%;
		margin: 0;
		color: var(--cd-fg-2);
		font-size: var(--cd-fs-sm);
		line-height: var(--cd-lh-sm);
	}
</style>
