import { MAX_FRAME_ASSETS } from '../disk/layout';
import { assetName } from './assetUrls';
import {
	CANVAS_RUNTIME_ATTRIBUTE,
	FRAME_MODE_ATTRIBUTE,
	type FrameMode,
} from './frame/frameMessages';

// Second policy on top of the inherited chrome CSP (a request must pass both). Artboard JS can read
// the chrome nonce and stamp it on a new <script src>, so this inline-only policy is what stops
// every remote script, style, image, font or fetch. Images and media load only from data: (the
// chrome's asset copies, assetUrls.ts) and blob: (artboard JS's own media); it names no origin, so
// the frame fetches nothing.
// ponytail: Chromium's CSP does not govern WebRTC or DNS prefetch hints; the sandbox (opaque
// origin, no VS Code API) is the wall that matters. Upgrade path: none short of a network proxy.
const FRAME_CSP =
	"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:";

// Static references the stamp rewrites to the chrome's data: copy; nothing else (no inline style
// attribute: Edit saves its text, so a rewritten URL there would reach disk).
// <audio> stays out (spec): a <source> counts only inside <video> or <picture>.
const SRC_SELECTOR = 'img[src], video[src], video > source[src], picture > source[src]';
const POSTER_SELECTOR = 'video[poster]';
const SRCSET_SELECTOR = 'img[srcset], picture > source[srcset]';
// ponytail: CSS escapes in a url() are not decoded. Upgrade path: a CSS tokenizer.
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi;
const ASCII_WHITESPACE = /[\t\n\f\r ]/;

// ponytail: a srcset URL holding a comma splits wrongly. Upgrade path: the HTML srcset parser.
const srcsetCandidates = (value: string): { url: string; descriptor: string }[] =>
	value
		.split(',')
		.map((candidate) => candidate.trim())
		.filter((candidate) => candidate !== '')
		.map((candidate) => {
			const space = candidate.search(ASCII_WHITESPACE);
			return space === -1
				? { url: candidate, descriptor: '' }
				: { url: candidate.slice(0, space), descriptor: candidate.slice(space).trim() };
		});

const cssUrlValue = (groups: (string | undefined)[]): string =>
	groups[0] ?? groups[1] ?? groups[2] ?? '';

// Every reference under `root`, each loaded once; the map holds only the ones that got a copy.
const loadReferences = async ({
	root,
	loadAsset,
}: {
	root: Element;
	loadAsset: (ref: string) => Promise<string | undefined>;
}): Promise<Map<string, string>> => {
	const refs = new Set<string>();
	for (const element of root.querySelectorAll(SRC_SELECTOR)) {
		refs.add(element.getAttribute('src') ?? '');
	}
	for (const element of root.querySelectorAll(POSTER_SELECTOR)) {
		refs.add(element.getAttribute('poster') ?? '');
	}
	for (const element of root.querySelectorAll(SRCSET_SELECTOR)) {
		for (const { url } of srcsetCandidates(element.getAttribute('srcset') ?? '')) {
			refs.add(url);
		}
	}
	for (const style of root.querySelectorAll('style')) {
		for (const match of (style.textContent ?? '').matchAll(CSS_URL)) {
			refs.add(cssUrlValue(match.slice(1)));
		}
	}
	// The cap counts asset files, so a remote or data: reference, or a repeat of one file
	// (`./assets/a.png?v=2`), takes no slot; a reference past it stays as written (broken).
	const names = new Set<string>();
	const assetRefs = [...refs].filter((ref) => {
		const name = assetName(ref);
		if (name === undefined || (!names.has(name) && names.size >= MAX_FRAME_ASSETS)) {
			return false;
		}
		names.add(name);
		return true;
	});
	const loaded = await Promise.all(
		assetRefs.map(async (ref) => [ref, await loadAsset(ref)] as const),
	);
	return new Map(
		loaded.filter((entry): entry is readonly [string, string] => entry[1] !== undefined),
	);
};

const rewriteReferences = ({
	root,
	copies,
}: {
	root: Element;
	copies: Map<string, string>;
}): void => {
	for (const [selector, attribute] of [
		[SRC_SELECTOR, 'src'],
		[POSTER_SELECTOR, 'poster'],
	] as const) {
		for (const element of root.querySelectorAll(selector)) {
			const copy = copies.get(element.getAttribute(attribute) ?? '');
			if (copy !== undefined) {
				element.setAttribute(attribute, copy);
			}
		}
	}
	for (const element of root.querySelectorAll(SRCSET_SELECTOR)) {
		const candidates = srcsetCandidates(element.getAttribute('srcset') ?? '');
		if (candidates.some(({ url }) => copies.has(url))) {
			element.setAttribute(
				'srcset',
				candidates
					.map(({ url, descriptor }) =>
						[copies.get(url) ?? url, descriptor].filter((part) => part !== '').join(' '),
					)
					.join(', '),
			);
		}
	}
	for (const style of root.querySelectorAll('style')) {
		const text = style.textContent ?? '';
		const rewritten = text.replace(CSS_URL, (match, ...groups: (string | undefined)[]) => {
			const copy = copies.get(cssUrlValue(groups.slice(0, 3)));
			return copy === undefined ? match : `url("${copy}")`;
		});
		if (rewritten !== text) {
			style.textContent = rewritten;
		}
	}
};

// Nonces every artboard script and style (the blob frame inherits the chrome's nonce CSP), strips
// every meta http-equiv so the artboard cannot loosen or stack policies, rewrites each static asset
// reference to the data: URL `loadAsset` gives it (undefined leaves it as written), and adds
// FRAME_CSP and the canvas runtime (started in `mode`). Blob copy only: disk and export HTML never
// see any of it.
export const stampArtboardHtml = async ({
	html,
	nonce,
	runtimeSource,
	mode,
	loadAsset,
}: {
	html: string;
	nonce: string;
	runtimeSource: string;
	mode: FrameMode;
	loadAsset: (ref: string) => Promise<string | undefined>;
}): Promise<string> => {
	// A <style> connected to any document, even a DOMParser one, is checked against the chrome CSP
	// before it has the nonce, and logs a violation. So the artboard parses into a detached <html>.
	// Its document has no browsing context, so nothing in it runs or loads. A fragment parse drops
	// the <html> tag's attributes, so DOMParser reads them from the text before head, body or style.
	// ponytail: an <html> tag after those, or a leading comment naming one, loses its attributes;
	// upgrade path: a real tokenizer (parse5).
	const beforeContent = html.search(/<(?:head|body|style)\b/i);
	const root = new DOMParser().parseFromString(
		beforeContent === -1 ? html : html.slice(0, beforeContent),
		'text/html',
	).documentElement;
	root.remove();
	root.innerHTML = html;
	const parsed = root.ownerDocument;
	for (const element of root.querySelectorAll('meta[http-equiv]')) {
		element.remove();
	}
	rewriteReferences({ root, copies: await loadReferences({ root, loadAsset }) });
	for (const element of root.querySelectorAll('script, style')) {
		element.setAttribute('nonce', nonce);
	}
	for (const element of root.querySelectorAll(`script[${CANVAS_RUNTIME_ATTRIBUTE}]`)) {
		element.remove();
	}
	// Before any artboard script, so a design cannot tamper with window.parent or the wheel
	// listener before the runtime captures them.
	const runtimeScript = parsed.createElement('script');
	runtimeScript.setAttribute('nonce', nonce);
	runtimeScript.setAttribute(CANVAS_RUNTIME_ATTRIBUTE, '');
	// The chrome's mode at stamp time: a click before the cd:mode answering cd:ready lands acts in it.
	runtimeScript.setAttribute(FRAME_MODE_ATTRIBUTE, mode);
	runtimeScript.textContent = runtimeSource;
	// Head order: the artboard's meta charset (moved up, so the encoding stays in the first bytes),
	// then FRAME_CSP, then the runtime, then everything else. The policy must come before every
	// artboard script: a script parsed before it runs unrestricted and could inject a nonce'd
	// <script src> before the policy applies.
	const policyMeta = parsed.createElement('meta');
	policyMeta.setAttribute('http-equiv', 'Content-Security-Policy');
	policyMeta.setAttribute('content', FRAME_CSP);
	const head = root.querySelector('head') ?? root;
	head.prepend(policyMeta, runtimeScript);
	const charsetMeta = root.querySelector('meta[charset]');
	if (charsetMeta !== null) {
		head.prepend(charsetMeta);
	}
	return `<!DOCTYPE html>${root.outerHTML}`;
};
