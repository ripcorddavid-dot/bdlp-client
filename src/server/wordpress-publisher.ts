import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { markAutomationContent, type PublishEvent } from "./automation-db";
import { getBlogDraft, type BlogDraft } from "./blog-db";
import { getMediaAssetByUrl, resolveMediaStoragePath } from "./media-db";
import {
	getWebsiteConnection,
	getWebsiteConnections,
	getWebsiteConnectionSecret,
	type WebsiteConnection,
} from "./website-connection-db";

type WordPressPublishInput = {
	connection_id?: unknown;
	status?: unknown;
	force?: unknown;
	origin?: string;
};

type WordPressMediaResult = {
	id: number;
	source_url?: string;
	link?: string;
};

type WordPressPostResult = {
	id: number;
	link?: string;
	guid?: { rendered?: string };
	status?: string;
};

export type WordPressBlogPublishResult = {
	ok: boolean;
	blog: BlogDraft;
	connection: WebsiteConnection;
	event: PublishEvent;
	wordpress_post_id: number;
	wordpress_media_id: number;
	url: string;
	message: string;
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

function apiUrl(connection: WebsiteConnection, endpoint: string): string {
	return `${connection.api_base_url.replace(/\/+$/, "")}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
}

function authHeaders(connection: WebsiteConnection): Record<string, string> {
	if (connection.auth_type !== "wordpress_application_password") {
		throw new Error("Direct WordPress publishing requires a WordPress Application Password connection.");
	}
	const secret = getWebsiteConnectionSecret(connection.id);
	if (!connection.username || !secret) throw new Error("WordPress username or Application Password is missing.");
	return {
		Authorization: `Basic ${Buffer.from(`${connection.username}:${secret}`, "utf8").toString("base64")}`,
	};
}

function getPublishConnection(connectionId: unknown): WebsiteConnection {
	const explicit = trimText(connectionId, 80);
	const connection = explicit
		? getWebsiteConnection(explicit)
		: getWebsiteConnections(20).find((item) => item.platform === "wordpress" && ["ready", "verified"].includes(item.status));
	if (!connection) throw new Error("No verified or ready WordPress connection is available.");
	if (connection.platform !== "wordpress") throw new Error("The selected website connection is not a WordPress connection.");
	if (!["ready", "verified"].includes(connection.status)) throw new Error("Verify the WordPress connection before publishing.");
	if (!connection.can_publish_posts) throw new Error("This WordPress connection is not enabled for post publishing.");
	if (!connection.api_base_url) throw new Error("The WordPress REST API base URL is missing.");
	return connection;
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

function blogExcerpt(blog: BlogDraft): string {
	return trimText(blog.excerpt, 260) || htmlToExcerpt(blog.body);
}

function blogSlug(blog: BlogDraft): string {
	return trimText(blog.slug, 160)
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 120);
}

function blogMeta(blog: BlogDraft): Record<string, string> {
	const meta: Record<string, string> = {};
	if (blog.seo_title) {
		meta._yoast_wpseo_title = trimText(blog.seo_title, 180);
		meta.rank_math_title = trimText(blog.seo_title, 180);
	}
	if (blog.meta_description) {
		meta._yoast_wpseo_metadesc = trimText(blog.meta_description, 240);
		meta.rank_math_description = trimText(blog.meta_description, 240);
	}
	if (blog.natural_keywords) {
		meta.rank_math_focus_keyword = trimText(blog.natural_keywords.split(",")[0] || blog.natural_keywords, 120);
	}
	return meta;
}

function fileNameFromBlog(blog: BlogDraft, fallbackExt = ".png"): string {
	const clean = (blog.title || blog.id || "blog-cover")
		.replace(/[^\w.\- ]+/g, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^\.+/, "")
		.toLowerCase()
		.slice(0, 120) || "blog-cover";
	return path.extname(clean) ? clean : `${clean}${fallbackExt}`;
}

async function readCoverImage(blog: BlogDraft): Promise<{ bytes: Buffer; mimeType: string; filename: string } | null> {
	if (!blog.image_url) return null;
	const asset = getMediaAssetByUrl(blog.image_url);
	if (asset) {
		const storagePath = resolveMediaStoragePath(asset);
		if (existsSync(storagePath)) {
			return {
				bytes: readFileSync(storagePath),
				mimeType: asset.mime_type || "image/png",
				filename: asset.filename || fileNameFromBlog(blog),
			};
		}
	}

	if (/^https?:\/\//i.test(blog.image_url)) {
		const response = await fetch(blog.image_url, { signal: AbortSignal.timeout(30000) });
		if (!response.ok) throw new Error(`Could not fetch blog cover image: HTTP ${response.status}.`);
		const mimeType = response.headers.get("content-type")?.split(";")[0] || "image/png";
		return {
			bytes: Buffer.from(await response.arrayBuffer()),
			mimeType,
			filename: fileNameFromBlog(blog, mimeType.includes("jpeg") ? ".jpg" : ".png"),
		};
	}

	return null;
}

async function uploadFeaturedImage(connection: WebsiteConnection, blog: BlogDraft): Promise<WordPressMediaResult | null> {
	const image = await readCoverImage(blog);
	if (!image) return null;
	const response = await fetch(apiUrl(connection, "/wp/v2/media"), {
		method: "POST",
		headers: {
			...authHeaders(connection),
			"Content-Type": image.mimeType,
			"Content-Disposition": `attachment; filename="${image.filename.replace(/"/g, "")}"`,
		},
		body: image.bytes,
		signal: AbortSignal.timeout(60000),
	});
	const result = (await response.json().catch(() => ({}))) as WordPressMediaResult & { message?: string };
	if (!response.ok || !result.id) throw new Error(result.message || `WordPress media upload returned HTTP ${response.status}.`);
	return result;
}

async function createWordPressPost(
	connection: WebsiteConnection,
	blog: BlogDraft,
	input: WordPressPublishInput,
	featuredMediaId: number,
): Promise<WordPressPostResult> {
	const payload: Record<string, unknown> = {
		title: blog.title,
		content: cleanContentHtml(blog.body),
		status: normalizeWpStatus(input.status),
		excerpt: blogExcerpt(blog),
	};
	const slug = blogSlug(blog);
	if (slug) payload.slug = slug;
	const meta = blogMeta(blog);
	if (Object.keys(meta).length) payload.meta = meta;
	if (featuredMediaId > 0) payload.featured_media = featuredMediaId;

	const send = (body: Record<string, unknown>) => fetch(apiUrl(connection, "/wp/v2/posts"), {
		method: "POST",
		headers: {
			...authHeaders(connection),
			"Content-Type": "application/json",
			Accept: "application/json",
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(60000),
	});
	let response = await send(payload);
	const result = (await response.json().catch(() => ({}))) as WordPressPostResult & { message?: string };
	if (!response.ok && payload.meta) {
		const { meta: _meta, ...withoutMeta } = payload;
		response = await send(withoutMeta);
		const retryResult = (await response.json().catch(() => ({}))) as WordPressPostResult & { message?: string };
		if (response.ok && retryResult.id) return retryResult;
		throw new Error(retryResult.message || result.message || `WordPress post creation returned HTTP ${response.status}.`);
	}
	if (!response.ok || !result.id) throw new Error(result.message || `WordPress post creation returned HTTP ${response.status}.`);
	return result;
}

export async function publishBlogToWordPress(blogId: string, input: WordPressPublishInput = {}): Promise<WordPressBlogPublishResult> {
	const blog = getBlogDraft(trimText(blogId, 80));
	if (!blog) throw new Error("Blog draft not found.");
	if (blog.status === "published" && blog.published_url && !boolValue(input.force)) {
		throw new Error("This blog draft is already marked published. Use force to publish it again.");
	}
	const canPublishStatus = ["approved", "sending", "failed"].includes(blog.status) || (blog.status === "published" && !blog.published_url);
	if (!canPublishStatus && !boolValue(input.force)) {
		throw new Error("Approve the blog draft before publishing it to WordPress.");
	}

	const connection = getPublishConnection(input.connection_id);
	let featuredMediaId = 0;

	try {
		markAutomationContent(blog.id, "sending", {
			provider: "wordpress",
			connection_id: connection.id,
			note: "Publishing blog to WordPress.",
		});
		const media = await uploadFeaturedImage(connection, blog);
		featuredMediaId = Number(media?.id || 0);
		const post = await createWordPressPost(connection, blog, input, featuredMediaId);
		const url = post.link || post.guid?.rendered || `${connection.site_url.replace(/\/+$/, "")}/?p=${post.id}`;
		const published = markAutomationContent(blog.id, "published", {
			provider: "wordpress",
			connection_id: connection.id,
			external_id: String(post.id),
			post_id: String(post.id),
			result_url: url,
			featured_media_id: featuredMediaId || "",
			message: `Published to WordPress${post.status ? ` as ${post.status}` : ""}.`,
		});
		const updatedBlog = getBlogDraft(blog.id) || blog;
		return {
			ok: true,
			blog: updatedBlog,
			connection,
			event: published.event,
			wordpress_post_id: post.id,
			wordpress_media_id: featuredMediaId,
			url,
			message: `Blog published to WordPress: ${url}`,
		};
	} catch (error) {
		markAutomationContent(blog.id, "failed", {
			provider: "wordpress",
			connection_id: connection.id,
			featured_media_id: featuredMediaId || "",
			error: error instanceof Error ? error.message : "WordPress publishing failed.",
		});
		throw error;
	}
}
