<script lang="ts">
	import { untrack } from 'svelte';

	import {
		formatHex,
		type Hsva,
		hsvaToRgba,
		parseHex,
		type Rgba,
		rgbaToHsva,
		stepValue,
	} from '../colorMath';
	import { readCssColor } from '../cssColor';
	import { historyShortcut } from '../shortcuts';
	import IconButton from './IconButton.svelte';

	// The colour field's swatch and its picker popover, drawn in the panel's theme. Every change
	// previews through oninput (the field's draft); closing commits once, so one open is one save
	// and one undo step. Escape commits here (Undo reverts), unlike the text box's Escape.
	type Props = {
		// The field's id: names the popover and its anchor.
		id: string;
		// A CSS colour to paint, or empty.
		swatch: string;
		none: boolean;
		// The field's draft or inline text: the start colour when it is hex.
		value: string;
		pickerName: string;
		recentColors: readonly string[];
		// `${frameId}:${sourceNumber}` of the picked element: a new one closes the picker.
		pickKey: string;
		oninput: (value: string) => void;
		oncommit: () => void;
		// Ends the field's open draft unsaved and reverts its preview (none left: nothing happens).
		onrevert: () => void;
	};

	let {
		id,
		swatch,
		none,
		value,
		pickerName,
		recentColors,
		pickKey,
		oninput,
		oncommit,
		onrevert,
	}: Props = $props();

	type EyeDropperApi = { open: () => Promise<{ sRGBHex: string }> };
	const EyeDropperClass: unknown = Reflect.get(window, 'EyeDropper');
	const eyeDropper =
		typeof EyeDropperClass === 'function'
			? (): EyeDropperApi => Reflect.construct(EyeDropperClass, [])
			: undefined;

	const popoverId = $derived(`${id}-picker`);
	const anchor = $derived(`--cd-color-anchor-${id.replaceAll(/[^\w-]/g, '-')}`);

	let button: HTMLButtonElement | undefined = $state();
	let popover: HTMLDivElement | undefined = $state();
	let area: HTMLDivElement | undefined = $state();

	let hsva: Hsva = $state.raw({ hue: 0, saturation: 0, value: 0, alpha: 1 });
	// Per open: the colour it started from, whether a change left it, and the pick it opened on.
	let startHex = '';
	let changed = false;
	let openKey: string | undefined;
	// One preview per animation frame while dragging.
	let frame: number | undefined;
	let pending: string | undefined;

	const current = $derived(hsvaToRgba(hsva));
	const opaque = $derived(formatHex({ ...current, alpha: 1 }));
	const hueColor = $derived(`hsl(${hsva.hue} 100% 50%)`);
	const percent = (fraction: number): number => Math.round(fraction * 100);

	const BLACK: Rgba = { red: 0, green: 0, blue: 0, alpha: 1 };

	// A grey (or black) has no hue of its own: keep the one the controls hold.
	const fromRgba = (rgba: Rgba): Hsva => {
		const next = rgbaToHsva(rgba);
		return next.saturation === 0 || next.value === 0 ? { ...next, hue: hsva.hue } : next;
	};

	const cancelFrame = (): void => {
		if (frame !== undefined) {
			cancelAnimationFrame(frame);
			frame = undefined;
		}
	};

	// The flush rule: any close or teardown first sends the latest drag preview.
	const flush = (): void => {
		cancelFrame();
		if (pending !== undefined) {
			const hex = pending;
			pending = undefined;
			oninput(hex);
		}
	};

	const update = (next: Hsva, timing: 'now' | 'frame'): void => {
		hsva = next;
		const hex = formatHex(hsvaToRgba(next));
		if (hex !== startHex) {
			changed = true;
		}
		if (!changed) {
			return;
		}
		pending = hex;
		if (timing === 'now') {
			flush();
		} else {
			frame ??= requestAnimationFrame(() => {
				frame = undefined;
				flush();
			});
		}
	};

	const isOpen = (): boolean => popover?.matches(':popover-open') === true;

	const hide = (): void => {
		if (isOpen()) {
			popover?.hidePopover();
		}
	};

	// beforetoggle, not toggle: toggle is queued and can land after the first key or close, while
	// this runs synchronously inside showPopover / hidePopover / a light dismiss.
	const handleToggle = (event: ToggleEvent): void => {
		if (event.newState === 'open') {
			const start = parseHex(value) ?? (none ? undefined : readCssColor(swatch)) ?? BLACK;
			hsva = rgbaToHsva(start);
			startHex = formatHex(start);
			changed = false;
			pending = undefined;
			openKey = pickKey;
			return;
		}
		openKey = undefined;
		flush();
		if (changed) {
			changed = false;
			oncommit();
		}
	};

	// Focus waits for toggle: the popover is not shown yet during beforetoggle.
	const focusOnOpen = (event: ToggleEvent): void => {
		if (event.newState === 'open' && isOpen() && popover?.contains(document.activeElement) !== true) {
			area?.focus();
		}
	};

	// A new pick closes the picker (its toggle commits). The same element re-posts on every preview
	// and focus refresh, so only the key counts.
	$effect(() => {
		const key = pickKey;
		untrack(() => {
			if (openKey !== undefined && key !== openKey) {
				// The old element's draft is already committed (#settleDrafts): a pending preview
				// would land on the new pick.
				cancelFrame();
				pending = undefined;
				changed = false;
				hide();
			}
		});
	});

	// Removed while open (leaving Edit mode): no toggle fires, so commit here. A preview still
	// waiting for its frame is dropped, not sent: after a page switch the drafts are gone, and sending
	// it would open a new one (F-488).
	$effect(
		() => () => {
			cancelFrame();
			pending = undefined;
			if (changed) {
				changed = false;
				oncommit();
			}
		},
	);

	// Undo / redo inside the picker: the page's window capture listener (registered first) has run.
	// When it stepped, it committed the draft; when nothing could step, the draft is still open, so
	// revert it. Either way this closes without a save.
	// Focus on the swatch while open counts too: the picker would otherwise show a stale colour.
	const handleWindowKeydown = (event: KeyboardEvent): void => {
		const target = event.target;
		if (
			!(target instanceof Node) ||
			!(popover?.contains(target) === true || (isOpen() && button?.contains(target) === true))
		) {
			return;
		}
		if (historyShortcut(event) !== undefined) {
			changed = false;
			cancelFrame();
			pending = undefined;
			onrevert();
			hide();
		}
	};

	// The picker owns its keys: no page shortcut fires from inside it.
	const handlePopoverKeydown = (event: KeyboardEvent): void => {
		if (event.key === 'Tab') {
			return;
		}
		event.stopPropagation();
		if (event.key === 'Escape' && !event.isComposing) {
			event.preventDefault();
			hide();
			button?.focus();
		}
	};

	const handleFocusOut = (event: FocusEvent): void => {
		const next = event.relatedTarget;
		if (next instanceof Node && (popover?.contains(next) === true || button?.contains(next) === true)) {
			return;
		}
		hide();
	};

	const step = (event: KeyboardEvent, current: number, max: number): number | undefined => {
		const next = stepValue({ value: current, key: event.key, shift: event.shiftKey, min: 0, max });
		if (next !== undefined) {
			event.preventDefault();
		}
		// A key at a bound changes nothing: updating would round a dragged fractional value (F-488).
		return next === current ? undefined : next;
	};

	const SATURATION_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

	const handleAreaKey = (event: KeyboardEvent): void => {
		if (SATURATION_KEYS.has(event.key)) {
			const next = step(event, percent(hsva.saturation), 100);
			if (next !== undefined) {
				update({ ...hsva, saturation: next / 100 }, 'now');
			}
			return;
		}
		const next = step(event, percent(hsva.value), 100);
		if (next !== undefined) {
			update({ ...hsva, value: next / 100 }, 'now');
		}
	};

	const handleHueKey = (event: KeyboardEvent): void => {
		const next = step(event, Math.round(hsva.hue), 360);
		if (next !== undefined) {
			update({ ...hsva, hue: next }, 'now');
		}
	};

	const handleAlphaKey = (event: KeyboardEvent): void => {
		const next = step(event, percent(hsva.alpha), 100);
		if (next !== undefined) {
			update({ ...hsva, alpha: next / 100 }, 'now');
		}
	};

	const clamp = (fraction: number): number => Math.min(1, Math.max(0, fraction));

	// Pointer down captures; moves while captured follow it. `apply` reads the position as 0-1.
	const drag =
		(apply: (x: number, y: number) => Hsva) =>
		(event: PointerEvent): void => {
			const target = event.currentTarget;
			if (!(target instanceof HTMLElement)) {
				return;
			}
			if (event.type === 'pointerdown') {
				// The primary button only: a right-click opens no drag and sets no colour.
				if (event.button !== 0) {
					return;
				}
				target.setPointerCapture(event.pointerId);
			} else if (!target.hasPointerCapture(event.pointerId)) {
				return;
			}
			const rect = target.getBoundingClientRect();
			update(
				apply(
					clamp((event.clientX - rect.left) / rect.width),
					clamp((event.clientY - rect.top) / rect.height),
				),
				'frame',
			);
		};

	const dragArea = drag((x, y) => ({ ...hsva, saturation: x, value: 1 - y }));
	const dragHue = drag((x) => ({ ...hsva, hue: x * 360 }));
	const dragAlpha = drag((x) => ({ ...hsva, alpha: x }));

	const useColor = (hex: string): void => {
		const rgba = parseHex(hex);
		if (rgba !== undefined) {
			update(fromRgba(rgba), 'now');
		}
	};

	// ponytail: a refused or cancelled eyedropper (Escape, a platform refusal) changes nothing and
	// logs nothing: the chrome has no log channel. Upgrade: a chrome log message.
	const pickFromScreen = (): void => {
		eyeDropper?.()
			.open()
			.then(
				(result) => {
					// Closed, or another element picked, while the eyedropper was open.
					if (!isOpen() || openKey !== pickKey) {
						return;
					}
					const rgba = parseHex(result.sRGBHex);
					if (rgba !== undefined) {
						update(fromRgba({ ...rgba, alpha: hsva.alpha }), 'now');
					}
				},
				() => undefined,
			);
	};
</script>

<svelte:window onkeydowncapture={handleWindowKeydown} />

<button
	bind:this={button}
	type="button"
	class={['swatch', 'field-swatch', { none }]}
	aria-label={pickerName}
	popovertarget={popoverId}
	data-cd-color-swatch
	style:anchor-name={anchor}
>
	<span class="paint" style:background-color={none ? undefined : swatch}></span>
</button>
<div
	bind:this={popover}
	id={popoverId}
	class="picker"
	popover="auto"
	role="dialog"
	aria-label={pickerName}
	tabindex="-1"
	data-cd-color-picker
	style:position-anchor={anchor}
	onbeforetoggle={handleToggle}
	ontoggle={focusOnOpen}
	onkeydown={handlePopoverKeydown}
	onfocusout={handleFocusOut}
>
	<div
		bind:this={area}
		class="area"
		role="slider"
		tabindex="0"
		aria-label="Saturation and brightness"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={percent(hsva.saturation)}
		aria-valuetext={`Saturation ${percent(hsva.saturation)}%, brightness ${percent(hsva.value)}%`}
		style:background-color={hueColor}
		onpointerdown={dragArea}
		onpointermove={dragArea}
		onkeydown={handleAreaKey}
	>
		<span
			class="thumb"
			style:left={`${hsva.saturation * 100}%`}
			style:top={`${(1 - hsva.value) * 100}%`}
		></span>
	</div>
	<div
		class="track hue"
		role="slider"
		tabindex="0"
		aria-label="Hue"
		aria-valuemin={0}
		aria-valuemax={360}
		aria-valuenow={Math.round(hsva.hue)}
		aria-valuetext={`${Math.round(hsva.hue)}°`}
		onpointerdown={dragHue}
		onpointermove={dragHue}
		onkeydown={handleHueKey}
	>
		<span class="thumb" style:left={`${(hsva.hue / 360) * 100}%`}></span>
	</div>
	<div
		class="track alpha"
		role="slider"
		tabindex="0"
		aria-label="Colour opacity"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={percent(hsva.alpha)}
		aria-valuetext={`${percent(hsva.alpha)}%`}
		style:--picker-opaque={opaque}
		onpointerdown={dragAlpha}
		onpointermove={dragAlpha}
		onkeydown={handleAlphaKey}
	>
		<span class="thumb" style:left={`${hsva.alpha * 100}%`}></span>
	</div>
	{#if eyeDropper !== undefined || recentColors.length > 0}
		<div class="tools">
			{#if eyeDropper !== undefined}
				<IconButton icon="eyedropper" label="Pick a colour from the screen" onclick={pickFromScreen} />
			{/if}
			{#if recentColors.length > 0}
				<div class="recent">
					{#each recentColors as hex (hex)}
						<button type="button" class="swatch" aria-label={`Use ${hex}`} onclick={() => useColor(hex)}>
							<span class="paint" style:background-color={hex}></span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* A swatch: the checkerboard shows through a translucent colour; the ring gives a colour the
	   field's own colour a shape. */
	.swatch {
		position: relative;
		flex: none;
		box-sizing: border-box;
		width: var(--cd-swatch);
		height: var(--cd-swatch);
		padding: 0;
		border: 0;
		border-radius: var(--cd-kbd-radius);
		background-image: var(--cd-checker);
		background-size: var(--cd-checker-size) var(--cd-checker-size);
		cursor: pointer;
	}
	.field-swatch {
		margin-inline-start: var(--cd-space-2);
	}
	.swatch:focus-visible {
		outline: var(--cd-focus-ring);
		outline-offset: 1px;
	}
	.paint {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px var(--cd-frame-edge);
	}
	/* No colour: an empty well with a slash in the secondary text colour, not the error red. */
	.swatch.none {
		background-image: none;
	}
	.none .paint {
		background: linear-gradient(
			to top right,
			transparent calc(50% - 0.5px),
			var(--cd-fg-2) calc(50% - 0.5px),
			var(--cd-fg-2) calc(50% + 0.5px),
			transparent calc(50% + 0.5px)
		);
	}
	.picker {
		box-sizing: border-box;
		width: var(--cd-picker-width);
		padding: var(--cd-space-8);
		border: 0;
		border-radius: var(--cd-radius-md);
		background: var(--cd-bg-widget);
		color: var(--cd-fg);
		box-shadow: var(--cd-shadow-widget);
	}
	.picker:popover-open {
		display: flex;
		flex-direction: column;
		gap: var(--cd-space-8);
	}
	/* Without anchor positioning the popover keeps the browser's centred placement. */
	@supports (position-area: block-end) {
		.picker {
			inset: auto;
			margin: 0;
			margin-block-start: var(--cd-space-2);
			position-area: block-end span-inline-start;
			position-try-fallbacks:
				flip-block,
				flip-inline,
				flip-block flip-inline;
		}
	}
	.area,
	.track {
		position: relative;
		border-radius: var(--cd-radius-sm);
		touch-action: none;
		cursor: pointer;
	}
	.area {
		height: var(--cd-picker-area-height);
		background-image: var(--cd-picker-brightness), var(--cd-picker-saturation);
	}
	.track {
		height: var(--cd-picker-track-height);
		/* The thumb's half on either end stays inside the popover's padding. */
		margin-inline: calc(var(--cd-picker-thumb) / 2);
	}
	.hue {
		background-image: var(--cd-picker-hue);
	}
	.alpha {
		background-image: linear-gradient(to right, transparent, var(--picker-opaque)), var(--cd-checker);
		background-size:
			100% 100%,
			var(--cd-checker-size) var(--cd-checker-size);
	}
	.area:focus-visible,
	.track:focus-visible {
		outline: var(--cd-focus-ring);
		outline-offset: 1px;
	}
	.thumb {
		position: absolute;
		top: 50%;
		box-sizing: border-box;
		width: var(--cd-picker-thumb);
		height: var(--cd-picker-thumb);
		border: 2px solid var(--cd-picker-thumb-edge);
		border-radius: 50%;
		box-shadow: var(--cd-picker-thumb-shadow);
		translate: -50% -50%;
		pointer-events: none;
	}
	.tools {
		display: flex;
		align-items: center;
		gap: var(--cd-space-8);
	}
	.recent {
		display: flex;
		flex-wrap: wrap;
		gap: var(--cd-space-4);
	}
</style>
