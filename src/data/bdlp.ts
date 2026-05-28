export type BusinessProfile = {
	business_name: string;
	short_description: string;
	industry: string;
	target_region: string;
	offer_summary: string;
	differentiation: string;
	proof_assets: string;
	market_position: string;
	positioning_canvas: string;
	business_goals: string;
	ideal_customer_profile: string;
	best_fit_customers: string;
	acceptable_fit_customers: string;
	bad_fit_customers: string;
	must_have_signals: string;
	nice_to_have_signals: string;
	needs_review_signals: string;
	buying_committee: string;
	target_segments: string;
	lead_search_territories: string;
	lead_source_channels: string;
	lead_signal_taxonomy: string;
	buying_triggers: string;
	qualification_rules: string;
	disqualification_rules: string;
	case_studies: string;
	common_objections: string;
	research_questions: string;
	context_assumptions: string;
	context_version_label: string;
	brand_voice: string;
	known_competitors: string;
	research_attachment_ids: string[];
	brand_primary: string;
	brand_secondary: string;
	logo_light_id: string;
	logo_dark_id: string;
	favicon_id: string;
};

export type QualitySection = {
	key: string;
	label: string;
	score: number;
	max: number;
	filled: number;
	total: number;
	status: string;
	guidance: string;
};

export type ContextQualityReport = {
	score: number;
	level: string;
	sections: QualitySection[];
	strengths: string[];
	gaps: string[];
};

export type NavItem = {
	key: string;
	label: string;
	url: string;
	phase?: "context" | "create" | "approval" | "connections" | "system";
	group: string;
	requiresContext?: boolean;
	hidden?: boolean;
};

export const demoProfile: BusinessProfile = {
	business_name: "BedlampDM",
	short_description:
		"BedlampDM, also branded as BDLP, builds custom digital systems for businesses and agencies. The company combines high-performance WordPress development, productivity software, custom plugins, business automation, IT consulting, online security, and AI-enabled workflows so teams can work faster and protect their digital operations.",
	industry:
		"Custom web development, business productivity software, WordPress products, IT consulting, online security, automation, and digital operations",
	target_region:
		"South Africa, with a strong base in Centurion, Pretoria, Johannesburg, Gauteng, and remote clients across South Africa and agency markets that need scalable digital systems.",
	offer_summary:
		"BedlampDM designs and builds bespoke web apps, dashboards, WordPress websites, custom plugins, WordPress themes, progressive web apps, email productivity systems, AI workflows, online security solutions, and operational automation. Key products and services include BDLP Desk, BDLP Theme, the BDLP BlueSky Feed plugin, website design and development, custom WordPress development, IT consulting, cloud services, cybersecurity support, business intelligence, digital marketing and SEO, and training.",
	differentiation:
		"Developer-led rather than template-led.\nBuilds business productivity systems, not only websites.\nCombines UX/UI, custom code, WordPress performance, security, automation, and AI workflow thinking in one practical offer.\nFocuses on fast, lightweight, secure, maintainable systems that fit the client's workflow.",
	proof_assets:
		"30+ years IT experience stated on the BedlampDM website.\n30K+ hours technical support stated on the BedlampDM website.\n3,000+ managed websites stated on the BedlampDM website.\nPortfolio examples include First Step Insurance Brokers and other website development work.\nBDLP Desk product demo and product page.\nBDLP Theme product and pattern library.\nBDLP BlueSky Feed plugin product page.\nTeam biographies for Durc Beyleveld and David Dinkelman.",
	market_position:
		"A technical digital systems partner for small businesses, agencies, and service providers that need custom web development, productivity software, WordPress products, automation, and online security without carrying a large internal development or IT team.",
	positioning_canvas:
		"We help agencies, service providers, and growth-minded small businesses that are slowed down by disconnected tools, outdated websites, chaotic email workflows, security concerns, and manual processes.\nThey need digital systems that work as operational infrastructure, not marketing decoration.\nBedlampDM builds fast websites, custom plugins, productivity dashboards, automation, security support, and AI-enabled workflows that improve day-to-day work.\nUnlike generic website designers or ad agencies, BedlampDM is developer-led and can solve the operational problem behind the website, plugin, dashboard, or workflow.",
	business_goals:
		"Generate a pipeline for custom web development, productivity software, WordPress product, agency support, and security consulting work.\nEducate buyers on the value of lightweight, secure, custom-built digital systems.\nBuild trust in complex IT topics by explaining problems clearly without jargon overload.\nTurn product pages and thought leadership into qualified consultations.\nSupport reliable publishing to BedlampDM's WordPress site once credentials are added.",
	ideal_customer_profile:
		"Owner-led agencies, service businesses, and small to mid-sized companies with real operational complexity.\nTeams handling multiple inboxes, clients, websites, support requests, internal processes, or manual reporting.\nCompanies that already have a website or software stack but need it to become faster, safer, easier to manage, and more accountable.\nDecision-makers value technical depth, practical advice, speed, security, and systems that fit their workflow.",
	best_fit_customers:
		"Digital agencies needing white-label WordPress, plugin, theme, or web app support.\nService providers with client communication, support, or workflow bottlenecks.\nSmall businesses that need a fast website plus real operational tools.\nCompanies with multiple mailboxes, teams, branches, or client projects that require accountability.\nBusinesses worried about website security, hosting risk, downtime, slow pages, or plugin bloat.",
	acceptable_fit_customers:
		"Startups or small businesses needing a first serious website if they value performance, maintainability, and clear process.\nBusinesses with a single workflow problem that could start as a small custom plugin, dashboard, or automation.\nAgencies needing one-off technical support before a broader partnership.",
	bad_fit_customers:
		"Businesses looking only for the cheapest template website.\nProspects that want unsupported custom code with no discovery, testing, or maintenance plan.\nTeams unwilling to provide workflow detail, access, or decision-maker input.\nProjects where the client wants unrealistic security, SEO, or revenue guarantees.\nBusinesses that need a commodity social media or ad-only service with no technical systems requirement.",
	must_have_signals:
		"Existing website, software workflow, mailbox workflow, client service process, or technical pain.\nClear decision-maker or operational owner.\nNeed for WordPress development, plugin development, web app development, productivity software, security support, automation, or custom integration.\nWillingness to discuss process, data flow, users, permissions, and success criteria.",
	nice_to_have_signals:
		"Multiple websites or client websites.\nMultiple team inboxes, departments, or service queues.\nExisting WordPress stack with performance or maintenance issues.\nManual spreadsheets, repeated admin tasks, or reporting pain.\nNeed for white-label software, agency support, or custom productization.\nConcern about Core Web Vitals, site speed, uptime, compliance, or client data.",
	needs_review_signals:
		"Client has a broad IT problem but unclear budget or timeline.\nThe website exists, but decision-maker and workflow owner are different people.\nThe business may need strategy before development.\nThe project mixes web development, security, automation, and support, so scope must be clarified before quoting.",
	buying_committee:
		"Economic buyer: founder, agency owner, director, or operations lead. Cares about cost, risk, speed, maintainability, and whether the system will actually improve operations.\nTechnical influencer: developer, IT manager, web manager, or current provider. Cares about architecture, security, compatibility, performance, credentials, and support.\nOperational influencer: team lead, account manager, support manager, or admin user. Cares about fewer lost tasks, clearer handoffs, faster responses, and useful dashboards.\nMarketing influencer: marketing manager or website owner. Cares about SEO, conversion, brand fit, content quality, and campaign execution.",
	target_segments:
		"Digital agencies needing white-label WordPress and custom development support\nService providers needing BDLP Desk or similar productivity workflows\nSmall and mid-sized businesses needing fast WordPress sites, PWAs, plugins, dashboards, or automation\nBusinesses with online security, hosting, website maintenance, and performance concerns\nTeams exploring AI workflows for internal productivity",
	lead_search_territories:
		"Centurion, Pretoria, Johannesburg, Gauteng, Cape Town, Durban, and remote South African clients.\nAgency opportunities across South Africa.\nInternational small business or agency leads where remote WordPress/productivity software support is practical.",
	lead_source_channels:
		"BedlampDM website enquiries\nLinkedIn and professional networks\nAgency partnerships\nWordPress, plugin, and theme communities\nLocal business directories\nReferrals from website, IT, and security support work\nOrganic search for custom WordPress development, productivity software, business email management, and online security",
	lead_signal_taxonomy:
		"Fit signal: multiple users, mailboxes, websites, clients, workflows, or digital products.\nPain signal: lost emails, slow websites, plugin conflicts, security worries, manual reporting, repeated admin, unclear handoffs, or fragmented tools.\nIntent signal: seeking a web developer, WordPress developer, plugin developer, automation consultant, cybersecurity help, or productivity software.\nTrust signal: existing business site, portfolio, active team, clear service offer, and willingness to discuss technical details.\nUrgency signal: downtime, client complaints, missed messages, slow response times, poor Core Web Vitals, security incident, or scaling pressure.",
	buying_triggers:
		"Emails or support requests are falling through the cracks.\nThe current website is slow, bloated, hard to update, or not converting.\nA team has outgrown spreadsheets, shared inboxes, or disconnected SaaS tools.\nAn agency needs dependable WordPress or plugin capacity.\nSecurity, compliance, downtime, or client data risk has become visible.\nThe business wants an AI or automation workflow but needs a practical technical partner.",
	qualification_rules:
		"Prioritize prospects with a clear operational problem, active decision-maker, and willingness to define workflow success.\nPrioritize agency, service business, and WordPress-heavy opportunities where BedlampDM's custom development strengths matter.\nAsk for current stack, number of users, number of inboxes/websites, main bottlenecks, timeline, and budget range before recommending a solution.\nMatch smaller prospects to productized offers such as BDLP Desk, BDLP Theme, BlueSky plugin, or focused website development.",
	disqualification_rules:
		"Do not prioritize prospects seeking only low-cost templates, unsupported one-off hacks, or vague AI promises.\nDisqualify if there is no decision-maker access, no real workflow pain, no budget, or no willingness to share technical context.\nHold for review when security or compliance claims require more evidence than provided.",
	case_studies:
		"First Step Insurance Brokers website rebuild: modern WordPress website, responsive design, simplified navigation, strong Core Web Vitals, and performance-focused implementation.\nBDLP Desk: email productivity suite for teams that need centralized mailboxes, assignments, status tracking, reporting, user roles, and white-label options.\nBDLP Theme: lightweight block-based WordPress foundation with pattern library, performance focus, mobile responsiveness, and support for agencies.\nBDLP BlueSky Feed: WordPress plugin that displays live BlueSky content with layout, styling, and update controls.",
	common_objections:
		"We can use a cheaper template or plugin.\nWe already have a developer or IT person.\nCustom software sounds expensive or risky.\nWe do not know exactly what to build yet.\nWill this integrate with our current tools?\nHow do we know the system will be secure and maintainable?\nWill the content explain complex IT topics clearly enough for non-technical buyers?",
	research_questions:
		"What questions do agency owners ask before outsourcing WordPress or plugin development?\nWhat operational signs show that a service team needs shared inbox and productivity software?\nWhich cybersecurity and website maintenance topics matter most to South African small businesses?\nHow should BedlampDM explain AI workflows without sounding vague or hype-driven?\nWhich content topics best connect web performance, security, automation, and business outcomes?",
	context_assumptions:
		"BedlampDM uses BDLP as a shorthand/product brand in several offers.\nThe strongest content angle is practical operational improvement, not generic digital marketing.\nComplex IT content should translate technical choices into business risk, workflow impact, and buyer decision criteria.\nAvoid inventing case study metrics, awards, pricing, guarantees, or client testimonials unless provided by BedlampDM.",
	context_version_label: "BedlampDM context v1",
	brand_voice:
		"Clear, technical, practical, and confident. Explain complex IT topics in plain business language. Use proof carefully. Avoid buzzwords, inflated claims, fearmongering, and generic marketing filler. Write like a developer-led partner who can diagnose the workflow, build the system, and support it after launch.",
	known_competitors:
		"South African WordPress development agencies\nLocal IT support and cybersecurity consultancies\nCustom software development shops\nMarketing agencies offering website development\nShared inbox and helpdesk tools such as Help Scout, Front, Zendesk, Freshdesk, and Gmail delegation\nWordPress performance theme and plugin vendors",
	research_attachment_ids: [],
	brand_primary: "#1e3a8a",
	brand_secondary: "#16a34a",
	logo_light_id: "",
	logo_dark_id: "",
	favicon_id: "",
};

export const navItems: NavItem[] = [
	{ key: "business-overview", label: "Business", url: "/business-overview/", phase: "context", group: "Context" },
	{ key: "business-info-scraper", label: "Scraper", url: "/business-info-scraper/", phase: "context", group: "Context" },
	{ key: "industry-news", label: "News", url: "/industry-news/", phase: "context", group: "Context" },
	{ key: "persona-builder", label: "Personas", url: "/persona-builder/", phase: "context", group: "Context" },
	{ key: "website-context", label: "Website", url: "/persona-builder/website-context/", phase: "context", group: "Context" },
	{ key: "seo-content-map", label: "SEO Map", url: "/seo-content-map/", phase: "context", group: "Context" },
	{ key: "campaign-builder", label: "Campaigns", url: "/campaign-builder/", phase: "create", group: "Create", requiresContext: true },
	{ key: "automation-recipes", label: "Recipes", url: "/automation-recipes/", phase: "create", group: "Create", requiresContext: true },
	{ key: "lead-funnel-builder", label: "Funnels", url: "/lead-funnel-builder/", phase: "create", group: "Create", requiresContext: true },
	{ key: "repurposing-engine", label: "Repurpose", url: "/repurposing-engine/", phase: "create", group: "Create", requiresContext: true },
	{ key: "kimi-workspace", label: "AI Writer", url: "/kimi-workspace/", phase: "create", group: "Create", requiresContext: true },
	{ key: "newsletter-builder", label: "Newsletter", url: "/newsletter-builder/", phase: "approval", group: "Review", requiresContext: true },
	{ key: "generated-work-library", label: "Library", url: "/generated-work-library/", phase: "approval", group: "Review", requiresContext: true },
	{ key: "content-calendar", label: "Review", url: "/content-calendar/", phase: "approval", group: "Review", requiresContext: true },
	{ key: "approved-content-calendar", label: "Approved", url: "/approved-content-calendar/", phase: "approval", group: "Publish", requiresContext: true },
	{ key: "connections", label: "Overview", url: "/connections/", phase: "connections", group: "Connections" },
	{ key: "connection-linkedin", label: "LinkedIn", url: "/connections/linkedin/", phase: "connections", group: "Connections" },
	{ key: "connection-threads", label: "Threads", url: "/connections/threads/", phase: "connections", group: "Connections" },
	{ key: "connection-twitter", label: "X", url: "/connections/twitter/", phase: "connections", group: "Connections" },
	{ key: "connection-email", label: "Email", url: "/connections/email/", phase: "connections", group: "Connections" },
	{ key: "connection-website", label: "WordPress", url: "/connections/website/", phase: "connections", group: "Connections" },
	{ key: "marketing-readiness", label: "Readiness", url: "/marketing-readiness/", phase: "system", group: "System" },
	{ key: "setup-wizard", label: "Setup Wizard", url: "/setup-wizard/", phase: "system", group: "System" },
	{ key: "prompt-studio", label: "Prompts", url: "/prompt-studio/", phase: "system", group: "System" },
	{ key: "prompt-audit-report", label: "Prompt Audit", url: "/prompt-audit-report/", phase: "system", group: "System" },
	{ key: "system-maps", label: "System Maps", url: "/system-maps/", phase: "system", group: "System" },
	{ key: "settings", label: "Settings", url: "/settings/", phase: "system", group: "System" },
	{ key: "n8n-connections", label: "n8n Map", url: "/n8n-connections/", phase: "system", group: "System" },
];

export const businessProfileKeys: Array<keyof BusinessProfile> = [
	"business_name",
	"short_description",
	"industry",
	"target_region",
	"offer_summary",
	"differentiation",
	"proof_assets",
	"market_position",
	"positioning_canvas",
	"business_goals",
	"ideal_customer_profile",
	"best_fit_customers",
	"acceptable_fit_customers",
	"bad_fit_customers",
	"must_have_signals",
	"nice_to_have_signals",
	"needs_review_signals",
	"buying_committee",
	"target_segments",
	"lead_search_territories",
	"lead_source_channels",
	"lead_signal_taxonomy",
	"buying_triggers",
	"qualification_rules",
	"disqualification_rules",
	"case_studies",
	"common_objections",
	"research_questions",
	"context_assumptions",
	"brand_voice",
	"brand_primary",
	"brand_secondary",
];

export function textToPoints(value: string): string[] {
	return value
		.split(/\r?\n+/)
		.map((item) => item.trim().replace(/^[-*]\s+/, ""))
		.filter(Boolean);
}

export function brandStyle(profile: BusinessProfile): string {
	return `--bdlp-brand-primary:${profile.brand_primary}; --bdlp-brand-secondary:${profile.brand_secondary};`;
}

export function profileCompletion(profile: BusinessProfile): number {
	const filled = businessProfileKeys.filter((key) => {
		const value = profile[key];
		return Array.isArray(value) ? value.length > 0 : Boolean(value);
	}).length;

	return Math.round((filled / Math.max(1, businessProfileKeys.length)) * 100);
}

export function contextQualityReport(profile: BusinessProfile): ContextQualityReport {
	const checks = [
		{
			key: "business-foundation",
			label: "Business Foundation",
			weight: 14,
			fields: ["business_name", "short_description", "industry", "target_region", "offer_summary"],
			guidance: "Clarify the company, market, region, and offer before running research.",
		},
		{
			key: "positioning",
			label: "Positioning",
			weight: 14,
			fields: ["market_position", "positioning_canvas", "differentiation", "brand_voice"],
			guidance:
				"Sharpen the positioning canvas, difference, and voice so generated content does not sound generic.",
		},
		{
			key: "icp-matrix",
			label: "ICP / Anti-ICP Matrix",
			weight: 16,
			fields: [
				"ideal_customer_profile",
				"best_fit_customers",
				"acceptable_fit_customers",
				"bad_fit_customers",
				"must_have_signals",
				"needs_review_signals",
			],
			guidance: "Define best-fit, acceptable-fit, bad-fit, must-have, and needs-review signals.",
		},
		{
			key: "proof-bank",
			label: "Proof Bank",
			weight: 12,
			fields: ["proof_assets", "case_studies", "common_objections"],
			guidance: "Add proof, case examples, and objection handling so the system has believable evidence.",
		},
		{
			key: "market-intelligence",
			label: "Market Intelligence",
			weight: 18,
			fields: [
				"target_segments",
				"lead_search_territories",
				"lead_source_channels",
				"lead_signal_taxonomy",
				"buying_triggers",
			],
			guidance: "Add segments, territories, channels, signal types, and visible buying triggers.",
		},
		{
			key: "priority-logic",
			label: "Priority Logic",
			weight: 14,
			fields: ["qualification_rules", "disqualification_rules", "nice_to_have_signals"],
			guidance: "Write priority, ignore, and nice-to-have rules before research is compiled.",
		},
		{
			key: "research-readiness",
			label: "Research Readiness",
			weight: 12,
			fields: ["known_competitors", "research_questions", "context_assumptions"],
			guidance:
				"Add competitors, research questions, and assumptions so the brief can separate facts from guesses.",
		},
	] satisfies Array<{
		key: string;
		label: string;
		weight: number;
		fields: Array<keyof BusinessProfile>;
		guidance: string;
	}>;

	let total = 0;
	let max = 0;
	const sections: QualitySection[] = [];
	const strengths: string[] = [];
	const gaps: string[] = [];

	for (const check of checks) {
		const filled = check.fields.filter((field) => Boolean(profile[field])).length;
		const fieldCount = check.fields.length;
		const sectionScore = Math.round((filled / Math.max(1, fieldCount)) * check.weight);
		const sectionStatus =
			filled === fieldCount ? "Strong" : filled >= Math.ceil(fieldCount / 2) ? "Needs polish" : "Weak";

		total += sectionScore;
		max += check.weight;

		sections.push({
			key: check.key,
			label: check.label,
			score: sectionScore,
			max: check.weight,
			filled,
			total: fieldCount,
			status: sectionStatus,
			guidance: check.guidance,
		});

		if (filled === fieldCount) {
			strengths.push(`${check.label} is complete enough for downstream agents.`);
		} else {
			gaps.push(check.guidance);
		}
	}

	const score = Math.round((total / Math.max(1, max)) * 100);
	const level = score >= 85 ? "Launch-ready" : score >= 65 ? "Usable with review" : "Needs context";

	return {
		score,
		level,
		sections,
		strengths: strengths.slice(0, 5),
		gaps: gaps.slice(0, 6),
	};
}
