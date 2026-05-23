import test from "node:test";
import assert from "node:assert/strict";

const runIntegration = /^(1|true|yes|on)$/i.test(process.env.BDLP_RUN_INTEGRATION_TESTS || "");

async function fetchJson(url, options = {}) {
	const response = await fetch(url, {
		...options,
		signal: AbortSignal.timeout(Number(process.env.BDLP_INTEGRATION_TIMEOUT_MS || 8000)),
	});
	const body = await response.text();
	return { response, body };
}

test("Astro auth endpoint responds", { skip: !runIntegration }, async () => {
	const base = (process.env.BDLP_INTEGRATION_ASTRO_URL || process.env.BDLP_ASTRO_URL || "http://127.0.0.1:4321").replace(/\/+$/, "");
	const { response, body } = await fetchJson(`${base}/api/auth/me`);
	assert.equal(response.status, 200);
	assert.match(body, /users_ready/);
});

test("n8n local runtime responds", { skip: !runIntegration || process.env.BDLP_SKIP_N8N_SMOKE === "true" }, async () => {
	const base = (process.env.BDLP_INTEGRATION_N8N_URL || "http://127.0.0.1:5678").replace(/\/+$/, "");
	const { response } = await fetchJson(`${base}/healthz`);
	assert.ok(response.status >= 200 && response.status < 500);
});

test("ComfyUI local runtime responds", { skip: !runIntegration || process.env.BDLP_SKIP_COMFYUI_SMOKE === "true" }, async () => {
	const base = (process.env.BDLP_INTEGRATION_COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/+$/, "");
	const { response, body } = await fetchJson(`${base}/system_stats`);
	assert.equal(response.status, 200);
	assert.match(body, /system/);
});

