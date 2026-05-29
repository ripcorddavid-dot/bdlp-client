(() => {
	function normalizeBasePath(value) {
		const trimmed = String(value || "/").trim();
		if (!trimmed || trimmed === "/") return "";
		return `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
	}

	function normalizeRootPath(path) {
		const base = normalizeBasePath(window.bdlpBasePath || "/");
		if (typeof path !== "string" || !path.startsWith("/")) return path;
		if (!base || path.startsWith(`${base}/`) || path === base) return path;
		return `${base}${path}`;
	}

	function installBasePathFetch() {
		if (window.__bdlpFetchInstalled || !normalizeBasePath(window.bdlpBasePath || "/")) return;
		window.__bdlpFetchInstalled = true;
		const nativeFetch = window.fetch.bind(window);
		window.fetch = (input, init) => {
			if (typeof input === "string") {
				return nativeFetch(normalizeRootPath(input), init);
			}
			return nativeFetch(input, init);
		};
	}

	function sleep(ms) {
		return new Promise((resolve) => window.setTimeout(resolve, ms));
	}

	async function fetchJson(url, options = {}) {
		const response = await fetch(url, options);
		const payload = await response.json().catch(() => ({}));
		if (!response.ok || payload.ok === false) {
			throw new Error(payload.message || `Request failed (${response.status}).`);
		}
		return payload;
	}

	async function pollUntilComplete(options) {
		const {
			fetchStatus,
			isComplete,
			isFailed,
			getFailureMessage,
			onProgress,
			maxAttempts = 180,
			initialDelayMs = 1200,
			maxDelayMs = 2800,
			delayStepMs = 150,
		} = options;

		let delay = initialDelayMs;
		for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
			const payload = await fetchStatus();
			onProgress?.(payload);
			if (isComplete(payload)) return payload;
			if (isFailed(payload)) {
				throw new Error(getFailureMessage(payload));
			}
			await sleep(delay);
			delay = Math.min(maxDelayMs, delay + delayStepMs);
		}

		throw new Error(options.timeoutMessage || "The background job is still running.");
	}

	window.bdlpNormalizeRootPath = normalizeRootPath;
	window.bdlpUrl = normalizeRootPath;
	window.bdlpSleep = sleep;
	window.bdlpFetchJson = fetchJson;
	window.bdlpPollUntil = pollUntilComplete;
	installBasePathFetch();
})();
