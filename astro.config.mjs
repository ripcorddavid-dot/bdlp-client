// @ts-check
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

function normalizeBasePath(value) {
	const trimmed = String(value || '').trim();
	if (!trimmed || trimmed === '/') return '/';
	return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`;
}

const basePath = normalizeBasePath(process.env.BDLP_BASE_PATH);

// https://astro.build/config
export default defineConfig({
	base: basePath,
	output: 'server',
	adapter: node({
		mode: 'standalone',
	}),
	vite: {
		cacheDir: process.env.BDLP_VITE_CACHE_DIR || '.codex-tmp/vite-cache',
		resolve: {
			alias: {
				'astro/entrypoints/prerender': fileURLToPath(new URL('./node_modules/astro/dist/entrypoints/prerender.js', import.meta.url)),
			},
		},
	},
});
