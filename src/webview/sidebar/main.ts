// First, so theme.css precedes every component's scoped styles in sidebar.css.
import '../ui/theme.css';

import { mount } from 'svelte';

import Sidebar from './Sidebar.svelte';

const mountSidebar = (): void => {
	const target = document.querySelector<HTMLElement>('#svelte-root');
	if (target === null) {
		return;
	}
	const logoSrc = target.dataset.logoSrc ?? '';
	// The shell's fallback line: it stays only when this bundle never runs.
	target.replaceChildren();
	mount(Sidebar, { target, props: { logoSrc } });
};

mountSidebar();
