import type { APIRoute } from "astro";
import type { BusinessProfile } from "../../../data/bdlp";
import { getBusinessProfile, saveBusinessProfile } from "../../../server/business-profile-db";
import {
	getLatestWebsiteContext,
	getWebsiteContextScan,
	type WebsiteContextScan,
} from "../../../server/website-context-db";

export const prerender = false;

type ApplyField =
	| "brand_voice"
	| "offer_summary"
	| "brand_colors"
	| "proof_assets"
	| "positioning_canvas";

const applyFields: ApplyField[] = [
	"brand_voice",
	"offer_summary",
	"brand_colors",
	"proof_assets",
	"positioning_canvas",
];

function cleanText(value: unknown, limit = 6000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, limit);
}

function normalizeFields(value: unknown): ApplyField[] {
	const raw = Array.isArray(value)
		? value
		: String(value || "")
				.split(/[,\n]/)
				.map((item) => item.trim())
				.filter(Boolean);
	const selected = raw.filter((field): field is ApplyField => applyFields.includes(field as ApplyField));
	return [...new Set(selected)];
}

function block(label: string, value: unknown): string {
	const clean = cleanText(value, 5000);
	return clean ? `[Website Context] ${label}\n${clean}` : "";
}

function mergeBlock(current: string, label: string, value: unknown): string {
	const next = block(label, value);
	if (!next) return current;
	if (current.includes(next) || current.includes(cleanText(value, 1000))) return current;
	return cleanText([current, next].filter(Boolean).join("\n\n"), 12000);
}

function proofSuggestion(scan: WebsiteContextScan): string {
	return cleanText(
		[
			scan.brand_narrative,
			scan.important_context
				.split(/\n{2,}/)
				.filter((part) => /\b(proof|trust|results|client|customer|patient|certified|award|risk|guarantee)\b/i.test(part))
				.join("\n\n"),
		]
			.filter(Boolean)
			.join("\n\n"),
		6000,
	);
}

function positioningSuggestion(scan: WebsiteContextScan): string {
	return cleanText(
		[
			scan.ctas.length ? `Website calls to action: ${scan.ctas.join(", ")}` : "",
			scan.content_themes ? `Website content themes:\n${scan.content_themes}` : "",
		]
			.filter(Boolean)
			.join("\n\n"),
		6000,
	);
}

function applyField(profile: BusinessProfile, scan: WebsiteContextScan, field: ApplyField): boolean {
	if (field === "brand_voice" && scan.brand_voice) {
		profile.brand_voice = scan.brand_voice;
		return true;
	}

	if (field === "offer_summary" && scan.services) {
		profile.offer_summary = mergeBlock(profile.offer_summary, "Website services", scan.services);
		return true;
	}

	if (field === "brand_colors" && scan.colors.length > 0) {
		profile.brand_primary = scan.colors[0] || profile.brand_primary;
		profile.brand_secondary = scan.colors[1] || scan.colors[0] || profile.brand_secondary;
		return true;
	}

	if (field === "proof_assets") {
		const suggestion = proofSuggestion(scan);
		if (!suggestion) return false;
		profile.proof_assets = mergeBlock(profile.proof_assets, "Website proof and trust cues", suggestion);
		return true;
	}

	if (field === "positioning_canvas") {
		const suggestion = positioningSuggestion(scan);
		if (!suggestion) return false;
		profile.positioning_canvas = mergeBlock(profile.positioning_canvas, "Website CTA and positioning notes", suggestion);
		return true;
	}

	return false;
}

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as {
			scan_id?: unknown;
			fields?: unknown;
		};
		const scanId = String(payload.scan_id || "").trim();
		const scan = scanId ? getWebsiteContextScan(scanId) : getLatestWebsiteContext();
		if (!scan || scan.status !== "complete") {
			return Response.json({ ok: false, message: "No complete website context scan is available." }, { status: 404 });
		}

		const fields = normalizeFields(payload.fields);
		if (!fields.length) {
			return Response.json({ ok: false, message: "Choose at least one website context field to apply." }, { status: 400 });
		}

		const profile = getBusinessProfile();
		const applied_fields = fields.filter((field) => applyField(profile, scan, field));
		if (!applied_fields.length) {
			return Response.json({ ok: false, message: "No usable website suggestions were available for those fields." }, { status: 400 });
		}

		return Response.json({
			ok: true,
			applied_fields,
			profile: saveBusinessProfile(profile),
			scan,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Website context could not be applied.",
			},
			{ status: 400 },
		);
	}
};
