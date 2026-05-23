(() => {
	const appSelector = ".bdlp-agent-app";
	const actionSelector = [
		"button",
		".button",
		".bdlp-link-button",
		".bdlp-tab-button",
		".bdlp-filter-chip",
		".bdlp-mini-tab",
		".bdlp-icon-button",
		".bdlp-ai-field-button",
		".button-link-delete",
	].join(",");
	const fieldSelector = "input, select, textarea";
	const loadingPattern = /\b(saving|generating|publishing|sending|loading|verifying|running|scanning|processing|uploading|deleting|applying)\b/i;
	const successPattern = /\b(saved|created|updated|verified|published|sent|generated|uploaded|deleted|complete|ready|applied)\b/i;
	const warningPattern = /\b(missing|needs|blocked|required|login|past due|review)\b/i;
	const errorPattern = /\b(error|failed|could not|invalid|denied|unavailable|not found)\b/i;
	const statusAliases = new Map([
		["ready", "ready"],
		["n8n ready", "ready"],
		["verified", "ready"],
		["complete", "complete"],
		["completed", "complete"],
		["needs login", "needs-login"],
		["needs_login", "needs-login"],
		["missing credentials", "missing"],
		["review", "review"],
		["in review", "review"],
		["approved", "approved"],
		["failed", "failed"],
		["blocked", "blocked"],
		["queued", "queued"],
		["running", "running"],
		["sending", "sending"],
		["published", "published"],
	]);

	const formSnapshots = new WeakMap();
	const formTimers = new WeakMap();
	const lastChangedField = new WeakMap();
	const liveText = new WeakMap();
	const panelState = new WeakMap();

	function onReady(callback) {
		if (document.readyState === "loading") {
			document.addEventListener("DOMContentLoaded", callback, { once: true });
			return;
		}
		callback();
	}

	function getApp() {
		return document.querySelector(appSelector);
	}

	function cleanText(value) {
		return String(value || "").replace(/\s+/g, " ").trim();
	}

	function resolveMessageType(message) {
		if (errorPattern.test(message)) return "error";
		if (warningPattern.test(message)) return "warning";
		if (successPattern.test(message)) return "success";
		return "info";
	}

	function ensureToastRegion() {
		let region = document.querySelector(".bdlp-toast-region");
		if (region) return region;
		region = document.createElement("div");
		region.className = "bdlp-toast-region";
		region.setAttribute("role", "status");
		region.setAttribute("aria-live", "polite");
		document.body.append(region);
		return region;
	}

	function dismissToast(toast) {
		toast.classList.add("is-leaving");
		window.setTimeout(() => toast.remove(), 220);
	}

	function showToast(message, options = {}) {
		const text = cleanText(message);
		if (!text) return null;

		const type = options.type || resolveMessageType(text);
		const toast = document.createElement("div");
		const title = options.title || (type === "error" ? "Needs attention" : type === "success" ? "Done" : type === "warning" ? "Check this" : "Update");
		toast.className = `bdlp-toast bdlp-toast--${type}`;
		toast.setAttribute("role", type === "error" ? "alert" : "status");

		const body = document.createElement("div");
		const strong = document.createElement("strong");
		const copy = document.createElement("p");
		const close = document.createElement("button");

		strong.textContent = title;
		copy.textContent = text;
		close.type = "button";
		close.setAttribute("aria-label", "Dismiss notification");
		close.textContent = "x";
		close.addEventListener("click", () => dismissToast(toast));

		body.append(strong, copy);
		toast.append(body, close);
		ensureToastRegion().append(toast);
		window.setTimeout(() => dismissToast(toast), options.duration || 5200);
		return toast;
	}

	function fieldValue(value) {
		if (value instanceof File) return `${value.name}:${value.size}:${value.lastModified}`;
		return String(value);
	}

	function serializeForm(form) {
		try {
			return JSON.stringify(Array.from(new FormData(form).entries())
				.map(([key, value]) => [key, fieldValue(value)])
				.sort(([left], [right]) => left.localeCompare(right)));
		} catch (error) {
			return "";
		}
	}

	function findActionSlot(form) {
		return form.querySelector(".bdlp-form-actions, .bdlp-lead-console-actions, .bdlp-calendar-modal-actions, .bdlp-newsletter-save-actions")
			|| form.querySelector("button[type='submit']")?.parentElement
			|| form;
	}

	function ensureDirtyIndicator(form) {
		let indicator = form.querySelector(".bdlp-form-dirty-indicator");
		if (indicator) return indicator;
		indicator = document.createElement("span");
		indicator.className = "bdlp-form-dirty-indicator";
		indicator.setAttribute("aria-live", "polite");
		indicator.hidden = true;
		findActionSlot(form).append(indicator);
		return indicator;
	}

	function setIndicator(form, text, state) {
		const indicator = ensureDirtyIndicator(form);
		indicator.textContent = text;
		indicator.hidden = !text;
		indicator.classList.toggle("is-saving", state === "saving");
		indicator.classList.toggle("is-saved", state === "saved");
	}

	function setFormSaving(form, submitter) {
		form.classList.add("is-saving");
		form.setAttribute("aria-busy", "true");
		setIndicator(form, "Saving...", "saving");

		if (submitter instanceof HTMLElement) {
			submitter.classList.add("is-loading");
			submitter.setAttribute("aria-disabled", "true");
		}

		window.clearTimeout(formTimers.get(form));
		formTimers.set(form, window.setTimeout(() => {
			if (!form.isConnected) return;
			clearFormSaving(form);
			if (form.classList.contains("is-dirty")) setIndicator(form, "Unsaved changes", "dirty");
		}, 12000));
	}

	function clearFormSaving(form) {
		form.classList.remove("is-saving");
		form.removeAttribute("aria-busy");
		window.clearTimeout(formTimers.get(form));
		form.querySelectorAll(".is-loading[aria-disabled='true']").forEach((button) => {
			button.classList.remove("is-loading");
			button.removeAttribute("aria-disabled");
		});
	}

	function markFieldSaved(form) {
		const field = lastChangedField.get(form);
		if (!(field instanceof HTMLElement) || !field.isConnected) return;
		const target = field.closest("label, .bdlp-field-group, .bdlp-lead-console-field") || field.parentElement;
		if (!target) return;

		let mark = target.querySelector(".bdlp-field-saved-mark");
		if (!mark) {
			mark = document.createElement("span");
			mark.className = "bdlp-field-saved-mark";
			target.append(mark);
		}
		mark.textContent = "Saved";
		window.clearTimeout(mark._bdlpRemoveTimer);
		mark._bdlpRemoveTimer = window.setTimeout(() => mark.remove(), 2200);
	}

	function markFormSaved(form) {
		clearFormSaving(form);
		form.classList.remove("is-dirty");
		formSnapshots.set(form, serializeForm(form));
		setIndicator(form, "Saved", "saved");
		markFieldSaved(form);
		form.querySelectorAll("[aria-disabled='true'].is-loading").forEach((button) => {
			button.classList.remove("is-loading");
			button.classList.add("is-success");
			button.removeAttribute("aria-disabled");
			window.setTimeout(() => button.classList.remove("is-success"), 700);
		});
		window.setTimeout(() => {
			const indicator = form.querySelector(".bdlp-form-dirty-indicator");
			if (indicator?.classList.contains("is-saved")) indicator.hidden = true;
		}, 2400);
	}

	function updateDirtyState(form) {
		const dirty = serializeForm(form) !== formSnapshots.get(form);
		form.classList.toggle("is-dirty", dirty);
		if (dirty) setIndicator(form, "Unsaved changes", "dirty");
		else {
			const indicator = form.querySelector(".bdlp-form-dirty-indicator");
			if (indicator && !form.classList.contains("is-saving")) indicator.hidden = true;
		}
	}

	function attachForm(form) {
		if (!(form instanceof HTMLFormElement) || form.dataset.bdlpInteractionsForm) return;
		form.dataset.bdlpInteractionsForm = "true";
		formSnapshots.set(form, serializeForm(form));

		form.addEventListener("input", (event) => {
			if (event.target instanceof HTMLElement && event.target.matches(fieldSelector)) {
				lastChangedField.set(form, event.target);
				updateDirtyState(form);
			}
		});

		form.addEventListener("change", (event) => {
			if (event.target instanceof HTMLElement && event.target.matches(fieldSelector)) {
				lastChangedField.set(form, event.target);
				updateDirtyState(form);
			}
		});

		form.addEventListener("submit", (event) => {
			setFormSaving(form, event.submitter);
		});
	}

	function updateButtonLoading(button) {
		if (!(button instanceof HTMLElement)) return;
		const text = cleanText(button.textContent);
		if (loadingPattern.test(text)) {
			button.dataset.bdlpAutoLoading = "true";
			button.classList.add("is-loading");
			return;
		}
		if (button.dataset.bdlpAutoLoading === "true") {
			button.classList.remove("is-loading");
			delete button.dataset.bdlpAutoLoading;
			if (successPattern.test(text)) {
				button.classList.add("is-success");
				window.setTimeout(() => button.classList.remove("is-success"), 700);
			}
		}
	}

	function enhanceButtonFeedback() {
		document.addEventListener("click", (event) => {
			const trigger = event.target instanceof HTMLElement ? event.target.closest(actionSelector) : null;
			const app = getApp();
			if (!trigger || !app?.contains(trigger)) return;
			if (trigger.matches(":disabled, [aria-disabled='true']")) return;

			trigger.classList.add("is-pressed");
			window.setTimeout(() => trigger.classList.remove("is-pressed"), 160);
			if (trigger.classList.contains("button-link-delete")) {
				trigger.classList.add("is-confirming");
				window.setTimeout(() => trigger.classList.remove("is-confirming"), 720);
			}
			updateButtonLoading(trigger);
		}, true);
	}

	function normalizeStatusChip(chip) {
		const raw = cleanText(chip.textContent).toLowerCase().replace(/_/g, " ");
		const status = statusAliases.get(raw);
		if (!status) return;
		chip.classList.add("bdlp-status-pill", `is-status-${status}`);
	}

	function enhanceEmptyState(emptyState) {
		if (emptyState.querySelector("a[href], button")) emptyState.classList.add("has-action");
	}

	function updatePanel(panel) {
		const isActive = panel.classList.contains("is-active") && !panel.hasAttribute("hidden");
		const previous = panelState.get(panel);
		panelState.set(panel, isActive);
		if (previous === false && isActive) {
			panel.classList.remove("is-entering");
			void panel.offsetWidth;
			panel.classList.add("is-entering");
			window.setTimeout(() => panel.classList.remove("is-entering"), 240);
		}
	}

	function findRelatedForm(statusElement) {
		return statusElement.closest("form")
			|| statusElement.parentElement?.querySelector("form.is-saving")
			|| document.querySelector("form.is-saving");
	}

	function handleLiveStatus(statusElement) {
		const text = cleanText(statusElement.textContent);
		if (!text || liveText.get(statusElement) === text) return;
		liveText.set(statusElement, text);

		const type = statusElement.classList.contains("is-error") ? "error" : resolveMessageType(text);
		showToast(text, { type });
		const form = findRelatedForm(statusElement);
		if (!form) return;
		if (type === "success") markFormSaved(form);
		if (type === "error" || type === "warning") clearFormSaving(form);
	}

	function scan(root = document) {
		if (root instanceof HTMLElement) {
			if (root.matches("form")) attachForm(root);
			if (root.matches(".bdlp-chip, .bdlp-status-pill")) normalizeStatusChip(root);
			if (root.matches(".bdlp-empty-state")) enhanceEmptyState(root);
			if (root.matches(".bdlp-tab-panel, .bdlp-mini-tab-panel")) updatePanel(root);
			if (root.matches(actionSelector)) updateButtonLoading(root);
			if (root.matches("[aria-live]") && !liveText.has(root)) liveText.set(root, cleanText(root.textContent));
		}
		root.querySelectorAll?.("form").forEach(attachForm);
		root.querySelectorAll?.(".bdlp-chip, .bdlp-status-pill").forEach(normalizeStatusChip);
		root.querySelectorAll?.(".bdlp-empty-state").forEach(enhanceEmptyState);
		root.querySelectorAll?.(".bdlp-tab-panel, .bdlp-mini-tab-panel").forEach(updatePanel);
		root.querySelectorAll?.(actionSelector).forEach(updateButtonLoading);
		root.querySelectorAll?.("[aria-live]").forEach((statusElement) => {
			if (!liveText.has(statusElement)) liveText.set(statusElement, cleanText(statusElement.textContent));
		});
	}

	onReady(() => {
		if (!getApp()) return;
		window.bdlpToast = showToast;
		enhanceButtonFeedback();
		scan(document);

		const observer = new MutationObserver((mutations) => {
			const liveCandidates = new Set();
			const panelCandidates = new Set();
			for (const mutation of mutations) {
				if (mutation.type === "characterData") {
					const element = mutation.target.parentElement;
					const live = element?.closest("[aria-live]");
					if (live) liveCandidates.add(live);
					const button = element?.closest(actionSelector);
					if (button) updateButtonLoading(button);
					continue;
				}

				if (mutation.target instanceof HTMLElement) {
					if (mutation.attributeName === "class" || mutation.attributeName === "hidden") {
						if (mutation.target.matches(".bdlp-tab-panel, .bdlp-mini-tab-panel")) panelCandidates.add(mutation.target);
						if (mutation.target.matches(actionSelector)) updateButtonLoading(mutation.target);
					}
					const live = mutation.target.closest("[aria-live]");
					if (live) liveCandidates.add(live);
				}

				mutation.addedNodes.forEach((node) => {
					if (!(node instanceof HTMLElement)) return;
					if (node.matches("[aria-live]")) liveText.set(node, cleanText(node.textContent));
					scan(node);
				});
			}

			liveCandidates.forEach(handleLiveStatus);
			panelCandidates.forEach(updatePanel);
		});

		observer.observe(document.body, {
			attributes: true,
			attributeFilter: ["class", "hidden"],
			childList: true,
			characterData: true,
			subtree: true,
		});
	});
})();
