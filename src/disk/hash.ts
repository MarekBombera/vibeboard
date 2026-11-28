import { createHash } from 'node:crypto';

import { HASH_PREFIX } from './layout';

export const normalizeHash = (hash: string): string =>
	`${HASH_PREFIX}${hash.slice(HASH_PREFIX.length).toLowerCase()}`;

export const hashHtml = (html: string): string =>
	`${HASH_PREFIX}${createHash('sha256').update(html, 'utf8').digest('hex')}`;
