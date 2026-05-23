import { textToPoints } from "../data/bdlp";
import type { BusinessProfile } from "../data/bdlp";
import type { KimiWorkspaceSnapshot } from "./kimi-db";
import type { NewsItem } from "./news-db";
import type { Persona } from "./persona-db";
import type { ResearchBrief, ResearchCitation, ResearchCompetitor } from "./research-db";
import type { SeoKeywordPhrase } from "./seo-map-db";
import type { WebsitePageSummary } from "./website-context-db";

export type ClaimStatus = "verified" | "context-backed" | "inferred" | "needs-proof";
export type ClaimRisk = "low" | "medium" | "high";

export type BlogResearchPackSource = {
	id: string;
	type:
		| "business_context"
		| "website_page"
		| "research_brief"
		| "seo_keyword"
		| "fresh_news"
		| "persona"
		| "uploaded_file"
		| "competitor"
		| "editorial_inference";
	label: string;
	url: string;
	summary: string;
	evidence: string[];
	status: ClaimStatus;
};

export type BlogResearchPack = {
	topic: string;
	audience: string;
	editorial_angle: string;
	search_intent: string;
	core_promise: string;
	proof_needed: string[];
	claims_to_avoid: string[];
	sources: BlogResearchPackSource[];
	source_references: string[];
};

export type BlogClaimLedgerItem = {
	claim: string;
	status: ClaimStatus;
	risk: ClaimRisk;
	source_ids: string[];
	review_note: string;
};

export type BlogEditorialPipeline = {
	research_brief: {
		summary: string;
		source_count: number;
		source_references: string[];
	};
	angle_selection: {
		topic: string;
		angle: string;
		audience: string;
		why_this_angle: string;
	};
	search_intent: {
		primary_intent: string;
		seo_keyword: string;
		secondary_keywords: string[];
		cta: string;
	};
	outline: Array<{
		level: "h1" | "h2" | "h3";
		text: string;
		purpose: string;
	}>;
	first_draft: {
		source: "kimi" | "local";
		excerpt: string;
		word_count: number;
	};
	evidence_check: {
		claim_ledger: BlogClaimLedgerItem[];
		warnings: string[];
	};
	copy_edit: {
		removed_ai_tells: string[];
		editor_notes: string[];
	};
	seo_pass: {
		seo_title: string;
		meta_description: string;
		slug: string;
		natural_keywords: string[];
		faq: Array<{ question: string; answer: string }>;
		internal_links: string[];
	};
	brand_voice_pass: {
		voice_summary: string;
		checks: string[];
	};
	final_article: {
		title: string;
		html: string;
		excerpt: string;
		word_count: number;
		h2_count: number;
	};
};

export type BlogQualityGate = {
	passed: boolean;
	status: "review" | "draft";
	score: number;
	word_count: number;
	h2_count: number;
	source_count: number;
	banned_phrase_hits: string[];
	blockers: string[];
	warnings: string[];
};

export type BlogEditorialPackage = {
	version: 1;
	generated_at: string;
	input: {
		title: string;
		campaign: string;
		content_role: string;
		source_labels: string[];
	};
	research_pack: BlogResearchPack;
	pipeline: BlogEditorialPipeline;
	quality_gate: BlogQualityGate;
	final: {
		title: string;
		html: string;
		seo_title: string;
		meta_description: string;
		slug: string;
		natural_keywords: string;
		excerpt: string;
		faq_block: string;
		internal_link_suggestions: string;
		source_references: string;
		approval_warnings: string;
		publish_readiness_score: number;
		status: "review" | "draft";
		newsletter_seed: string;
		social_seed: string;
		image_prompt: string;
	};
};

export type BlogEditorialInput = {
	title?: unknown;
	body?: unknown;
	campaign?: unknown;
	content_role?: unknown;
	persona_id?: unknown;
	source_labels?: unknown;
	source_references?: unknown;
	uniqueness_angle?: unknown;
	avoid_titles?: unknown;
	index?: number;
};

const bannedAiPhrases = [
	"are you ready",
	"cultivate",
	"cutting-edge",
	"digital landscape",
	"drive growth",
	"elevate your",
	"elevate",
	"ever-evolving",
	"fluff",
	"game-changing",
	"game changer",
	"here's the thing",
	"hot this not that",
	"in today's world",
	"invaluable",
	"leverage",
	"like a glove",
	"no longer a luxury",
	"not this but that",
	"secret weapon",
	"seamless",
	"stay ahead of the curve",
	"transform your",
	"unlock",
	"unleash",
	"world-class",
];

const highRiskClaimPattern =
	/\b(\d+%|\d+x|number one|best|guaranteed|guarantee|proven results|instant|risk-free|award-winning|case studies?|real-world examples|certified|cure|diagnose|painless|permanent|always|never)\b/i;

function hasUnsupportedHighRiskClaim(value: string): boolean {
	return splitSentences(value).some((sentence) =>
		highRiskClaimPattern.test(sentence) &&
		!/\b(verify|check|avoid|do not|does not|if the article mentions|those claims need|before publishing|before the draft is approved|without human-approved proof|needs proof)\b/i.test(sentence)
	);
}

function cleanText(value: unknown, limit = 4000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/[ \t]{2,}/g, " ")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, limit);
}

function oneLine(value: unknown, limit = 220): string {
	return cleanText(value, limit).replace(/\s+/g, " ").trim();
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function htmlToText(value: string): string {
	return value
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function splitSentences(value: string): string[] {
	return htmlToText(value)
		.split(/(?<=[.!?])\s+(?=(?:["'])?[A-Z0-9])/g)
		.map((item) => oneLine(item, 360))
		.filter(Boolean);
}

function wordCount(value: string): number {
	return htmlToText(value).split(/\s+/).filter(Boolean).length;
}

function h2Count(value: string): number {
	return (value.match(/<h2\b/gi) || []).length;
}

function slugify(value: string): string {
	return oneLine(value, 120)
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 78) || "blog-draft";
}

function titleCase(value: string): string {
	return oneLine(value, 140)
		.toLowerCase()
		.replace(/\b(wordpress|seo|ux|ui|cta|faq|ai|bdlp|it)\b/g, (match) => {
			if (match === "wordpress") return "WordPress";
			return match.toUpperCase();
		})
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/\b(And|For|With|To|Of|A|The|Before|After)\b/g, (word) => word.toLowerCase())
		.replace(/^\w/, (letter) => letter.toUpperCase());
}

function unique(values: string[], limit = values.length): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	for (const value of values) {
		const clean = oneLine(value, 360);
		if (!clean) continue;
		const key = clean.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		output.push(clean);
		if (output.length >= limit) break;
	}
	return output;
}

function firstPoint(value: unknown, fallback: string): string {
	return textToPoints(String(value || ""))[0] || fallback;
}

function points(value: unknown, limit = 6): string[] {
	return textToPoints(String(value || "")).slice(0, limit).map((item) => oneLine(item, 360)).filter(Boolean);
}

function sourceReference(source: BlogResearchPackSource): string {
	return source.url ? `${source.label} - ${source.url}` : `${source.label}: ${source.summary}`;
}

function sourceId(type: BlogResearchPackSource["type"], index: number): string {
	return `${type}-${index + 1}`;
}

function publicHttpUrl(value: unknown): string {
	const raw = String(value || "").trim();
	if (!raw) return "";
	try {
		const url = new URL(raw);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "";
		url.hash = "";
		return url.toString();
	} catch {
		return "";
	}
}

function sourceReferenceUrl(value: unknown): string {
	const match = String(value || "").match(/https?:\/\/[^\s<>"')]+/i);
	return match ? publicHttpUrl(match[0].replace(/[),.]+$/, "")) : "";
}

function sourceReferenceLabel(value: string): string {
	const url = sourceReferenceUrl(value);
	if (!url) return oneLine(value, 180);
	return oneLine(value.replace(url, "").replace(/[-:|\s]+$/g, "").trim(), 180) || url;
}

function inputSourceReferenceSources(input: BlogEditorialInput): BlogResearchPackSource[] {
	const raw = Array.isArray(input.source_references)
		? input.source_references
		: String(input.source_references || "").split(/\n+/);
	return raw
		.map((item) => cleanText(item, 1000))
		.map((item, index) => {
			const url = sourceReferenceUrl(item);
			if (!url) return null;
			return {
				id: `input-source-${index + 1}`,
				type: "editorial_inference" as const,
				label: sourceReferenceLabel(item),
				url,
				summary: "Source reference supplied by the generation step.",
				evidence: [sourceReferenceLabel(item)],
				status: "verified" as const,
			};
		})
		.filter((source): source is BlogResearchPackSource => Boolean(source));
}

function publicSourceReferences(sources: BlogResearchPackSource[]): BlogResearchPackSource[] {
	return sources.filter((source) => publicHttpUrl(source.url));
}

function sourceReferencesSection(sources: BlogResearchPackSource[]): string {
	const linked = publicSourceReferences(sources).slice(0, 8);
	if (!linked.length) return "";
	const items = linked
		.map((source) => `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">${escapeHtml(source.label)}</a></li>`)
		.join("");
	return `<h2>Sources</h2><p>These links informed the article.</p><ul>${items}</ul>`;
}

function keywordCandidates(snapshot: KimiWorkspaceSnapshot): SeoKeywordPhrase[] {
	return (snapshot.seo_content_map?.payload.keywords || [])
		.filter((keyword) =>
			keyword.content_type.toLowerCase().includes("blog") ||
			keyword.intent_stage === "learning" ||
			keyword.intent_stage === "problem_aware" ||
			keyword.intent_stage === "comparing"
		)
		.sort((left, right) => {
			const leftPriority = Number(left.priority) || 0;
			const rightPriority = Number(right.priority) || 0;
			if (rightPriority !== leftPriority) return rightPriority - leftPriority;
			return (right.transactional_intent_score || 0) - (left.transactional_intent_score || 0);
		});
}

function isWeakTitle(value: string): boolean {
	const title = oneLine(value, 180);
	return !title ||
		title.length > 96 ||
		/\b(maximizing|boost|unlock|transform|bespoke it solutions transform|full potential|business productivity with custom web development|stay ahead)\b/i.test(title) ||
		/\b(with a strong base|centurion|pretoria|johannesburg|south africa)\b/i.test(title) ||
		/\bbest\b.*\bservices?\b/i.test(title) ||
		/,\s*with\b/i.test(title) ||
		/\b(blog|post|campaign|helpful|offer|news angle)\s+\d*\b/i.test(title);
}

function normalizeTopic(value: string, fallback: string): string {
	const clean = oneLine(value, 160)
		.replace(/\([^)]*\)/g, "")
		.replace(/\bbuilds?\s+business\s+productivity\s+systems?[\s,]+not\s+only\s+websites?\.?/gi, "business productivity systems")
		.replace(/\bwith\s+a\s+strong\s+base\s+in\s+[^.,:;]+/gi, " ")
		.replace(/\b(best|hire|book|consultation|services?|consultants?|specialists?|agency|company)\b/gi, " ")
		.replace(/\b(South Africa|South|Africa|Centurion|Pretoria|Johannesburg|Johannesb\w*)\b/gi, " ")
		.replace(/[,.]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return titleCase(clean || fallback);
}

function selectKeyword(input: BlogEditorialInput, snapshot: KimiWorkspaceSnapshot): SeoKeywordPhrase | null {
	const candidates = keywordCandidates(snapshot);
	if (!candidates.length) return null;
	const title = oneLine(input.title, 180).toLowerCase();
	const match = title
		? candidates.find((keyword) => title.includes(keyword.phrase.toLowerCase()) || keyword.phrase.toLowerCase().includes(title))
		: null;
	return match || candidates[Math.abs(input.index || 0) % candidates.length] || null;
}

function selectPersona(snapshot: KimiWorkspaceSnapshot, personaId: unknown): Persona | null {
	const id = oneLine(personaId, 80);
	return snapshot.personas.find((persona) => persona.id === id) || snapshot.personas[0] || null;
}

function audienceFor(profile: BusinessProfile, persona: Persona | null): string {
	const personaRole = oneLine(persona?.role, 160);
	if (personaRole && !/\b(test|verification|codex|research-heavy evaluator)\b/i.test(personaRole)) return personaRole;
	return firstPoint(profile.target_segments, profile.ideal_customer_profile || "the reader");
}

function topicFromInput(input: BlogEditorialInput, snapshot: KimiWorkspaceSnapshot, keyword: SeoKeywordPhrase | null): string {
	const inputTitle = oneLine(input.title, 140);
	if (inputTitle && !isWeakTitle(inputTitle)) return normalizeTopic(inputTitle, snapshot.profile.industry || "the decision");
	if (keyword?.recommended_title) return normalizeTopic(keyword.recommended_title, keyword.phrase);
	if (keyword?.phrase) return normalizeTopic(keyword.phrase, snapshot.profile.industry || "the decision");
	const researchAngle = Object.values(snapshot.latest_research.brief?.sections || {})
		.flatMap((section) => section.items || [])
		.map((item) => oneLine(item, 120))
		.find(Boolean);
	return normalizeTopic(researchAngle || snapshot.profile.key_services || snapshot.profile.industry, "the buyer decision");
}

function titleVariant(baseTitle: string, uniquenessAngle = ""): string {
	const angle = oneLine(uniquenessAngle, 120).toLowerCase();
	if (!angle) return baseTitle;
	const base = oneLine(baseTitle.split(":")[0] || baseTitle, 82);
	if (/\bobjection\b/.test(angle)) return `${base}: The Buyer Objection Angle`;
	if (/\bproof|evidence\b/.test(angle)) return `${base}: The Proof Trail to Check`;
	if (/\brisk|mistake\b/.test(angle)) return `${base}: The Risk Check Most Teams Miss`;
	if (/\bcomparison|compare\b/.test(angle)) return `${base}: What to Compare Before You Commit`;
	if (/\bimplementation|handoff|process\b/.test(angle)) return `${base}: The Handoff Questions to Ask`;
	if (/\baftercare|maintenance|support\b/.test(angle)) return `${base}: What Happens After the First Fix`;
	return `${base}: ${titleCase(uniquenessAngle)}`;
}

function titleForTopic(topic: string, keyword: SeoKeywordPhrase | null, uniquenessAngle = ""): string {
	const suggested = oneLine(keyword?.recommended_title, 110);
	if (suggested && !isWeakTitle(suggested)) return titleVariant(titleCase(suggested), uniquenessAngle);
	const lower = topic.toLowerCase();
	if (/\bshared inbox|team inbox|mailbox|email\b/.test(lower)) {
		return titleVariant("Shared Inbox Accountability: How to Stop Client Emails Falling Through the Cracks", uniquenessAngle);
	}
	if (/\bwordpress\b/.test(lower) && /\b(security|maintenance|vulnerability|malware|backup)\b/.test(lower)) {
		return titleVariant("WordPress Security Maintenance: What Small Businesses Should Check First", uniquenessAngle);
	}
	if (/\bwordpress\b/.test(lower) && /\b(plugin|custom|development)\b/.test(lower)) {
		return titleVariant("Custom WordPress Development: When Another Plugin Is No Longer Enough", uniquenessAngle);
	}
	if (/\bperformance|speed|core web vitals|slow\b/.test(lower)) {
		return titleVariant("Website Performance: What a Slow WordPress Site Is Really Costing You", uniquenessAngle);
	}
	if (/\bwhite[- ]label|agency|outsourcing\b/.test(lower)) {
		return titleVariant("White-Label WordPress Support: How Agencies Can Add Technical Capacity Without Losing Control", uniquenessAngle);
	}
	if (/\bautomation|workflow|dashboard|ai workflow\b/.test(lower)) {
		return titleVariant("Business Automation: What to Map Before You Buy Another Tool", uniquenessAngle);
	}
	if (/^(how|what|why|when)\b/i.test(topic)) return titleVariant(titleCase(topic), uniquenessAngle);
	return titleVariant(`${titleCase(topic)}: What to Check Before You Commit`, uniquenessAngle);
}

function metaFor(title: string, keyword: SeoKeywordPhrase | null): string {
	const candidate = keyword?.rationale
		? `A practical guide to ${keyword.phrase} with decision checks, proof notes, and a lower-risk next step.`
		: `A practical guide to ${title.toLowerCase()} with decision checks, proof notes, and a lower-risk next step.`;
	return oneLine(candidate, 155);
}

function ctaFor(profile: BusinessProfile, keyword: SeoKeywordPhrase | null): string {
	return oneLine(keyword?.cta, 160) ||
		`Start with a focused review of ${firstPoint(profile.offer_summary, "the current workflow, website, or technical risk")}.`;
}

function pageSources(pages: WebsitePageSummary[] = []): BlogResearchPackSource[] {
	return pages
		.filter((page) => page.url && (page.page_type === "home" || page.page_type === "service" || page.page_type === "blog" || page.page_type === "case_study"))
		.slice(0, 8)
		.map((page, index) => ({
			id: sourceId("website_page", index),
			type: "website_page" as const,
			label: page.title || page.url,
			url: page.url,
			summary: oneLine(page.description || page.excerpt || page.title, 360),
			evidence: unique([...(page.headings || []), page.excerpt].filter(Boolean), 5),
			status: "verified" as const,
		}));
}

function newsSources(items: NewsItem[] = []): BlogResearchPackSource[] {
	return items
		.filter((item) => item.url && item.source !== "local research fallback")
		.slice(0, 5)
		.map((item, index) => ({
			id: sourceId("fresh_news", index),
			type: "fresh_news" as const,
			label: item.title,
			url: item.url,
			summary: oneLine(item.summary || item.angle, 420),
			evidence: unique([item.source, item.published_at, item.angle].filter(Boolean), 4),
			status: "verified" as const,
		}));
}

function researchSources(brief: ResearchBrief | null): BlogResearchPackSource[] {
	if (!brief) return [];
	const sections = Object.entries(brief.sections || {})
		.filter(([, section]) => Array.isArray(section.items) && section.items.length)
		.slice(0, 6)
		.map(([id, section], index) => ({
			id: sourceId("research_brief", index),
			type: "research_brief" as const,
			label: section.title || id,
			url: "",
			summary: oneLine((section.items || []).slice(0, 3).join(" "), 520),
			evidence: unique(section.items || [], 5),
			status: "context-backed" as const,
		}));
	const citations = (brief.sections?.["citations-sources"]?.citations || []) as ResearchCitation[];
	const citationSources = citations.slice(0, 4).map((citation, index) => ({
		id: `research-citation-${index + 1}`,
		type: "research_brief" as const,
		label: citation.label,
		url: citation.url,
		summary: citation.type || "Research citation",
		evidence: [citation.type || "Research citation"],
		status: "verified" as const,
	}));
	return [...sections, ...citationSources];
}

function competitorSources(brief: ResearchBrief | null): BlogResearchPackSource[] {
	const competitors = (brief?.sections?.["competitor-analysis"]?.competitors || []) as ResearchCompetitor[];
	return competitors
		.filter((competitor) => competitor.name || competitor.url)
		.slice(0, 4)
		.map((competitor, index) => ({
			id: sourceId("competitor", index),
			type: "competitor" as const,
			label: competitor.name || competitor.url || `Competitor ${index + 1}`,
			url: competitor.url || "",
			summary: oneLine(competitor.gaps || competitor.strengths || competitor.snippet, 420),
			evidence: unique([competitor.strengths || "", competitor.gaps || "", competitor.evidence || ""], 4),
			status: competitor.url ? "verified" as const : "inferred" as const,
		}));
}

function buildResearchPack(input: BlogEditorialInput, snapshot: KimiWorkspaceSnapshot): {
	pack: BlogResearchPack;
	keyword: SeoKeywordPhrase | null;
	persona: Persona | null;
	title: string;
} {
	const profile = snapshot.profile;
	const keyword = selectKeyword(input, snapshot);
	const persona = selectPersona(snapshot, input.persona_id);
	const topic = topicFromInput(input, snapshot, keyword);
	const uniquenessAngle = oneLine(input.uniqueness_angle, 120);
	const title = titleForTopic(topic, keyword, uniquenessAngle);
	const audience = audienceFor(profile, persona);
	const sourceLabels = Array.isArray(input.source_labels) ? input.source_labels.map((item) => oneLine(item, 80)).filter(Boolean) : [];
	const businessSource: BlogResearchPackSource = {
		id: "business-context-1",
		type: "business_context",
		label: profile.business_name || "Business Context",
		url: "",
		summary: oneLine(profile.offer_summary || profile.market_position || profile.industry, 700),
		evidence: unique([
			profile.offer_summary,
			profile.market_position,
			profile.differentiation,
			profile.proof_assets,
			profile.common_objections,
		].filter(Boolean), 8),
		status: "context-backed",
	};
	const personaSource: BlogResearchPackSource | null = persona
		? {
				id: "persona-1",
				type: "persona",
				label: persona.name || persona.role || "Persona",
				url: "",
				summary: oneLine([persona.role, persona.pain_points, persona.decision_factors].filter(Boolean).join(" "), 520),
				evidence: unique([persona.pain_points, persona.goals, persona.decision_factors].flatMap((value) => points(value || "", 3)), 8),
				status: "context-backed",
			}
		: null;
	const seoSource: BlogResearchPackSource | null = keyword
		? {
				id: "seo-keyword-1",
				type: "seo_keyword",
				label: keyword.phrase,
				url: keyword.recommended_page || "",
				summary: oneLine(`${keyword.intent_label}. ${keyword.rationale}`, 520),
				evidence: unique([keyword.content_type, keyword.intent_stage, keyword.cta, keyword.recommended_title, keyword.rationale].filter(Boolean), 6),
				status: "context-backed",
			}
		: null;
	const attachmentSources = snapshot.business_attachment_cards.slice(0, 5).map((card, index) => ({
		id: sourceId("uploaded_file", index),
		type: "uploaded_file" as const,
		label: card.title || card.label,
		url: "",
		summary: oneLine([card.value, ...(card.items || [])].filter(Boolean).join(" "), 520),
		evidence: unique(card.items || [], 4),
		status: "context-backed" as const,
	}));
	const inferenceSource: BlogResearchPackSource = {
		id: "editorial-inference-1",
		type: "editorial_inference",
		label: "Editorial inference",
		url: "",
		summary: sourceLabels.length
			? `Generated from selected source labels: ${sourceLabels.join(", ")}.`
			: "Generated from the strongest available saved context and quality rules.",
		evidence: sourceLabels,
		status: "inferred",
	};
	const sources = [
		businessSource,
		personaSource,
		seoSource,
		...pageSources(snapshot.website_context?.pages || []),
		...researchSources(snapshot.latest_research.brief),
		...competitorSources(snapshot.latest_research.brief),
		...newsSources(snapshot.fresh_news),
		...attachmentSources,
		...inputSourceReferenceSources(input),
		inferenceSource,
	].filter((source): source is BlogResearchPackSource => Boolean(source));
	const sourceReferences = unique(sources.map(sourceReference), 16);
	const proofNeeded = unique([
		...points(profile.proof_assets, 5),
		"Specific examples, screenshots, source links, or client-approved proof should be checked before publishing.",
	], 8);
	const claimsToAvoid = [
		"Do not invent statistics, rankings, awards, case studies, client names, certifications, pricing, guarantees, or security outcomes.",
		"Do not imply medical, legal, financial, or security certainty without human-approved proof.",
		"Do not turn internal research notes into public source claims.",
	];
	return {
		keyword,
		persona,
		title,
		pack: {
			topic,
			audience,
			editorial_angle: uniquenessAngle || "proof-first decision path",
			search_intent: oneLine(keyword?.intent_label || `The reader wants a practical way to evaluate ${topic.toLowerCase()} before acting.`, 300),
			core_promise: oneLine(`Help ${audience} understand what to check, what proof matters, and what a lower-risk next step looks like.`, 300),
			proof_needed: proofNeeded,
			claims_to_avoid: claimsToAvoid,
			sources,
			source_references: sourceReferences,
		},
	};
}

function sourceByType(pack: BlogResearchPack, type: BlogResearchPackSource["type"]): BlogResearchPackSource | null {
	return pack.sources.find((source) => source.type === type) || null;
}

function sourceEvidence(pack: BlogResearchPack, type: BlogResearchPackSource["type"], fallback: string): string {
	const source = sourceByType(pack, type);
	return source?.evidence.find(Boolean) || source?.summary || fallback;
}

function readableList(items: string[], fallback: string, limit = 4): string[] {
	const clean = unique(items, limit);
	return clean.length ? clean : [fallback];
}

function removeAiTells(value: string): { text: string; removed: string[] } {
	let output = value;
	const removed: string[] = [];
	for (const phrase of bannedAiPhrases) {
		const pattern = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig");
		if (!pattern.test(output)) continue;
		removed.push(phrase);
		output = output.replace(pattern, "a clearer practical step");
	}
	output = output
		.replace(/\bAt\s+([A-Z][A-Za-z0-9&.\s]{2,40}),?\s+we understand\b/g, "$1 works from a simpler starting point")
		.replace(/\bContact us today\b/gi, "Start with a focused review")
		.replace(/\bthrive\b/gi, "make the next decision easier")
		.replace(/\s{2,}/g, " ");
	return { text: output, removed: unique(removed) };
}

function buildOutline(title: string): BlogEditorialPipeline["outline"] {
	return [
		{ level: "h1", text: title, purpose: "Make the search topic and practical angle clear." },
		{ level: "h2", text: "Start With the Problem, Not the Tool", purpose: "Stop the article opening like a pitch." },
		{ level: "h2", text: "What the Evidence Should Tell You", purpose: "Translate saved research and website context into decision criteria." },
		{ level: "h2", text: "The Buyer Questions to Answer", purpose: "Use persona pain and decision factors to shape the article." },
		{ level: "h2", text: "Proof to Check Before You Publish or Buy", purpose: "Prevent invented case studies, metrics, and unsupported claims." },
		{ level: "h2", text: "A Practical Way to Move Forward", purpose: "Give a clear low-pressure next step." },
		{ level: "h2", text: "Where BedlampDM Fits", purpose: "Connect the article to the offer without hard selling." },
		{ level: "h2", text: "FAQ", purpose: "Answer common decision questions in plain language." },
	];
}

function paragraph(value: string): string {
	return `<p>${escapeHtml(value)}</p>`;
}

function list(items: string[]): string {
	return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function angleVariant(angle: string): {
	problem_heading: string;
	evidence_heading: string;
	buyer_heading: string;
	proof_heading: string;
	move_heading: string;
	fit_heading: string;
	opening_focus: string;
	problem_focus: string;
	evidence_focus: string;
	buyer_questions: string[];
	proof_intro: string;
	move_intro: string;
	move_items: string[];
} {
	const lower = angle.toLowerCase();
	if (/\bobjection\b/.test(lower)) {
		return {
			problem_heading: "Start With the Objection, Not the Offer",
			evidence_heading: "What Would Make the Objection Reasonable?",
			buyer_heading: "The Questions Sitting Behind the Pushback",
			proof_heading: "Proof That Answers Doubt Directly",
			move_heading: "Turn the Objection Into a Smaller Decision",
			fit_heading: "Where BedlampDM Can Help Without Overselling",
			opening_focus: "The useful starting point is the objection the buyer would probably raise in a real conversation.",
			problem_focus: "Instead of treating resistance as a problem to overcome, use it as a map. It tells you what the reader has not seen yet: ownership, process, cost control, proof, or a credible next step.",
			evidence_focus: "A good article does not argue the reader into agreement. It shows what would make the concern fair, then answers it with concrete context.",
			buyer_questions: [
				"What would make this feel too risky?",
				"What proof would reduce that concern?",
				"What would the buyer need to see before trusting the recommendation?",
				"What smaller decision can happen before the bigger commitment?",
			],
			proof_intro: "For an objection-led article, proof should answer the hesitation in plain language.",
			move_intro: "A useful next step is not a leap. It is a smaller check that lets the buyer test whether the concern is real.",
			move_items: [
				"Write the objection in the buyer's words.",
				"Name the evidence that would answer it.",
				"Separate process concerns from technical concerns.",
				"Offer one focused review before asking for a bigger commitment.",
			],
		};
	}
	if (/\bcomparison|compare\b/.test(lower)) {
		return {
			problem_heading: "Compare the Decision, Not Just the Options",
			evidence_heading: "The Evidence That Makes Comparison Useful",
			buyer_heading: "Questions That Separate Fit From Noise",
			proof_heading: "Proof Points Worth Comparing Side by Side",
			move_heading: "Build a Shortlist Without Guesswork",
			fit_heading: "Where BedlampDM Fits in the Comparison",
			opening_focus: "The useful angle is comparison: what should the buyer compare before they commit time, budget, or trust?",
			problem_focus: "Most comparisons become shallow because they start with features. A better comparison starts with the working situation, the risk, and the proof needed to choose responsibly.",
			evidence_focus: "The article should help a reader compare process, ownership, trade-offs, proof, and next-step clarity.",
			buyer_questions: [
				"What does each option make easier?",
				"What risk does each option leave unsolved?",
				"What proof is available before work starts?",
				"Which option gives the buyer a smaller first step?",
			],
			proof_intro: "Comparison copy needs proof that can be inspected, not adjectives that sound decisive.",
			move_intro: "A comparison becomes useful when it turns into a practical shortlist.",
			move_items: [
				"List two or three realistic options.",
				"Write the trade-off for each option.",
				"Mark which claims have proof and which need checking.",
				"Choose the smallest review that can reduce uncertainty.",
			],
		};
	}
	if (/\brisk|mistake\b/.test(lower)) {
		return {
			problem_heading: "Find the Risk Before It Becomes Expensive",
			evidence_heading: "Signals That the Risk Is Real",
			buyer_heading: "Questions That Catch the Hidden Cost",
			proof_heading: "Proof That Should Exist Before You Trust the Claim",
			move_heading: "Reduce the Risk in a Small Step",
			fit_heading: "Where BedlampDM Fits When Risk Is the Issue",
			opening_focus: "The useful angle is risk: what could quietly go wrong if the decision is rushed?",
			problem_focus: "Risk rarely announces itself as one dramatic failure. It usually shows up as unclear ownership, fragile plugins, missed messages, vague scope, slow pages, or a process everyone works around.",
			evidence_focus: "The article should help the reader spot practical signals, not scare them with invented danger.",
			buyer_questions: [
				"What breaks if volume increases?",
				"Who owns the handoff when something is missed?",
				"Which claim needs evidence before it can be trusted?",
				"What can be reviewed before money is committed?",
			],
			proof_intro: "Risk-led content needs careful proof because fear without evidence is just pressure.",
			move_intro: "The right first move is a small diagnosis that separates real risk from vague anxiety.",
			move_items: [
				"Name the risk in operational language.",
				"Check whether the evidence supports it.",
				"Find the owner, system, and handoff involved.",
				"Fix or review the smallest risky point first.",
			],
		};
	}
	if (/\bhandoff|implementation|process\b/.test(lower)) {
		return {
			problem_heading: "Look at the Handoff Before the Tool",
			evidence_heading: "Evidence From the Process, Not the Pitch",
			buyer_heading: "Questions for the People Who Will Use It",
			proof_heading: "Proof That the Handoff Can Survive Real Work",
			move_heading: "Map the First Handoff",
			fit_heading: "Where BedlampDM Fits in the Working System",
			opening_focus: "The useful angle is implementation: how will this work when real people, inboxes, pages, requests, and decisions touch it?",
			problem_focus: "Many digital projects fail at the handoff, not the idea. The buyer needs to know who owns what, where information lands, and how the system keeps work visible.",
			evidence_focus: "A serious article should make the working path visible enough to test.",
			buyer_questions: [
				"Who owns the first response?",
				"Where does the request move next?",
				"What does the system make visible?",
				"What still relies on memory or manual checking?",
			],
			proof_intro: "Implementation proof should show process clarity, not just finished screenshots.",
			move_intro: "Start by mapping one handoff that matters to the buyer.",
			move_items: [
				"Pick one common request or enquiry.",
				"Write each handoff from arrival to resolution.",
				"Mark the unclear owner or missing status.",
				"Decide what the system must make visible.",
			],
		};
	}
	return {
		problem_heading: "Start With the Problem, Not the Tool",
		evidence_heading: "What the Evidence Should Tell You",
		buyer_heading: "The Buyer Questions to Answer",
		proof_heading: "Proof to Check Before You Publish or Buy",
		move_heading: "A Practical Way to Move Forward",
		fit_heading: "Where BedlampDM Fits",
		opening_focus: "The useful way to write about it is to slow the decision down with practical checks a busy buyer can actually use.",
		problem_focus: "A weak article jumps straight to features. A stronger article starts with the operational problem the reader already recognizes.",
		evidence_focus: "The article should be built from evidence, not from polish.",
		buyer_questions: [
			"What is broken, risky, slow, or unclear in the current setup?",
			"What would good look like once the issue is fixed?",
			"What trade-offs should the buyer understand before choosing a tool, plugin, supplier, or rebuild?",
			"What evidence would make the recommendation believable?",
		],
		proof_intro: "Proof is the difference between a useful article and an attractive guess.",
		move_intro: "Before buying another tool or commissioning a larger build, map the current situation in plain language.",
		move_items: [
			"Name the current friction in one sentence.",
			"List the people or systems involved.",
			"Mark where ownership, speed, trust, or visibility breaks down.",
			"Decide what proof would make a recommendation believable.",
			"Choose one small review before committing to a larger project.",
		],
	};
}

function makeArticleHtml(input: {
	title: string;
	pack: BlogResearchPack;
	profile: BusinessProfile;
	keyword: SeoKeywordPhrase | null;
	persona: Persona | null;
}): string {
	const { title, pack, profile, keyword, persona } = input;
	const business = profile.business_name || "the business";
	const color = /^#[0-9a-f]{6}$/i.test(profile.brand_primary) ? profile.brand_primary : "#179a55";
	const offer = firstPoint(profile.offer_summary, "the current website, workflow, or technical system");
	const position = firstPoint(profile.market_position, "a technical partner that turns unclear digital work into a more controlled plan");
	const buyerPain = sourceEvidence(pack, "persona", firstPoint(profile.common_objections, "the buyer needs clarity before trusting the next step"));
	const researchSignal = sourceEvidence(pack, "research_brief", "The strongest content angle is to make risk, proof, process, and next action easier to compare.");
	const websiteSignal = sourceEvidence(pack, "website_page", "The website context should shape tone, services, and internal link opportunities.");
	const seoSignal = keyword
		? `${keyword.phrase} is a ${keyword.intent_stage.replace(/_/g, " ")} topic. The page should answer the decision question before it sells.`
		: "The SEO angle should answer a real decision question before it sells.";
	const proofItems = readableList(pack.proof_needed, "Use only proof the business can verify before publishing.", 5);
	const competitorPoint = sourceEvidence(pack, "competitor", "Competitor comparison should focus on clarity, proof, process, and risk, not vague superiority.");
	const cta = ctaFor(profile, keyword);
	const editorialAngle = pack.editorial_angle || "proof-first decision path";
	const variant = angleVariant(editorialAngle);
	const publicSourceSection = sourceReferencesSection(pack.sources);
	const personaLine = persona
		? `${persona.name || "The selected persona"} is likely to care about ${firstPoint(persona.decision_factors, "risk, handoff quality, and proof")}.`
		: `The reader is likely to care about ${pack.audience}.`;
	const faqTopic = pack.topic.toLowerCase();
	if (editorialAngle !== "proof-first decision path") {
		const sections = [
			`<p class="eyebrow">${escapeHtml(business)}</p>`,
			`<h1>${escapeHtml(title)}</h1>`,
			paragraph(`${pack.audience} often arrive at ${pack.topic.toLowerCase()} with a practical question rather than a blank page. They are not asking for a bigger promise. They are asking how to make a decision without creating a new problem.`),
			paragraph(`This piece takes the ${editorialAngle.toLowerCase()} angle. That changes the job of the article: instead of explaining the whole category again, it focuses on the one decision frame a reader can use this week.`),
			`<h2>${escapeHtml(variant.problem_heading)}</h2>`,
			paragraph(variant.problem_focus),
			paragraph(`For ${business}, the useful connection is ${offer}. The copy should show when that kind of help is sensible, where it may be premature, and what should be checked first.`),
			paragraph(`The buyer tension is not abstract. ${buyerPain} That sentence should shape the article more than any generic service description.`),
			`<h2>${escapeHtml(variant.evidence_heading)}</h2>`,
			paragraph(variant.evidence_focus),
			paragraph(`The strongest source material here is not one magic statistic. It is the overlap between the business context, website context, research brief, SEO map, fresh signals, and persona notes.`),
			list([
				`Research signal: ${researchSignal}`,
				`Website signal: ${websiteSignal}`,
				`SEO signal: ${seoSignal}`,
				`Positioning signal: ${position}`,
			]),
			`<h2>${escapeHtml(variant.buyer_heading)}</h2>`,
			paragraph(`${personaLine} A good article should respect that pressure. It should help the reader sort the decision, not push them through it.`),
			list(variant.buyer_questions),
			paragraph(`These questions also keep the writing more human. They force the copy to deal with the reader's situation instead of drifting into polished but empty advice.`),
			"<h2>What to Document Before You Act</h2>",
			paragraph(`A useful next step is easier when the current situation is visible. Before any bigger recommendation, capture the trigger, owner, handoff, system, proof, risk, and decision that matter most.`),
			list([
				"Trigger: what keeps making this issue visible?",
				"Owner: who is responsible when it happens?",
				"Handoff: where does information move next?",
				"System: what tool, website, inbox, plugin, or workflow supports it?",
				"Proof: what would show the fix is worth doing?",
			]),
			`<h2>${escapeHtml(variant.proof_heading)}</h2>`,
			paragraph(variant.proof_intro),
			paragraph(`If the article makes claims about speed, security, outcomes, experience, reliability, case studies, or performance, those claims should be tied back to approved source material. Otherwise, keep the sentence modest.`),
			list(proofItems),
			paragraph(`Competitor context should not become theatre. ${competitorPoint}`),
			`<h2>${escapeHtml(variant.move_heading)}</h2>`,
			paragraph(variant.move_intro),
			list(variant.move_items),
			paragraph(`This is where strong copy becomes practical. It gives the reader a smaller action they can take without pretending the whole problem has already been solved.`),
			`<h2>${escapeHtml(variant.fit_heading)}</h2>`,
			paragraph(`${business} is positioned as ${position}. That matters most when the buyer needs a calm technical judgement, not a louder pitch.`),
			paragraph(`The article can close with a useful invitation: ${cta} That is specific enough to act on and restrained enough to trust.`),
			publicSourceSection,
			`<section class="cta"><strong>Next step</strong>${paragraph(`Start with a focused review of the current workflow, website, or technical risk. The aim is to understand the decision before choosing the fix.`)}</section>`,
			"<h2>FAQ</h2>",
			`<h3>Who is this article for?</h3>`,
			paragraph(`It is for ${pack.audience} who need a clearer way to evaluate ${faqTopic} before spending more time or money.`),
			`<h3>What should be checked before publishing?</h3>`,
			paragraph(`Verify service claims, examples, screenshots, performance notes, security wording, pricing, credentials, and any result claim against approved business proof and source URLs.`),
			`<h3>How is this angle different?</h3>`,
			paragraph(`It narrows the topic to one decision frame, then uses different questions, proof checks, and next-step logic so the reader gets a specific piece of advice instead of broad category commentary.`),
		];
		const body = `<article class="blog">${sections.join("")}</article>`;
		return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(metaFor(title, keyword))}"><style>body{margin:0;padding:28px;background:#f5f7f6;color:#17262b}.blog{max-width:840px;margin:0 auto;background:#fff;border:1px solid #dfe8e3;padding:42px;font-family:Arial,sans-serif;line-height:1.68}.eyebrow{margin:0 0 10px;color:${color};font-size:12px;font-weight:800;text-transform:uppercase}.blog h1{margin:0 0 18px;color:#18324a;font-size:40px;line-height:1.08}.blog h2{margin:34px 0 10px;color:#18324a;font-size:24px;line-height:1.22}.blog h3{margin:22px 0 8px;color:#18324a;font-size:19px}.blog p,.blog li{font-size:17px}.blog p{margin:0 0 16px}.blog ul{padding-left:22px;margin:0 0 18px}.blog li{margin:8px 0}.blog a{color:${color};font-weight:700}.cta{margin-top:30px;padding:18px;border-left:4px solid ${color};background:#f8fbfa}@media(max-width:720px){body{padding:0}.blog{border:0;padding:26px}.blog h1{font-size:31px}}</style></head><body>${body}</body></html>`;
	}
	const sections = [
		`<p class="eyebrow">${escapeHtml(business)}</p>`,
		`<h1>${escapeHtml(title)}</h1>`,
		paragraph(`${pack.topic} is usually framed as a technology decision. That is only half true. For ${pack.audience}, it is also a trust decision: what will this change, what could go wrong, and what proof is strong enough to justify the next step?`),
		paragraph(`This article takes the ${editorialAngle.toLowerCase()} angle. The point is to give repeat readers a fresh doorway into the business problem, with a different decision frame and different practical checks.`),
		paragraph(variant.opening_focus),
		`<h2>${escapeHtml(variant.problem_heading)}</h2>`,
		paragraph(variant.problem_focus),
		paragraph(`The friction might be missed handoffs, slow pages, unclear ownership, plugin risk, weak proof, or a website that makes the offer harder to trust than it needs to be.`),
		paragraph(`In this case, the saved business context points to ${offer}. That matters because the content should not sell a generic service. It should explain the specific situation where the service becomes useful.`),
		paragraph(`The buyer tension is simple: ${buyerPain}`),
		`<h2>${escapeHtml(variant.evidence_heading)}</h2>`,
		paragraph(`${variant.evidence_focus} For this draft, the strongest source signals are the saved business profile, the scanned website context, the latest research brief, the SEO map, current RSS/news items, and persona notes.`),
		paragraph(`Research signal: ${researchSignal}`),
		paragraph(`Website signal: ${websiteSignal}`),
		paragraph(`SEO signal: ${seoSignal}`),
		list([
			"Does the reader know what problem this solves?",
			"Can they see why this matters now?",
			"Can they inspect a process, example, source, or proof point?",
			"Does the next step feel small enough to take without pressure?",
		]),
		`<h2>${escapeHtml(variant.buyer_heading)}</h2>`,
		paragraph(`${personaLine} That makes the writing job more practical: answer the questions that reduce uncertainty before asking for attention.`),
		list(variant.buyer_questions),
		paragraph(`This is also where tone matters. The article should sound like a competent person explaining a decision, not a brochure trying to sound important.`),
		`<h2>${escapeHtml(variant.proof_heading)}</h2>`,
		paragraph(`${variant.proof_intro} For this angle, the proof has to support the exact decision being discussed, not just the broad service category.`),
		paragraph(`If the article mentions results, security, performance, experience, speed, case studies, certifications, or client outcomes, those claims need source material before the draft is approved.`),
		list(proofItems),
		paragraph(`Competitor context should stay modest too. ${competitorPoint}`),
		paragraph(`The safest editorial rule is blunt: if the proof is not approved, the public article should not pretend it is.`),
		`<h2>${escapeHtml(variant.move_heading)}</h2>`,
		paragraph(`${variant.move_intro} One page is enough: trigger, owner, handoff, system, proof, risk, and next decision.`),
		list(variant.move_items),
		paragraph(`That kind of review is less exciting than a grand promise. It is also much more useful.`),
		`<h2>${escapeHtml(variant.fit_heading)}</h2>`,
		paragraph(`${business} is positioned as ${position}. The content should make that position visible through judgement: clear trade-offs, plain language, technical care, and a practical route from problem to next step.`),
		paragraph(`That does not mean every article needs a heavy sales close. A better close is a calm invitation: ${cta}`),
		publicSourceSection,
		`<section class="cta"><strong>Next step</strong>${paragraph(`Start with a focused review of the current workflow, website, or technical risk. A small diagnosis will usually tell you whether the answer is a process change, a WordPress improvement, a custom build, or no new software at all.`)}</section>`,
		"<h2>FAQ</h2>",
		`<h3>Who is this article for?</h3>`,
		paragraph(`It is for ${pack.audience} who need a clearer way to evaluate ${faqTopic} before spending more time or money.`),
		`<h3>What should be verified before publishing?</h3>`,
		paragraph(`Verify service claims, examples, screenshots, performance notes, security wording, pricing, credentials, and any result claim against approved business proof and source URLs.`),
		`<h3>What makes the article less likely to sound like AI?</h3>`,
		paragraph(`Specificity. Name the actual problem, show what proof is available, remove inflated language, and avoid pretending the business has evidence it has not supplied.`),
	];
	const body = `<article class="blog">${sections.join("")}</article>`;
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(metaFor(title, keyword))}"><style>body{margin:0;padding:28px;background:#f5f7f6;color:#17262b}.blog{max-width:840px;margin:0 auto;background:#fff;border:1px solid #dfe8e3;padding:42px;font-family:Arial,sans-serif;line-height:1.68}.eyebrow{margin:0 0 10px;color:${color};font-size:12px;font-weight:800;text-transform:uppercase}.blog h1{margin:0 0 18px;color:#18324a;font-size:40px;line-height:1.08}.blog h2{margin:34px 0 10px;color:#18324a;font-size:24px;line-height:1.22}.blog h3{margin:22px 0 8px;color:#18324a;font-size:19px}.blog p,.blog li{font-size:17px}.blog p{margin:0 0 16px}.blog ul{padding-left:22px;margin:0 0 18px}.blog li{margin:8px 0}.blog a{color:${color};font-weight:700}.cta{margin-top:30px;padding:18px;border-left:4px solid ${color};background:#f8fbfa}@media(max-width:720px){body{padding:0}.blog{border:0;padding:26px}.blog h1{font-size:31px}}</style></head><body>${body}</body></html>`;
}

function claimLedger(pack: BlogResearchPack, profile: BusinessProfile, html: string): BlogClaimLedgerItem[] {
	const ledger: BlogClaimLedgerItem[] = [
		{
			claim: `${profile.business_name || "The business"} works in ${profile.industry || "the saved industry context"}.`,
			status: "context-backed",
			risk: "low",
			source_ids: ["business-context-1"],
			review_note: "Human-approved business profile.",
		},
		{
			claim: `The article topic is ${pack.topic}.`,
			status: "context-backed",
			risk: "low",
			source_ids: pack.sources.filter((source) => source.type === "seo_keyword" || source.type === "research_brief").map((source) => source.id),
			review_note: "Topic selected from SEO map, research brief, or saved context.",
		},
		{
			claim: "Buyer concerns should be answered before a CTA.",
			status: "inferred",
			risk: "low",
			source_ids: pack.sources.filter((source) => source.type === "persona" || source.type === "research_brief").map((source) => source.id),
			review_note: "Editorial inference from persona and research context.",
		},
		{
			claim: "Any metrics, awards, case studies, performance, security, or outcome claims need approval before publishing.",
			status: hasUnsupportedHighRiskClaim(html) ? "needs-proof" : "context-backed",
			risk: hasUnsupportedHighRiskClaim(html) ? "high" : "medium",
			source_ids: pack.sources.map((source) => source.id).slice(0, 6),
			review_note: hasUnsupportedHighRiskClaim(html)
				? "The draft contains high-risk wording. Verify or remove it before review approval."
				: "The final article avoids unsupported high-risk claims.",
		},
	];
	const website = pack.sources.find((source) => source.type === "website_page");
	if (website) {
		ledger.push({
			claim: "Website context and internal pages are available for tone, services, and internal links.",
			status: "verified",
			risk: "low",
			source_ids: [website.id],
			review_note: "Observed from saved website scan.",
		});
	}
	return ledger;
}

function bannedHits(value: string): string[] {
	const lower = htmlToText(value).toLowerCase();
	return bannedAiPhrases.filter((phrase) => lower.includes(phrase));
}

function internalNoteHits(value: string): boolean {
	return /\b(saved research brief|source pack|approval pass|use this draft|before this article goes live|human proof pass|internal note|research id)\b/i.test(htmlToText(value));
}

function qualityGate(html: string, pack: BlogResearchPack, ledger: BlogClaimLedgerItem[]): BlogQualityGate {
	const words = wordCount(html);
	const h2s = h2Count(html);
	const linkedSourceCount = publicSourceReferences(pack.sources).length;
	const sourceCount = linkedSourceCount || pack.source_references.length;
	const banned = bannedHits(html);
	const blockers: string[] = [];
	const warnings: string[] = [];
	if (words < 900) blockers.push("Blog is under 900 words; add depth before review.");
	if (h2s < 5) blockers.push("Blog needs at least five H2 sections.");
	if (pack.source_references.length < 3) blockers.push("Research pack needs at least three source references.");
	if (linkedSourceCount > 0 && !/\bSources\b[\s\S]+https?:\/\//i.test(html)) blockers.push("Blog needs a visible Sources section with public source links.");
	if (banned.length) blockers.push(`Remove AI-sounding phrases: ${banned.join(", ")}.`);
	if (internalNoteHits(html)) blockers.push("Public blog body contains internal workflow/source-pack language.");
	if (ledger.some((claim) => claim.status === "needs-proof" && claim.risk === "high")) blockers.push("High-risk claims need proof before review.");
	if (!pack.sources.some((source) => source.type === "website_page")) warnings.push("No website page source found; internal links and brand context may be weaker.");
	if (!pack.sources.some((source) => source.type === "seo_keyword")) warnings.push("No SEO keyword source found; search intent may be weaker.");
	if (!pack.sources.some((source) => source.type === "fresh_news")) warnings.push("No fresh external news source used; timeliness is limited to saved context.");
	const score = Math.max(
		0,
		Math.min(
			98,
			58 +
				(words >= 900 ? 12 : 0) +
				(words >= 1200 ? 5 : 0) +
				(h2s >= 5 ? 10 : 0) +
				(sourceCount >= 3 ? 10 : 0) +
				(sourceCount >= 6 ? 4 : 0) -
				blockers.length * 12 -
				banned.length * 8,
		),
	);
	const passed = blockers.length === 0 && score >= 82;
	return {
		passed,
		status: passed ? "review" : "draft",
		score,
		word_count: words,
		h2_count: h2s,
		source_count: sourceCount,
		banned_phrase_hits: banned,
		blockers,
		warnings,
	};
}

function faqBlock(faq: Array<{ question: string; answer: string }>): string {
	return faq.map((item) => `Q: ${item.question}\nA: ${item.answer}`).join("\n\n");
}

function internalLinks(pack: BlogResearchPack, keyword: SeoKeywordPhrase | null): string[] {
	const websiteLinks = pack.sources
		.filter((source) => source.type === "website_page")
		.slice(0, 5)
		.map((source) => `${source.label}${source.url ? ` - ${source.url}` : ""}`);
	const seoLink = keyword?.recommended_page ? [`Planned SEO page: ${keyword.recommended_page} for "${keyword.phrase}"`] : [];
	return unique([...websiteLinks, ...seoLink], 8);
}

function newsletterSeed(title: string, pack: BlogResearchPack): string {
	return [
		`Subject idea: ${title}`,
		`Intro note: ${pack.audience} are weighing ${pack.topic.toLowerCase()} and need a clearer way to judge risk, proof, and next step.`,
		`Main section: summarize the buyer problem, then list the proof checks from the blog.`,
		`CTA: invite a focused review instead of a broad sales call.`,
	].join("\n");
}

function socialSeed(title: string, pack: BlogResearchPack): string {
	return [
		`LinkedIn hook: Most buyers do not need a bigger pitch. They need a clearer proof trail.`,
		`Post angle: Turn "${title}" into a short checklist: problem, risk, proof, next step.`,
		`X angle: Before you buy or rebuild, name the friction and the proof you need.`,
		`Threads angle: Explain ${pack.topic.toLowerCase()} like a practical decision, not a brochure.`,
	].join("\n");
}

function imagePrompt(title: string, pack: BlogResearchPack, profile: BusinessProfile): string {
	return `Parked for GPT Image 2: editorial cover concept for ${profile.business_name || "the business"} about ${title}. Use a realistic planning/review scene connected to ${pack.topic}, calm professional mood, clean negative space, no readable text, no fake UI, no logos, normal hands and faces.`;
}

export function buildBlogEditorialPackage(input: BlogEditorialInput, snapshot: KimiWorkspaceSnapshot): BlogEditorialPackage {
	const { pack, keyword, persona, title } = buildResearchPack(input, snapshot);
	const originalHtml = cleanText(input.body, 30000);
	const originalText = htmlToText(originalHtml);
	const draftSource = originalText ? "kimi" : "local";
	const outline = buildOutline(title);
	const firstDraft = {
		source: draftSource as "kimi" | "local",
		excerpt: oneLine(splitSentences(originalHtml)[0] || originalText, 280),
		word_count: originalText ? wordCount(originalHtml) : 0,
	};
	const rawFinalHtml = makeArticleHtml({
		title,
		pack,
		profile: snapshot.profile,
		keyword,
		persona,
	});
	const edited = removeAiTells(rawFinalHtml);
	const ledger = claimLedger(pack, snapshot.profile, edited.text);
	const gate = qualityGate(edited.text, pack, ledger);
	const faq = [
		{
			question: "Who is this article for?",
			answer: `It is for ${pack.audience} who need a clearer way to evaluate ${pack.topic.toLowerCase()} before taking the next step.`,
		},
		{
			question: "What should be checked before publishing?",
			answer: "Check service claims, examples, screenshots, performance notes, security wording, pricing, credentials, and any result claim against approved source material.",
		},
		{
			question: "How should this become social or newsletter content?",
			answer: "Use the article brief and proof checks first. Then shorten the idea for the channel instead of asking the model to invent a fresh angle.",
		},
	];
	const links = internalLinks(pack, keyword);
	const seoTitle = oneLine(`${title} | ${snapshot.profile.business_name || "Blog"}`, 68);
	const metaDescription = metaFor(title, keyword);
	const excerpt = oneLine(splitSentences(edited.text).find((sentence) => sentence.length > 70) || title, 240);
	const naturalKeywords = unique([
		keyword?.phrase || "",
		pack.topic,
		snapshot.profile.industry,
		...points(snapshot.profile.key_services, 4),
		...pack.sources.filter((source) => source.type === "seo_keyword").flatMap((source) => source.evidence),
	], 12);
	const pipeline: BlogEditorialPipeline = {
		research_brief: {
			summary: `Research pack assembled from ${pack.sources.length} saved source(s) before writing.`,
			source_count: pack.sources.length,
			source_references: pack.source_references,
		},
		angle_selection: {
			topic: pack.topic,
			angle: `Explain ${pack.topic.toLowerCase()} as a practical decision with proof, risk, and next step.`,
			audience: pack.audience,
			why_this_angle: "It is useful before it is sales-led, and it avoids generic AI positioning.",
		},
		search_intent: {
			primary_intent: pack.search_intent,
			seo_keyword: keyword?.phrase || pack.topic,
			secondary_keywords: naturalKeywords.slice(1, 8),
			cta: ctaFor(snapshot.profile, keyword),
		},
		outline,
		first_draft: firstDraft,
		evidence_check: {
			claim_ledger: ledger,
			warnings: gate.warnings,
		},
		copy_edit: {
			removed_ai_tells: edited.removed,
			editor_notes: [
				"Opened with the buyer decision instead of a broad market claim.",
				"Kept proof instructions in the editorial package instead of the public body.",
				"Used practical checks, trade-offs, and a low-pressure next step.",
			],
		},
		seo_pass: {
			seo_title: seoTitle,
			meta_description: metaDescription,
			slug: slugify(keyword?.recommended_page || title),
			natural_keywords: naturalKeywords,
			faq,
			internal_links: links,
		},
		brand_voice_pass: {
			voice_summary: oneLine(snapshot.website_context?.brand_voice || snapshot.profile.brand_voice || "Clear, practical, evidence-led, and human.", 420),
			checks: [
				"Useful before salesy.",
				"No invented proof.",
				"Plain technical judgement.",
				"Specific next step.",
			],
		},
		final_article: {
			title,
			html: edited.text,
			excerpt,
			word_count: gate.word_count,
			h2_count: gate.h2_count,
		},
	};
	const approvalWarnings = unique([...gate.blockers, ...gate.warnings], 12).join("\n") || "None";
	return {
		version: 1,
		generated_at: new Date().toISOString(),
		input: {
			title: oneLine(input.title, 180),
			campaign: oneLine(input.campaign, 180),
			content_role: oneLine(input.content_role, 40) || "helpful",
			source_labels: Array.isArray(input.source_labels) ? input.source_labels.map((item) => oneLine(item, 80)).filter(Boolean) : [],
		},
		research_pack: pack,
		pipeline,
		quality_gate: gate,
		final: {
			title,
			html: edited.text,
			seo_title: seoTitle,
			meta_description: metaDescription,
			slug: slugify(keyword?.recommended_page || title),
			natural_keywords: naturalKeywords.join(", "),
			excerpt,
			faq_block: faqBlock(faq),
			internal_link_suggestions: links.join("\n"),
			source_references: pack.source_references.join("\n"),
			approval_warnings: approvalWarnings,
			publish_readiness_score: gate.score,
			status: gate.status,
			newsletter_seed: newsletterSeed(title, pack),
			social_seed: socialSeed(title, pack),
			image_prompt: imagePrompt(title, pack, snapshot.profile),
		},
	};
}

export function blogEditorialPackageSummary(value: string): {
	score: number;
	status: string;
	source_count: number;
	word_count: number;
	claim_count: number;
	blockers: string[];
} | null {
	if (!value) return null;
	try {
		const parsed = JSON.parse(value) as BlogEditorialPackage;
		return {
			score: parsed.quality_gate?.score || 0,
			status: parsed.quality_gate?.status || "",
			source_count: parsed.quality_gate?.source_count || parsed.research_pack?.sources?.length || 0,
			word_count: parsed.quality_gate?.word_count || 0,
			claim_count: parsed.pipeline?.evidence_check?.claim_ledger?.length || 0,
			blockers: parsed.quality_gate?.blockers || [],
		};
	} catch {
		return null;
	}
}
