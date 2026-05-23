import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints, type BusinessProfile } from "../data/bdlp";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { getLatestResearchJob, type ResearchBrief } from "./research-db";
import { getLatestWebsiteContext } from "./website-context-db";

export type Persona = {
	id: string;
	name: string;
	role: string;
	age_range: string;
	location: string;
	company_context: string;
	bio: string;
	quote: string;
	goals: string;
	pain_points: string;
	motivations: string;
	behaviors: string;
	channels: string;
	tools: string;
	personality: string;
	decision_factors: string;
	success_definition: string;
	avatar_tone: string;
	source_variant: string;
	source_research_job_id: string;
	created_at: string;
	updated_at: string;
};

export type PersonaDraftVariant = {
	label: string;
	description: string;
};

type PersonaRow = Record<keyof Persona, string>;

type PersonaSaveMode = "new" | "update";

const personaTextFields = [
	"name",
	"role",
	"age_range",
	"location",
	"company_context",
	"bio",
	"quote",
	"goals",
	"pain_points",
	"motivations",
	"behaviors",
	"channels",
	"tools",
	"personality",
	"decision_factors",
	"success_definition",
	"source_variant",
	"source_research_job_id",
] as const satisfies ReadonlyArray<keyof Persona>;

const personaColumns = [...personaTextFields, "avatar_tone"] as const;

const maxLengths: Record<(typeof personaTextFields)[number], number> = {
	name: 140,
	role: 160,
	age_range: 60,
	location: 160,
	company_context: 220,
	bio: 2000,
	quote: 260,
	goals: 2200,
	pain_points: 2200,
	motivations: 2200,
	behaviors: 2200,
	channels: 1800,
	tools: 1800,
	personality: 1800,
	decision_factors: 2200,
	success_definition: 2200,
	source_variant: 80,
	source_research_job_id: 80,
};

let db: DatabaseSync | null = null;

export const personaDraftVariants: Record<string, PersonaDraftVariant> = {
	"primary-buyer": {
		label: "Primary Buyer",
		description: "The owner or lead decision-maker who carries the commercial risk.",
	},
	"operations-influencer": {
		label: "Operations Influencer",
		description: "The person who feels the workflow, handoff, and follow-up impact first.",
	},
	"comparison-shopper": {
		label: "Careful Evaluator",
		description: "A cautious prospect who researches proof, alternatives, and trust signals.",
	},
};

export function defaultPersona(): Persona {
	return {
		id: "",
		name: "",
		role: "",
		age_range: "",
		location: "",
		company_context: "",
		bio: "",
		quote: "",
		goals: "",
		pain_points: "",
		motivations: "",
		behaviors: "",
		channels: "",
		tools: "",
		personality: "",
		decision_factors: "",
		success_definition: "",
		avatar_tone: "#179a55",
		source_variant: "",
		source_research_job_id: "",
		created_at: "",
		updated_at: "",
	};
}

function openPersonaDb(): DatabaseSync {
	if (db) return db;

	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}

	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS personas (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL DEFAULT '',
			role TEXT NOT NULL DEFAULT '',
			age_range TEXT NOT NULL DEFAULT '',
			location TEXT NOT NULL DEFAULT '',
			company_context TEXT NOT NULL DEFAULT '',
			bio TEXT NOT NULL DEFAULT '',
			quote TEXT NOT NULL DEFAULT '',
			goals TEXT NOT NULL DEFAULT '',
			pain_points TEXT NOT NULL DEFAULT '',
			motivations TEXT NOT NULL DEFAULT '',
			behaviors TEXT NOT NULL DEFAULT '',
			channels TEXT NOT NULL DEFAULT '',
			tools TEXT NOT NULL DEFAULT '',
			personality TEXT NOT NULL DEFAULT '',
			decision_factors TEXT NOT NULL DEFAULT '',
			success_definition TEXT NOT NULL DEFAULT '',
			avatar_tone TEXT NOT NULL DEFAULT '#179a55',
			source_variant TEXT NOT NULL DEFAULT '',
			source_research_job_id TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS personas_updated_at_idx
			ON personas (updated_at DESC);
	`);

	return db;
}

function normalizeColor(value: unknown, fallback = "#179a55"): string {
	const raw = String(value || "").trim();
	return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

function sanitizeId(value: unknown): string {
	const raw = String(value || "").trim();
	return /^[a-zA-Z0-9_-]{1,80}$/.test(raw) ? raw : "";
}

export function sanitizePersona(input: Partial<Record<keyof Persona, unknown>>): Persona {
	const persona = defaultPersona();
	persona.id = sanitizeId(input.id);

	for (const field of personaTextFields) {
		persona[field] = String(input[field] ?? "").trim().slice(0, maxLengths[field]);
	}

	persona.avatar_tone = normalizeColor(input.avatar_tone);
	persona.created_at = String(input.created_at || "");
	persona.updated_at = String(input.updated_at || "");

	return persona;
}

function personaFromRow(row: PersonaRow): Persona {
	return sanitizePersona(row);
}

export function getPersonas(): Persona[] {
	const rows = openPersonaDb()
		.prepare("SELECT * FROM personas ORDER BY datetime(updated_at) DESC, rowid DESC")
		.all() as PersonaRow[];

	return rows.map(personaFromRow);
}

export function getPersona(id: string): Persona | null {
	const row = openPersonaDb().prepare("SELECT * FROM personas WHERE id = ?").get(id) as PersonaRow | undefined;
	return row ? personaFromRow(row) : null;
}

function researchSectionItems(brief: ResearchBrief | null | undefined, sectionId: string): string[] {
	const section = brief?.sections?.[sectionId];
	if (!section || !Array.isArray(section.items)) return [];
	return section.items.map((item) => String(item || "").trim()).filter(Boolean);
}

function mergePoints(items: Array<string | undefined | null>, fallback: string[] = [], limit = 6): string[] {
	const seen = new Set<string>();
	const output: string[] = [];

	for (const item of [...items, ...fallback]) {
		const clean = String(item || "").trim();
		if (!clean || seen.has(clean.toLowerCase())) continue;
		seen.add(clean.toLowerCase());
		output.push(clean);
		if (output.length >= limit) break;
	}

	return output;
}

function personaLines(items: string[], fallback: string[] = [], limit = 6): string {
	return mergePoints(items, fallback, limit).join("\n");
}

function limitWords(value: string, maxWords: number): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function personaNameKey(name: string): string {
	return name
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "");
}

function isMalformedPersonaName(name: string): boolean {
	const clean = name.trim();
	if (!clean) return true;
	if (clean.length > 140 || clean.includes("\uFFFD")) return true;
	if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>{}[\]|\\]/.test(clean)) return true;
	return !/[A-Za-z]/.test(clean);
}

function personaNamePool(variant: string, isDental: boolean): string[] {
	const dentalNames: Record<string, string[]> = {
		"primary-buyer": [
			"Dr. Naledi Mokoena",
			"Dr. Ayesha Patel",
			"Dr. Pieter Botha",
			"Dr. Zanele Khumalo",
			"Dr. Michael Naidoo",
			"Dr. Leila Daniels",
		],
		"operations-influencer": [
			"Thandi Jacobs",
			"Megan Williams",
			"Sipho Dlamini",
			"Nadia Khan",
			"Lerato Maseko",
			"Bianca van Wyk",
		],
		"comparison-shopper": [
			"Dr. Ruan van der Merwe",
			"Dr. Priya Singh",
			"Dr. Kabelo Molefe",
			"Dr. Sarah Hendricks",
			"Dr. Imraan Cassim",
			"Dr. Anika van Zyl",
		],
	};
	const generalNames: Record<string, string[]> = {
		"primary-buyer": [
			"Morgan Patel",
			"Aisha Mbeki",
			"Daniel Jacobs",
			"Priya Naidoo",
			"Michael Williams",
			"Lerato Khumalo",
		],
		"operations-influencer": [
			"Sam Taylor",
			"Nadia Khan",
			"Jordan Maseko",
			"Casey Botha",
			"Tara Daniels",
			"Sipho van Wyk",
		],
		"comparison-shopper": [
			"Jamie Naidoo",
			"Riley Singh",
			"Alex Mokoena",
			"Taylor Adams",
			"Maya Pillay",
			"Chris Petersen",
		],
	};
	const pools = isDental ? dentalNames : generalNames;
	return pools[variant] || pools["primary-buyer"];
}

function uniqueGeneratedPersonaName(variant: string, isDental: boolean, fallback: string, excludeId = ""): string {
	const used = new Set(
		getPersonas()
			.filter((persona) => persona.id !== excludeId)
			.map((persona) => personaNameKey(persona.name))
			.filter(Boolean),
	);

	for (const name of personaNamePool(variant, isDental)) {
		const key = personaNameKey(name);
		if (key && !used.has(key)) return name;
	}

	const base = isMalformedPersonaName(fallback) ? "Fresh Persona" : fallback.replace(/\s+#\d+$/, "").trim();
	for (let index = 2; index < 100; index += 1) {
		const name = `${base || "Fresh Persona"} #${index}`;
		if (!used.has(personaNameKey(name))) return name;
	}

	return `${base || "Fresh Persona"} #${Math.floor(Math.random() * 900) + 100}`;
}

function givenName(name: string): string {
	const clean = name.replace(/^Dr\.\s+/i, "").trim();
	return clean.split(/\s+/)[0] || "This buyer";
}

function personaNameExists(name: string, personas: Persona[], excludeId = ""): boolean {
	const key = personaNameKey(name);
	if (!key) return false;
	return personas.some((persona) => persona.id !== excludeId && personaNameKey(persona.name) === key);
}

function isDentalContext(profile: BusinessProfile): boolean {
	const haystack = [
		profile.business_name,
		profile.industry,
		profile.short_description,
		profile.offer_summary,
		profile.ideal_customer_profile,
	]
		.join(" ")
		.toLowerCase();

	return haystack.includes("dental") || haystack.includes("dentist") || haystack.includes("practice");
}

export function generatePersonaDraft(variant = "primary-buyer"): Persona {
	const profile = getBusinessProfile();
	const latestJob = getLatestResearchJob();
	const brief = latestJob?.brief ?? null;
	const websiteContext = getLatestWebsiteContext();
	const selectedVariant = personaDraftVariants[variant] ? variant : "primary-buyer";
	const isDental = isDentalContext(profile);
	const business = profile.business_name || "the business";
	const industry = profile.industry || "the market";
	const region = profile.target_region || "the target region";
	const icpPoints = textToPoints(profile.ideal_customer_profile);
	const goalPoints = textToPoints(profile.business_goals);
	const rulePoints = textToPoints(profile.qualification_rules);
	const researchPains = researchSectionItems(brief, "pains-triggers");
	const researchUx = researchSectionItems(brief, "ux-expectations");
	const researchGaps = researchSectionItems(brief, "market-gaps");
	const researchAngles = researchSectionItems(brief, "messaging-angles");
	const researchRisks = researchSectionItems(brief, "risks-assumptions");
	const websiteServices = textToPoints(websiteContext?.services || "");
	const websiteThemes = textToPoints(websiteContext?.content_themes || "");
	const websiteImportant = textToPoints(websiteContext?.important_context || "");
	const profileSummary = profile.short_description || industry;
	const offerSummary = profile.offer_summary || websiteServices[0] || "the current offer";
	const brandVoice = websiteContext?.brand_voice || profile.brand_voice || "clear, helpful, and evidence-led";
	const websiteProof = websiteImportant.find((item) => /trust|proof|result|client|customer|patient|certified/i.test(item)) || websiteContext?.brand_narrative || "";
	const primaryName = uniqueGeneratedPersonaName(
		"primary-buyer",
		isDental,
		isDental ? "Dr. Naledi Mokoena" : "Morgan Patel",
	);
	const operationsName = uniqueGeneratedPersonaName(
		"operations-influencer",
		isDental,
		isDental ? "Thandi Jacobs" : "Sam Taylor",
	);
	const comparisonName = uniqueGeneratedPersonaName(
		"comparison-shopper",
		isDental,
		isDental ? "Dr. Ruan van der Merwe" : "Jamie Naidoo",
	);
	const genericContext = `Works inside ${industry} in ${region} and evaluates ${business} through fit, trust, proof, and operational effort.`;
	const source = {
		source_variant: selectedVariant,
		source_research_job_id: latestJob?.id || "",
		created_at: "",
		updated_at: "",
	};
	const personas: Record<string, Persona> = {
		"primary-buyer": {
			...defaultPersona(),
			...source,
			name: primaryName,
			role: isDental ? "Practice Owner / Lead Dentist" : "Owner / Commercial Decision Maker",
			age_range: "38-55",
			location: region,
			company_context: isDental ? "Owner-led private practice with a small clinical and front desk team." : genericContext,
			bio: `${givenName(primaryName)} is responsible for growth decisions but is protective of reputation, time, and team capacity. They are interested in ${limitWords(offerSummary, 34)} when it feels specific, credible, and respectful of how buyers actually choose providers.`,
			quote: "I am open to improving growth, but I need to see that the approach protects trust and brings in the right kind of enquiries.",
			goals: personaLines(goalPoints, [
				"Attract better-fit enquiries without sounding generic or pushy.",
				"Make the buying journey easier to understand before the first conversation.",
				"Protect reputation while improving conversion and follow-up consistency.",
			]),
			pain_points: personaLines(researchPains, [
				"Hard to tell which marketing or UX changes will actually improve qualified demand.",
				"Concerned about wasted budget, weak-fit leads, and vague promises.",
				"Does not want growth work to damage trust or overwhelm the team.",
			]),
			motivations: personaLines(researchAngles, [
				...websiteThemes.slice(0, 2),
				"Wants a practical path to visible improvement.",
				"Responds to proof, process clarity, and calm strategic language.",
				`Prefers communication in a ${brandVoice} voice.`,
			]),
			behaviors: personaLines(researchUx, [
				"Scans websites quickly for proof, fit, process, and next steps.",
				"Compares providers quietly before agreeing to a call.",
				"Looks for evidence that the provider understands their specific market.",
			]),
			channels: personaLines([], [
				"Search engines and competitor websites",
				"Professional referrals and trusted peer recommendations",
				"LinkedIn or email when the message is specific and useful",
				"Website forms when the next step is clear",
			]),
			tools: personaLines([], [
				"Website and analytics basics",
				"Local listings and review sources",
				"Email, WhatsApp, and scheduling tools",
				"CRM, spreadsheet, or practice management records",
			]),
			personality: personaLines([], [
				"Reputation-aware",
				"Commercially curious but cautious",
				"Responds to evidence over hype",
				"Values clarity, respect, and control",
			]),
			decision_factors: personaLines(rulePoints, [
				websiteProof,
				"Clear proof that the provider understands the business context.",
				"Visible process, expected effort, and handoff clarity.",
				"Credible examples, trust signals, and risk-aware recommendations.",
			]),
			success_definition: personaLines(goalPoints, [
				"More qualified conversations with prospects who already understand the value.",
				"Cleaner follow-up and fewer missed opportunities.",
				"A buyer journey that feels trustworthy from first visit to booked call.",
			]),
			avatar_tone: profile.brand_primary || "#179a55",
		},
		"operations-influencer": {
			...defaultPersona(),
			...source,
			name: operationsName,
			role: isDental ? "Practice Manager / Operations Lead" : "Operations Manager / Internal Influencer",
			age_range: "32-48",
			location: region,
			company_context: isDental
				? "Coordinates the front desk, patient enquiries, scheduling, and follow-up handoffs."
				: genericContext,
			bio: `${givenName(operationsName)} is not always the final buyer, but they feel the daily cost of unclear enquiries, slow handoffs, and weak follow-up. They support solutions that make the team calmer, faster, and easier to coordinate.`,
			quote: "If a new system creates more admin pressure, it will not last. It needs to make follow-up easier, not noisier.",
			goals: personaLines([], [
				"Reduce missed enquiries and unclear handoffs.",
				"Make incoming leads easier to qualify before the team spends time on them.",
				"Set clear expectations for what happens after a form, call, or message.",
				"Keep the owner informed without creating manual reporting overload.",
			]),
			pain_points: personaLines(researchPains, [
				"Front desk or operations team gets too many vague, low-intent enquiries.",
				"Follow-up depends on memory, manual effort, or inconsistent notes.",
				"Marketing changes are made without considering team workflow.",
			]),
			motivations: personaLines(researchGaps, [
				...websiteServices.slice(0, 2),
				"Wants fewer loose ends between enquiry, qualification, and booking.",
				"Supports tools that clarify process and reduce repeated explanations.",
				"Values practical detail more than abstract strategy.",
			]),
			behaviors: personaLines(researchUx, [
				"Looks for contact forms, confirmation messages, FAQs, and process cues.",
				"Notices whether the site prepares prospects before they contact the business.",
				"Shares concerns internally when implementation feels unclear.",
			]),
			channels: personaLines([], [
				"Email for summaries and next steps",
				"Phone or WhatsApp for urgent operational details",
				"Website forms and booking flows",
				"Internal handoff documents and dashboards",
			]),
			tools: personaLines([], [
				"Calendar and booking tools",
				"Shared inboxes, WhatsApp, or phone logs",
				"CRM, spreadsheet, or management system",
				"Review and enquiry tracking systems",
			]),
			personality: personaLines([], [
				"Practical",
				"Workflow-sensitive",
				"Protective of team capacity",
				"Trusts clear process more than big promises",
			]),
			decision_factors: personaLines(rulePoints, [
				websiteProof || websiteImportant[0] || "",
				"Will the change reduce friction for the team?",
				"Are handoffs, response times, and responsibilities clear?",
				"Can the team understand and maintain the process?",
			]),
			success_definition: personaLines([], [
				"Cleaner enquiries with enough context to respond properly.",
				"Less manual chasing and fewer dropped follow-ups.",
				"A calmer team and a more predictable booking path.",
			]),
			avatar_tone: profile.brand_secondary || "#0f3b49",
		},
		"comparison-shopper": {
			...defaultPersona(),
			...source,
			name: comparisonName,
			role: isDental ? "Growth-Minded Associate Dentist" : "Research-Heavy Evaluator",
			age_range: "29-44",
			location: region,
			company_context: genericContext,
			bio: `${givenName(comparisonName)} researches options carefully before recommending a provider or asking for budget. They are persuaded by specific examples, plain comparisons, transparent process, and signs that the offer will fit the real buying journey.`,
			quote: "Everyone says they can help. I want to see the proof, the process, and what will change first.",
			goals: personaLines(goalPoints, [
				"Understand the best option before involving the final decision-maker.",
				"Find evidence that the provider has solved a similar problem.",
				"Avoid recommending a partner who creates reputation or implementation risk.",
			]),
			pain_points: personaLines(researchRisks, [
				"Too many providers sound the same and make outcomes hard to compare.",
				"Unclear pricing, process, or proof delays internal buy-in.",
				"Generic outreach is easy to ignore because it does not show research.",
			]),
			motivations: personaLines(researchAngles, [
				...websiteThemes.slice(0, 2),
				"Responds to useful observations about visible gaps.",
				"Wants comparison language that is practical, not aggressive.",
				"Values recommendations that can be explained internally.",
			]),
			behaviors: personaLines(researchUx, [
				"Opens multiple tabs and compares proof, process, testimonials, and calls to action.",
				"Looks for gaps between claims and actual evidence.",
				"Saves useful pages or messages to discuss later.",
			]),
			channels: personaLines([], [
				"Search results and competitor websites",
				"LinkedIn profiles and shared connections",
				"Email when it includes specific evidence",
				"Case studies, FAQs, and downloadable summaries",
			]),
			tools: personaLines([], [
				"Search engines and review platforms",
				"Website comparison notes",
				"Email, LinkedIn, and internal documents",
				"Analytics or performance snapshots when available",
			]),
			personality: personaLines([], [
				"Analytical",
				"Proof-seeking",
				"Quietly skeptical of vague claims",
				"Helpful when given specific, shareable insight",
			]),
			decision_factors: personaLines(researchGaps, [
				websiteProof,
				"Clear differentiation from alternatives.",
				"Specific evidence tied to the business problem.",
				"Low-risk first step and transparent next action.",
			]),
			success_definition: personaLines([], [
				"Can confidently explain why this solution is worth a conversation.",
				"Finds a clear path from current gap to improved outcome.",
				"Sees proof that the provider understands the market and buyer behavior.",
			]),
			avatar_tone: "#2f7d95",
		},
	};

	const persona = personas[selectedVariant] || personas["primary-buyer"];
	if (!persona.bio) {
		persona.bio = `This draft is based on ${profileSummary} and the current research context for ${business}.`;
	}

	return persona;
}

export function savePersona(input: Partial<Record<keyof Persona, unknown>>, mode: PersonaSaveMode = "update"): Persona {
	let persona = sanitizePersona(input);
	const personas = getPersonas();
	const profile = getBusinessProfile();
	const isDental = isDentalContext(profile);
	const roleKey = `${persona.role} ${persona.company_context}`.toLowerCase();
	const excludeId = mode === "new" ? "" : persona.id;

	if (mode === "new" || !persona.id || !getPersona(persona.id)) {
		persona.id = randomUUID();
	}

	if (isMalformedPersonaName(persona.name) || personaNameExists(persona.name, personas, excludeId)) {
		let variant = "primary-buyer";
		if (roleKey.includes("operation") || roleKey.includes("manager")) {
			variant = "operations-influencer";
		} else if (roleKey.includes("evaluator") || roleKey.includes("associate") || roleKey.includes("research")) {
			variant = "comparison-shopper";
		}
		persona.name = uniqueGeneratedPersonaName(variant, isDental, persona.name, excludeId);
	}

	const placeholders = personaColumns.map(() => "?").join(", ");
	const updates = personaColumns.map((column) => `${column} = excluded.${column}`).join(", ");
	const values = personaColumns.map((column) => persona[column]);

	openPersonaDb().prepare(`
		INSERT INTO personas (id, ${personaColumns.join(", ")}, created_at, updated_at)
		VALUES (?, ${placeholders}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			${updates},
			updated_at = CURRENT_TIMESTAMP
	`).run(persona.id, ...values);

	const saved = getPersona(persona.id);
	if (!saved) throw new Error("Persona could not be saved.");
	return saved;
}

export function deletePersona(id: string): boolean {
	const result = openPersonaDb().prepare("DELETE FROM personas WHERE id = ?").run(id);
	return result.changes > 0;
}
