import { getPublisherConnections, type PublisherConnection } from "./automation-db";
import { getCalendarItem, type ContentCalendarItem } from "./content-calendar-db";
import { getActiveNewsletterSubscribers, getNewsletterSubscriberSummary } from "./newsletter-subscriber-db";
import { htmlToPlainText } from "./smtp-mailer";
import { getWebsiteConnection, getWebsiteConnections, type WebsiteConnection } from "./website-connection-db";

type SimulatorInput = {
	connection_id?: unknown;
	status?: unknown;
	force?: unknown;
	origin?: string;
};

type SimulationEndpoint = {
	label: string;
	method: string;
	url: string;
	payload?: Record<string, unknown>;
};

export type PublishSimulation = {
	ok: boolean;
	item: {
		id: string;
		channel: ContentCalendarItem["channel"];
		title: string;
		status: ContentCalendarItem["status"];
		scheduled_at: string;
		already_published: boolean;
	};
	wordpress_site: null | {
		id: string;
		label: string;
		site_url: string;
		api_base_url: string;
		username: string;
		status: string;
		can_publish_posts: boolean;
		secret_present: boolean;
	};
	email_connection: null | {
		id: string;
		label: string;
		from_name: string;
		from_address: string;
		smtp_host: string;
		smtp_port: number;
		smtp_secure: boolean;
		smtp_username: string;
		smtp_secret_present: boolean;
		status: string;
	};
	subscribers: {
		sendable_count: number;
		suppressed_count: number;
		recipients: Array<{ id: string; email: string; name: string }>;
	};
	n8n_callbacks: SimulationEndpoint[];
	payloads: Record<string, unknown>;
	would_mark: Array<Record<string, unknown>>;
	warnings: string[];
};

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function boolValue(value: unknown): boolean {
	return /^(1|true|yes|on)$/i.test(String(value || "").trim());
}

function normalizeWpStatus(value: unknown): "publish" | "draft" | "pending" {
	const status = trimText(value, 40);
	return ["publish", "draft", "pending"].includes(status) ? (status as "publish" | "draft" | "pending") : "publish";
}

function baseUrl(origin = ""): string {
	return origin.replace(/\/+$/, "") || "http://127.0.0.1:4321";
}

function cleanContentHtml(value: string): string {
	const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(value || "");
	const body = bodyMatch?.[1] || value || "";
	return body
		.replace(/<!doctype[^>]*>/gi, "")
		.replace(/<\/?(html|head|body)\b[^>]*>/gi, "")
		.replace(/<meta\b[^>]*>/gi, "")
		.replace(/<title[\s\S]*?<\/title>/gi, "")
		.trim();
}

function htmlToExcerpt(value: string): string {
	return cleanContentHtml(value)
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, "\"")
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 260);
}

function blogSlug(item: ContentCalendarItem): string {
	return trimText(item.slug, 160)
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 120);
}

function blogMeta(item: ContentCalendarItem): Record<string, string> {
	const meta: Record<string, string> = {};
	if (item.seo_title) {
		meta._yoast_wpseo_title = trimText(item.seo_title, 180);
		meta.rank_math_title = trimText(item.seo_title, 180);
	}
	if (item.meta_description) {
		meta._yoast_wpseo_metadesc = trimText(item.meta_description, 240);
		meta.rank_math_description = trimText(item.meta_description, 240);
	}
	if (item.natural_keywords) {
		meta.rank_math_focus_keyword = trimText(item.natural_keywords.split(",")[0] || item.natural_keywords, 120);
	}
	return meta;
}

function chooseWordPressConnection(connectionId: unknown): WebsiteConnection | null {
	const explicit = trimText(connectionId, 80);
	if (explicit) return getWebsiteConnection(explicit);
	return getWebsiteConnections(20).find((item) => item.platform === "wordpress" && ["ready", "verified"].includes(item.status) && item.can_publish_posts) || null;
}

function chooseEmailConnection(): PublisherConnection | null {
	return getPublisherConnections(100).find((entry) => entry.channel === "email" && ["ready", "n8n_ready"].includes(entry.status)) || null;
}

function connectionWarning(connection: WebsiteConnection | null): string[] {
	if (!connection) return ["No WordPress site would be used because no selected or publish-ready WordPress connection was found."];
	const warnings: string[] = [];
	if (connection.platform !== "wordpress") warnings.push("The selected website connection is not a WordPress connection.");
	if (!["ready", "verified"].includes(connection.status)) warnings.push("The selected WordPress connection is not verified or ready.");
	if (!connection.can_publish_posts) warnings.push("The selected WordPress connection is not enabled for post publishing.");
	if (!connection.api_base_url) warnings.push("The selected WordPress connection is missing a REST API base URL.");
	if (connection.auth_type !== "wordpress_application_password") warnings.push("Direct WordPress publishing expects a WordPress Application Password connection.");
	if (!connection.username || !connection.secret_present) warnings.push("WordPress username or Application Password is missing.");
	return warnings;
}

function emailWarning(connection: PublisherConnection | null, recipientCount: number): string[] {
	if (!connection) return ["No ready email SMTP connection would be used."];
	const warnings: string[] = [];
	if (!connection.smtp_host) warnings.push("The email connection is missing an SMTP host.");
	if (!connection.smtp_secret_present) warnings.push("The email connection is missing an SMTP app password.");
	if (!(connection.email_from_address || connection.login_identifier)) warnings.push("The email connection needs a sender email address.");
	if (recipientCount < 1) warnings.push("No active newsletter recipients would receive this send.");
	return warnings;
}

function callbackEndpoints(item: ContentCalendarItem, origin = ""): SimulationEndpoint[] {
	const base = baseUrl(origin);
	const id = encodeURIComponent(item.id);
	const endpoints: SimulationEndpoint[] = [
		{ label: "Fetch due content", method: "GET", url: `${base}/api/n8n/due-content` },
		{ label: "Mark sending", method: "POST", url: `${base}/api/n8n/content/${id}/mark-sending`, payload: { provider: item.channel === "blog" ? "wordpress" : item.channel === "newsletter" ? "smtp" : "n8n" } },
		{ label: "Mark published", method: "POST", url: `${base}/api/n8n/content/${id}/mark-published` },
		{ label: "Mark failed", method: "POST", url: `${base}/api/n8n/content/${id}/mark-failed` },
	];
	if (item.channel === "blog") {
		endpoints.splice(1, 0, {
			label: "Publish WordPress blog",
			method: "POST",
			url: `${base}/api/wordpress/blogs/${id}/publish`,
			payload: { status: "publish" },
		});
	}
	if (item.channel === "newsletter") {
		endpoints.splice(1, 0, {
			label: "Send newsletter through Astro SMTP",
			method: "POST",
			url: `${base}/api/n8n/content/${id}/send-newsletter`,
		});
	}
	return endpoints;
}

function commonResult(item: ContentCalendarItem, input: SimulatorInput): PublishSimulation {
	const subscribers = item.channel === "newsletter" ? getActiveNewsletterSubscribers(5000) : [];
	const summary = getNewsletterSubscriberSummary();
	return {
		ok: true,
		item: {
			id: item.id,
			channel: item.channel,
			title: item.title,
			status: item.status,
			scheduled_at: item.scheduled_at,
			already_published: item.status === "published" || Boolean(item.published_url),
		},
		wordpress_site: null,
		email_connection: null,
		subscribers: {
			sendable_count: subscribers.length,
			suppressed_count: summary.suppressed,
			recipients: subscribers.map((subscriber) => ({
				id: subscriber.id,
				email: subscriber.email,
				name: subscriber.name,
			})),
		},
		n8n_callbacks: callbackEndpoints(item, input.origin),
		payloads: {},
		would_mark: [],
		warnings: [],
	};
}

export function buildPublishSimulation(itemId: string, input: SimulatorInput = {}): PublishSimulation {
	const item = getCalendarItem(trimText(itemId, 80));
	if (!item) throw new Error("Content item not found.");

	const simulation = commonResult(item, input);
	const canSendStatus = ["approved", "sending", "failed"].includes(item.status) || Boolean(boolValue(input.force));
	if (!canSendStatus) simulation.warnings.push("This item is not approved, sending, or failed, so the live route would block without force.");

	if (item.channel === "blog") {
		const connection = chooseWordPressConnection(input.connection_id);
		simulation.wordpress_site = connection
			? {
				id: connection.id,
				label: connection.site_label,
				site_url: connection.site_url,
				api_base_url: connection.api_base_url,
				username: connection.username,
				status: connection.status,
				can_publish_posts: Boolean(connection.can_publish_posts),
				secret_present: connection.secret_present,
			}
			: null;
		simulation.warnings.push(...connectionWarning(connection));

		const meta = blogMeta(item);
		const postPayload: Record<string, unknown> = {
			title: item.title,
			content: cleanContentHtml(item.body),
			status: normalizeWpStatus(input.status),
			excerpt: trimText(item.excerpt, 260) || htmlToExcerpt(item.body),
		};
		const slug = blogSlug(item);
		if (slug) postPayload.slug = slug;
		if (Object.keys(meta).length) postPayload.meta = meta;
		if (item.image_url) postPayload.featured_media = "<WordPress media id returned after image upload>";

		simulation.payloads = {
			wordpress_media_upload: item.image_url
				? {
					endpoint: connection ? `${connection.api_base_url.replace(/\/+$/, "")}/wp/v2/media` : "/wp/v2/media",
					source_image_url: item.image_url,
					content_disposition: `attachment; filename="${item.title.replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-").toLowerCase().slice(0, 120) || "blog-cover"}.png"`,
				}
				: null,
			wordpress_post_create: {
				endpoint: connection ? `${connection.api_base_url.replace(/\/+$/, "")}/wp/v2/posts` : "/wp/v2/posts",
				body: postPayload,
			},
		};
		simulation.would_mark = [
			{ step: "before WordPress request", status: "sending", payload: { provider: "wordpress", connection_id: connection?.id || "", note: "Publishing blog to WordPress." } },
			{ step: "after WordPress success", status: "published", payload: { provider: "wordpress", connection_id: connection?.id || "", external_id: "<WordPress post id>", result_url: "<WordPress returned link>", featured_media_id: item.image_url ? "<WordPress media id>" : "" } },
			{ step: "if WordPress fails", status: "failed", payload: { provider: "wordpress", connection_id: connection?.id || "", error: "<WordPress error message>" } },
		];
		return simulation;
	}

	if (item.channel === "newsletter") {
		const connection = chooseEmailConnection();
		simulation.email_connection = connection
			? {
				id: connection.id,
				label: connection.account_label,
				from_name: connection.email_from_name || connection.account_label,
				from_address: connection.email_from_address || connection.login_identifier,
				smtp_host: connection.smtp_host,
				smtp_port: connection.smtp_port,
				smtp_secure: Boolean(connection.smtp_secure),
				smtp_username: connection.smtp_username || connection.login_identifier,
				smtp_secret_present: connection.smtp_secret_present,
				status: connection.status,
			}
			: null;
		simulation.warnings.push(...emailWarning(connection, simulation.subscribers.sendable_count));
		simulation.payloads = {
			smtp_send: {
				host: connection?.smtp_host || "",
				port: connection?.smtp_port || 465,
				secure: Boolean(connection?.smtp_secure ?? 1),
				username: connection?.smtp_username || connection?.login_identifier || "",
				password: "<stored SMTP app password>",
				from: {
					name: connection?.email_from_name || connection?.account_label || "",
					address: connection?.email_from_address || connection?.login_identifier || "",
				},
				to: simulation.subscribers.recipients,
				subject: item.title,
				html: item.body,
				text: htmlToPlainText(item.body),
			},
		};
		simulation.would_mark = [
			{ step: "before SMTP send", status: "sending", payload: { provider: "smtp", message: "Newsletter send started." } },
			{ step: "after all SMTP sends succeed", status: "published", payload: { provider: "smtp", message_id: "<first SMTP message id>", recipient_count: simulation.subscribers.sendable_count, sent: simulation.subscribers.sendable_count, failed: 0 } },
			{ step: "if any SMTP send fails", status: "failed", payload: { provider: "smtp", recipient_count: simulation.subscribers.sendable_count, sent: "<successful count>", failed: "<failed count>", failures: "<first 10 failures>" } },
		];
		return simulation;
	}

	const publisher = getPublisherConnections(50).find((connection) => connection.channel === item.channel && ["ready", "n8n_ready"].includes(connection.status));
	simulation.payloads = {
		n8n_social_item: {
			id: item.id,
			channel: item.channel,
			title: item.title,
			body: item.body,
			image_url: item.image_url,
			publishing_connection: publisher
				? {
					id: publisher.id,
					channel: publisher.channel,
					account_label: publisher.account_label,
					connection_method: publisher.connection_method,
					n8n_credential_name: publisher.n8n_credential_name,
					status: publisher.status,
				}
				: null,
		},
	};
	simulation.would_mark = [
		{ step: "n8n claims item", status: "sending", payload: { provider: "n8n", channel: item.channel } },
		{ step: "after social publisher node succeeds", status: "published", payload: { provider: item.channel, external_id: "<platform post id>", result_url: "<platform post url>" } },
		{ step: "if social publisher node fails", status: "failed", payload: { provider: item.channel, error: "<publisher error message>" } },
	];
	if (!publisher) simulation.warnings.push(`No ready ${item.channel} publisher connection is saved; current n8n workflow will report missing publisher.`);
	return simulation;
}
