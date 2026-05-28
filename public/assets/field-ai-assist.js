(function () {
	const ignoredInputTypes = new Set([
		"button",
		"checkbox",
		"color",
		"date",
		"datetime-local",
		"email",
		"file",
		"hidden",
		"month",
		"number",
		"password",
		"radio",
		"range",
		"reset",
		"submit",
		"time",
		"url",
		"week",
	]);
	const fieldSelector = "textarea, input:not([type]), input[type='text'], input[type='search']";
	const icon = [
		'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">',
		'<path d="M12 3l1.5 4.4L18 9l-4.5 1.6L12 15l-1.5-4.4L6 9l4.5-1.6L12 3z"></path>',
		'<path d="M5 14l.8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8L5 14z"></path>',
		'<path d="M19 13l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 13z"></path>',
		"</svg>",
	].join("");
	const busyIcon = [
		'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">',
		'<path d="M12 3a9 9 0 1 1-8.2 5.3"></path>',
		'<path d="M3 3v5h5"></path>',
		"</svg>",
	].join("");

	function text(node) {
		return (node && node.textContent ? node.textContent : "").replace(/\s+/g, " ").trim();
	}

	function short(value, max) {
		return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
	}

	function isWritableField(field) {
		if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return false;
		if (field.dataset.aiAssist === "off" || field.dataset.aiAssistAttached === "1") return false;
		if (field.disabled || field.readOnly) return false;
		if (field.closest("[data-ai-assist='off'], .bdlp-nav-links, .bdlp-nav-theme-switch-wrap")) return false;
		if (field instanceof HTMLInputElement && ignoredInputTypes.has((field.type || "text").toLowerCase())) return false;
		return true;
	}

	function closestLabel(field) {
		const byNativeLabel = field.labels && field.labels[0] ? text(field.labels[0]) : "";
		if (byNativeLabel) return byNativeLabel;

		const labelledBy = field.getAttribute("aria-labelledby");
		if (labelledBy) {
			const label = labelledBy
				.split(/\s+/)
				.map((id) => text(document.getElementById(id)))
				.filter(Boolean)
				.join(" ");
			if (label) return label;
		}

		const container = field.closest(".bdlp-field-group, .bdlp-lead-console-field, label");
		const explicit = container?.querySelector(":scope > label, :scope > span");
		return text(explicit) || short(field.name || field.id || field.placeholder || "This field", 80);
	}

	function fieldDescription(field) {
		const container = field.closest(".bdlp-field-group, .bdlp-lead-console-field, .bdlp-workspace-panel, section");
		return text(container?.querySelector(".bdlp-field-description, .bdlp-card-copy, .bdlp-panel-copy"));
	}

	function sectionTitle(field) {
		const section = field.closest("section, article, .bdlp-workspace-panel, .bdlp-form-card, .bdlp-panel");
		return text(section?.querySelector("h2, h3, h4, .bdlp-section-heading h3, .bdlp-section-heading h2"));
	}

	function sectionCopy(field) {
		const section = field.closest("section, article, .bdlp-workspace-panel, .bdlp-form-card, .bdlp-panel");
		if (!section) return "";
		return short(text(section), 1200);
	}

	function formContext(field) {
		const form = field.closest("form");
		if (!form) return [];
		const items = [];
		const fields = form.querySelectorAll("input, textarea, select");
		fields.forEach((item) => {
			if (item === field || item.disabled) return;
			let value = "";
			if (item instanceof HTMLSelectElement) {
				value = item.selectedOptions[0]?.textContent || item.value;
			} else if (item instanceof HTMLInputElement) {
				if (["password", "hidden", "file", "checkbox", "radio"].includes(item.type)) return;
				value = item.value;
			} else if (item instanceof HTMLTextAreaElement) {
				value = item.value;
			}
			value = short(value, 220);
			if (!value) return;
			items.push({
				label: closestLabel(item),
				value,
			});
		});
		return items.slice(0, 16);
	}

	function pageTitle() {
		return text(document.querySelector(".bdlp-page-header h1, h1")) || document.title;
	}

	function pageIntro() {
		return text(document.querySelector(".bdlp-page-intro"));
	}

	function markField(field, message, isError) {
		const wrap = field.closest(".bdlp-ai-field-wrap");
		let status = wrap?.querySelector(".bdlp-ai-field-status");
		if (!status && wrap) {
			status = document.createElement("span");
			status.className = "bdlp-ai-field-status";
			status.setAttribute("aria-live", "polite");
			wrap.appendChild(status);
		}
		if (!status) return;
		status.textContent = message;
		status.classList.toggle("is-error", Boolean(isError));
		window.setTimeout(() => {
			if (status) status.textContent = "";
		}, 6500);
	}

	function payloadFor(field) {
		return {
			label: closestLabel(field),
			name: field.getAttribute("name") || field.id || "",
			type: field instanceof HTMLTextAreaElement ? "textarea" : field.getAttribute("type") || "text",
			placeholder: field.getAttribute("placeholder") || "",
			description: fieldDescription(field),
			current_value: field.value || "",
			page_title: pageTitle(),
			page_intro: pageIntro(),
			page_path: window.location.pathname,
			section_title: sectionTitle(field),
			section_text: sectionCopy(field),
			form_context: formContext(field),
		};
	}

	function applySuggestion(field, value) {
		field.value = value;
		field.dispatchEvent(new Event("input", { bubbles: true }));
		field.dispatchEvent(new Event("change", { bubbles: true }));
		field.focus({ preventScroll: true });
	}

	async function assistField(field, button) {
		const payload = payloadFor(field);
		const restingIcon = button.innerHTML || icon;
		button.disabled = true;
		button.classList.add("is-loading");
		button.setAttribute("aria-busy", "true");
		button.innerHTML = busyIcon;
		markField(field, "AI is writing a focused suggestion...", false);
		await window.bdlpNextPaint?.();

		try {
			const response = await fetch("/api/ai/field-assist", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const result = await response.json();
			if (!response.ok || !result.ok || !result.suggestion) {
				throw new Error(result.message || "AI could not write this field.");
			}
			applySuggestion(field, String(result.suggestion));
			markField(field, "AI suggestion added. Review it before saving.", false);
		} catch (error) {
			markField(field, error instanceof Error ? error.message : "AI could not write this field.", true);
		} finally {
			button.innerHTML = restingIcon;
			button.disabled = false;
			button.classList.remove("is-loading");
			button.removeAttribute("aria-busy");
		}
	}

	function attach(field) {
		if (!isWritableField(field)) return;

		const wrapper = document.createElement("span");
		wrapper.className = "bdlp-ai-field-wrap";
		field.parentNode?.insertBefore(wrapper, field);
		wrapper.appendChild(field);

		const button = document.createElement("button");
		button.type = "button";
		button.className = "bdlp-ai-field-button";
		button.innerHTML = icon;
		button.setAttribute("data-tip", "Ask AI to write this field");
		button.setAttribute("aria-label", `Ask AI to help write ${closestLabel(field)}`);
		button.addEventListener("click", () => assistField(field, button));
		wrapper.appendChild(button);

		field.dataset.aiAssistAttached = "1";
	}

	function scan(root) {
		(root || document).querySelectorAll(fieldSelector).forEach(attach);
	}

	function init() {
		scan(document);
		const observer = new MutationObserver((mutations) => {
			mutations.forEach((mutation) => {
				mutation.addedNodes.forEach((node) => {
					if (!(node instanceof HTMLElement)) return;
					if (node.matches?.(fieldSelector)) attach(node);
					scan(node);
				});
			});
		});
		observer.observe(document.body, { childList: true, subtree: true });
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", init, { once: true });
	} else {
		init();
	}
})();
