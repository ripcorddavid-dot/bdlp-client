import { textToPoints } from "../data/bdlp";
import { getBusinessProfile } from "./business-profile-db";
import type { ContentCalendarItem } from "./content-calendar-db";
import type { SocialContentItem } from "./content-item-db";
import { getServerEnv } from "./env";
import { getPersonas, type Persona } from "./persona-db";
import { getLatestResearchJob, type ResearchBrief, type ResearchSection } from "./research-db";
import { getLatestWebsiteContext, type WebsiteContextScan } from "./website-context-db";

type MarketingImageChannel = "x" | "linkedin" | "threads" | "newsletter" | "blog" | string;

export type MarketingImageWorkflowInput = {
	id?: string;
	title: string;
	body?: string;
	preview_text?: string;
	channel: MarketingImageChannel;
	channel_label?: string;
	persona_id?: string;
	campaign?: string;
	image_prompt?: string;
	source_references?: string;
	source_reference_data?: string;
};

export type MarketingImagePromptPlan = {
	agent: "prompt_builder";
	model: string;
	provider: "openai-gpt-image";
	platform: string;
	image_type: string;
	style: string;
	size: string;
	quality: string;
	output_format: string;
	brand: {
		name: string;
		industry: string;
		region: string;
		colors: string[];
		voice: string;
		offer: string;
	};
	audience: {
		persona: string;
		customer_context: string;
		pain_points: string[];
		decision_factors: string[];
	};
	context_sources: Array<{
		type: string;
		title: string;
		evidence: string;
		url?: string;
	}>;
	prompt: string;
	negative_prompt: string;
	instructions: string[];
};

export type MarketingImageEditPlan = {
	agent: "editing_agent";
	model: string;
	provider: "openai-gpt-image";
	size: string;
	quality: string;
	output_format: string;
	reference_image_required: boolean;
	edit_prompt: string;
	passes: Array<{
		name: string;
		checks: string[];
	}>;
};

export type MarketingImageOpenAiRequest = {
	endpoint: "images.generations" | "images.edits";
	model: string;
	prompt: string;
	size: string;
	quality: string;
	output_format: string;
	background?: string;
	input_fidelity?: string;
	notes: string[];
};

export type MarketingImageAssetWorkflow = {
	item: {
		id: string;
		title: string;
		channel: string;
		campaign: string;
	};
	status: "planned" | "blocked";
	message: string;
	prompt_agent: MarketingImagePromptPlan;
	editing_agent: MarketingImageEditPlan;
	provider_requests: {
		generation: MarketingImageOpenAiRequest;
		edit: MarketingImageOpenAiRequest;
	};
	review_queue_steps: string[];
};

function cleanText(value: unknown, limit = 500): string {
	return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function firstSentence(value: unknown, limit = 220): string {
	const text = cleanText(value, limit);
	const match = /(.+?[.!?])\s/.exec(text);
	return cleanText(match?.[1] || text, limit);
}

function uniq(values: string[], limit = 8): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	for (const value of values.map((item) => cleanText(item, 180)).filter(Boolean)) {
		const key = value.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		output.push(value);
		if (output.length >= limit) break;
	}
	return output;
}

function channelPlatform(channel: MarketingImageChannel, label = ""): string {
	const normalized = String(channel || "").toLowerCase();
	if (normalized === "x") return "X social post";
	if (normalized === "linkedin") return "LinkedIn feed post";
	if (normalized === "threads") return "Threads post";
	if (normalized === "newsletter") return "Newsletter hero";
	if (normalized === "blog") return "Blog hero";
	return label || normalized || "Marketing asset";
}

function imageTypeForChannel(channel: MarketingImageChannel): string {
	const normalized = String(channel || "").toLowerCase();
	if (normalized === "blog") return "editorial blog cover";
	if (normalized === "newsletter") return "email newsletter hero";
	if (normalized === "linkedin") return "professional social creative";
	if (normalized === "x") return "compact social feed visual";
	if (normalized === "threads") return "conversational social visual";
	return "marketing campaign visual";
}

export function imageSizeForChannel(channel: MarketingImageChannel): string {
	const normalized = String(channel || "").toLowerCase();
	if (normalized === "blog" || normalized === "newsletter") return "1536x1024";
	if (normalized === "linkedin") return "1024x1024";
	if (normalized === "x") return "1536x1024";
	if (normalized === "threads") return "1024x1536";
	return getServerEnv("BDLP_OPENAI_IMAGE_SIZE", "1024x1024");
}

function selectedPersona(personas: Persona[], personaId = ""): Persona | null {
	if (personaId) {
		const exact = personas.find((persona) => persona.id === personaId);
		if (exact) return exact;
	}
	return personas[0] || null;
}

function researchItems(brief: ResearchBrief | null | undefined, sectionId: string): string[] {
	const section = brief?.sections?.[sectionId] as ResearchSection | undefined;
	return uniq(section?.items || [], 4);
}

function sourceReferences(input: MarketingImageWorkflowInput): MarketingImagePromptPlan["context_sources"] {
	const sources: MarketingImagePromptPlan["context_sources"] = [];
	const rawData = String(input.source_reference_data || "").trim();
	if (rawData) {
		try {
			const parsed = JSON.parse(rawData) as Array<Record<string, unknown>>;
			for (const source of Array.isArray(parsed) ? parsed : []) {
				sources.push({
					type: cleanText(source.type || source.origin || "source", 60),
					title: cleanText(source.title || source.label || "Source reference", 120),
					evidence: cleanText(source.excerpt || source.used_for || source.summary || source.url, 260),
					url: cleanText(source.url, 500) || undefined,
				});
			}
		} catch {
			sources.push({
				type: "source_reference_data",
				title: "Saved source references",
				evidence: cleanText(rawData, 260),
			});
		}
	}

	for (const line of textToPoints(String(input.source_references || "")).slice(0, 4)) {
		sources.push({ type: "source_reference", title: "Saved source", evidence: cleanText(line, 260) });
	}

	return sources;
}

function websiteSources(scan: WebsiteContextScan | null): MarketingImagePromptPlan["context_sources"] {
	if (!scan) return [];
	const pages = (scan.pages || []).slice(0, 3).map((page) => ({
		type: `website_${page.page_type}`,
		title: page.title || page.url,
		evidence: firstSentence(page.excerpt || page.description, 260),
		url: page.url,
	}));
	return [
		{
			type: "website_context",
			title: scan.domain || "Website context",
			evidence: firstSentence(scan.brand_narrative || scan.important_context || scan.services, 260),
			url: scan.final_url || scan.start_url,
		},
		...pages,
	].filter((source) => source.evidence || source.title);
}

function buildPromptText(plan: Omit<MarketingImagePromptPlan, "prompt" | "negative_prompt" | "instructions">, input: MarketingImageWorkflowInput): string {
	const contentIdea = firstSentence(input.preview_text || input.body, 320);
	const proof = plan.context_sources.slice(0, 4).map((source) => `${source.title}: ${source.evidence}`).join(" | ");
	const colors = plan.brand.colors.length ? plan.brand.colors.join(", ") : "brand-matched professional palette";
	return [
		`Create a ${plan.image_type} for ${plan.platform}.`,
		`Business: ${plan.brand.name}. Industry: ${plan.brand.industry}. Region: ${plan.brand.region}.`,
		`Offer context: ${plan.brand.offer}.`,
		`Content title: ${input.title}. Core idea: ${contentIdea}.`,
		`Target customer: ${plan.audience.persona}. ${plan.audience.customer_context}.`,
		`Visual style: ${plan.style}. Use the brand palette as subtle inspiration: ${colors}.`,
		"Composition: one clear subject, realistic service context, uncluttered background, clean negative space, campaign-quality lighting.",
		"Show people, places, product/service context, mood, proof, and outcome. Do not show dashboards, fake documents, fake charts, or screens unless the content specifically requires it.",
		"Do not include readable text, logos, watermarks, labels, captions, letters, numbers, UI text, signs, or poster copy inside the image unless a human reviewer explicitly asks for text.",
		proof ? `Grounding references to respect visually, without copying protected assets: ${proof}.` : "",
	].filter(Boolean).join(" ");
}

function negativePrompt(): string {
	return [
		"readable text",
		"fake text",
		"random letters",
		"misspelled words",
		"logos",
		"watermarks",
		"signatures",
		"document text",
		"chart labels",
		"UI screenshots",
		"extra fingers",
		"extra hands",
		"missing fingers",
		"fused fingers",
		"extra arms",
		"duplicate people",
		"warped faces",
		"uncanny smile",
		"cluttered composition",
		"low quality",
		"blurry",
	].join(", ");
}

export function buildMarketingImagePromptPlan(input: MarketingImageWorkflowInput): MarketingImagePromptPlan {
	const profile = getBusinessProfile();
	const website = getLatestWebsiteContext();
	const latestResearch = getLatestResearchJob();
	const personas = getPersonas();
	const persona = selectedPersona(personas, input.persona_id);
	const websiteColors = website?.colors || [];
	const colors = uniq([profile.brand_primary, profile.brand_secondary, ...websiteColors], 6);
	const sourceList = uniq([
		...researchItems(latestResearch?.brief, "messaging-angles"),
		...researchItems(latestResearch?.brief, "pains-triggers"),
		...textToPoints(website?.important_context || ""),
	], 6);
	const contextSources = uniqSources([
		...sourceReferences(input),
		...websiteSources(website),
		...sourceList.map((evidence) => ({
			type: "research_context",
			title: latestResearch?.title || "Latest research",
			evidence,
		})),
	]);

	const base = {
		agent: "prompt_builder" as const,
		model: getServerEnv("BDLP_OPENAI_IMAGE_MODEL", "gpt-image-2"),
		provider: "openai-gpt-image" as const,
		platform: channelPlatform(input.channel, input.channel_label),
		image_type: imageTypeForChannel(input.channel),
		style: getServerEnv("BDLP_IMAGE_STYLE", "realistic, clean, premium, useful, brand-safe, warm professional lighting"),
		size: imageSizeForChannel(input.channel),
		quality: getServerEnv("BDLP_OPENAI_IMAGE_QUALITY", "high"),
		output_format: getServerEnv("BDLP_OPENAI_IMAGE_FORMAT", "png"),
		brand: {
			name: profile.business_name || "the business",
			industry: profile.industry || "the target industry",
			region: profile.target_region || "the target region",
			colors,
			voice: website?.brand_voice || profile.brand_voice || "clear, helpful, and evidence-led",
			offer: firstSentence(profile.offer_summary || profile.market_position || website?.services, 260),
		},
		audience: {
			persona: persona?.name || "Primary buyer",
			customer_context: firstSentence(persona?.bio || profile.ideal_customer_profile || profile.target_segments, 260),
			pain_points: uniq(textToPoints(persona?.pain_points || profile.common_objections || "").concat(researchItems(latestResearch?.brief, "pains-triggers")), 5),
			decision_factors: uniq(textToPoints(persona?.decision_factors || profile.qualification_rules || "").concat(researchItems(latestResearch?.brief, "ux-expectations")), 5),
		},
		context_sources: contextSources,
	};

	return {
		...base,
		prompt: buildPromptText(base, input),
		negative_prompt: negativePrompt(),
		instructions: [
			"Use scraped website context, saved research, persona data, and the approved text item before image generation.",
			"Keep text out of the generated image by default so captions, headlines, and CTA copy stay editable in BDLP.",
			"Generate the visual only after a human approves the prompt plan.",
			"Save the final asset to the generated work library and attach it to the review item before scheduling.",
		],
	};
}

function uniqSources(sources: MarketingImagePromptPlan["context_sources"]): MarketingImagePromptPlan["context_sources"] {
	const seen = new Set<string>();
	const output: MarketingImagePromptPlan["context_sources"] = [];
	for (const source of sources) {
		const title = cleanText(source.title, 140);
		const evidence = cleanText(source.evidence, 300);
		if (!title && !evidence) continue;
		const key = `${source.type}|${title}|${evidence}`.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		output.push({ ...source, title, evidence });
		if (output.length >= 10) break;
	}
	return output;
}

export function buildMarketingImageEditPlan(promptPlan: MarketingImagePromptPlan): MarketingImageEditPlan {
	const colors = promptPlan.brand.colors.length ? promptPlan.brand.colors.join(", ") : "the saved brand palette";
	const editPrompt = [
		"Refine this marketing image while preserving the approved concept.",
		`Brand fit: align lighting, tone, and accent colors with ${promptPlan.brand.name} using ${colors}.`,
		"Fix AI visual issues: normal anatomy, natural hands, realistic faces, clean perspective, no duplicate limbs, no odd artifacts.",
		"Remove all readable text, random letters, logos, watermarks, signs, fake labels, fake UI, and poster copy unless explicitly approved.",
		`Crop and compose for ${promptPlan.platform} at ${promptPlan.size}, with a clean focal point and enough negative space for surrounding app copy.`,
		"Keep it realistic, professional, uncluttered, and ready for human review.",
	].join(" ");

	return {
		agent: "editing_agent",
		model: promptPlan.model,
		provider: "openai-gpt-image",
		size: promptPlan.size,
		quality: promptPlan.quality,
		output_format: promptPlan.output_format,
		reference_image_required: true,
		edit_prompt: editPrompt,
		passes: [
			{ name: "Brand fit", checks: ["Palette feels consistent", "Lighting and mood match brand voice", "No copied logos or protected visual assets"] },
			{ name: "AI cleanup", checks: ["Hands and faces look natural", "No duplicate limbs or warped anatomy", "No strange artifacts"] },
			{ name: "No-text compliance", checks: ["No readable text", "No fake labels", "No watermarks or signatures"] },
			{ name: "Platform crop", checks: [`Safe composition for ${promptPlan.size}`, "Clear subject", "Negative space remains usable"] },
			{ name: "Review readiness", checks: ["Asset matches the approved content item", "Alt text can be written from the visual", "Ready to attach to Review Calendar"] },
		],
	};
}

export function buildOpenAiImageGenerationRequest(plan: MarketingImagePromptPlan): MarketingImageOpenAiRequest {
	return {
		endpoint: "images.generations",
		model: plan.model,
		prompt: plan.prompt,
		size: plan.size,
		quality: plan.quality,
		output_format: plan.output_format,
		background: getServerEnv("BDLP_OPENAI_IMAGE_BACKGROUND", "auto"),
		notes: [
			"Preview payload only. No API call is made until BDLP_OPENAI_IMAGE_API_ENABLED=true and BDLP_OPENAI_API_KEY is set.",
			"Store returned Base64 image bytes as a media asset, then attach the asset to the content item.",
		],
	};
}

export function buildOpenAiImageEditRequest(plan: MarketingImageEditPlan): MarketingImageOpenAiRequest {
	return {
		endpoint: "images.edits",
		model: plan.model,
		prompt: plan.edit_prompt,
		size: plan.size,
		quality: plan.quality,
		output_format: plan.output_format,
		input_fidelity: getServerEnv("BDLP_OPENAI_IMAGE_INPUT_FIDELITY", "high"),
		notes: [
			"Preview payload only. The edit call will require the generated/reference image file when the API layer is enabled.",
			"Use this pass to repair brand fit, composition, and common AI image artifacts before scheduling.",
		],
	};
}

export function openAiImageApiConfigured(): boolean {
	const enabled = /^(1|true|yes|on)$/i.test(getServerEnv("BDLP_OPENAI_IMAGE_API_ENABLED", "false"));
	return enabled && Boolean(getServerEnv("BDLP_OPENAI_API_KEY"));
}

export function buildMarketingImageWorkflow(input: MarketingImageWorkflowInput): MarketingImageAssetWorkflow {
	const promptPlan = buildMarketingImagePromptPlan(input);
	const editPlan = buildMarketingImageEditPlan(promptPlan);
	const configured = openAiImageApiConfigured();
	return {
		item: {
			id: cleanText(input.id, 120),
			title: input.title,
			channel: input.channel,
			campaign: cleanText(input.campaign, 160),
		},
		status: configured ? "planned" : "blocked",
		message: configured
			? "GPT Image provider credentials are configured. Human approval should still happen before live generation."
			: "GPT Image workflow is scaffolded, but live API calls are disabled until BDLP_OPENAI_IMAGE_API_ENABLED=true and BDLP_OPENAI_API_KEY is set.",
		prompt_agent: promptPlan,
		editing_agent: editPlan,
		provider_requests: {
			generation: buildOpenAiImageGenerationRequest(promptPlan),
			edit: buildOpenAiImageEditRequest(editPlan),
		},
		review_queue_steps: [
			"Review prompt agent plan",
			"Approve generation payload",
			"Generate image through selected provider",
			"Run editing agent cleanup pass",
			"Attach asset to Review Calendar item",
			"Approve, schedule, or regenerate",
		],
	};
}

export function buildMarketingImageWorkflowForCalendarItem(item: ContentCalendarItem): MarketingImageAssetWorkflow {
	return buildMarketingImageWorkflow({
		id: item.id,
		title: item.title,
		body: item.body,
		preview_text: item.preview_text,
		channel: item.channel,
		channel_label: item.channel_label,
		persona_id: item.persona_id,
		campaign: item.campaign,
		image_prompt: item.image_prompt,
		source_references: item.source_references,
		source_reference_data: item.source_reference_data,
	});
}

export function buildMarketingImageWorkflowForSocialItem(item: SocialContentItem): MarketingImageAssetWorkflow {
	return buildMarketingImageWorkflow({
		id: item.id,
		title: item.title,
		body: item.body,
		channel: item.channel,
		channel_label: item.channel,
		persona_id: item.persona_id,
		campaign: item.campaign,
		image_prompt: item.image_prompt,
		source_references: item.source_references,
		source_reference_data: item.source_reference_data,
	});
}
