import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite-plus';

// The sidebar's own bundle and folder (12f-D3): vite.webview.config.ts allows one input, and a shared
// outDir with emptyOutDir would wipe the other bundle.
export default defineConfig({
	plugins: [svelte()],
	base: './',
	build: {
		outDir: 'dist/sidebar',
		emptyOutDir: true,
		sourcemap: true,
		modulePreload: false,
		cssCodeSplit: false,
		rollupOptions: {
			input: 'src/webview/sidebar/main.ts',
			output: {
				entryFileNames: 'sidebar.js',
				assetFileNames: 'sidebar.css',
				codeSplitting: false,
			},
		},
	},
});
