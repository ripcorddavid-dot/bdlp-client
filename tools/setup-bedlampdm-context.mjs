import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const dbPath = path.join(root, "data", "bdlp.sqlite");
const backupDir = path.join(root, "data", "backups");

function nowSql() {
	const date = new Date();
	const pad = (value) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function stamp() {
	return new Date().toISOString().replace(/[:.]/g, "-");
}

function json(value) {
	return JSON.stringify(value);
}

function backupDatabase() {
	if (!existsSync(dbPath)) return "";
	mkdirSync(backupDir, { recursive: true });
	const base = path.join(backupDir, `bdlp-before-bedlampdm-${stamp()}`);
	copyFileSync(dbPath, `${base}.sqlite`);
	for (const suffix of ["-wal", "-shm"]) {
		const file = `${dbPath}${suffix}`;
		if (existsSync(file)) copyFileSync(file, `${base}.sqlite${suffix}`);
	}
	return `${base}.sqlite`;
}

const businessProfile = {
	business_name: "BedlampDM",
	short_description:
		"BedlampDM, also branded as BDLP, builds custom digital systems for businesses and agencies. The company combines high-performance WordPress development, productivity software, custom plugins, business automation, IT consulting, online security, and AI-enabled workflows so teams can work faster and protect their digital operations.",
	industry:
		"Custom web development, business productivity software, WordPress products, IT consulting, online security, automation, and digital operations",
	target_region:
		"South Africa, with a strong base in Centurion, Pretoria, Johannesburg, Gauteng, and remote clients across South Africa and agency markets that need scalable digital systems.",
	offer_summary:
		"BedlampDM designs and builds bespoke web apps, dashboards, WordPress websites, custom plugins, WordPress themes, progressive web apps, email productivity systems, AI workflows, online security solutions, and operational automation. Key products and services include BDLP Desk for managing team email, BDLP Theme for fast block-based WordPress builds, the BDLP BlueSky Feed plugin, website design and development, custom WordPress development, IT consulting, cloud services, cybersecurity support, business intelligence, digital marketing and SEO, and training.",
	differentiation:
		"Developer-led rather than template-led.\nBuilds business productivity systems, not only websites.\nDeep technical credibility, including 30+ years of IT experience and large-scale website support experience.\nCombines UX/UI, custom code, WordPress performance, security, automation, and AI workflow thinking in one practical offer.\nCan build products for BedlampDM clients and white-label/agency use cases.\nFocuses on fast, lightweight, secure, maintainable systems that fit the client's workflow.",
	proof_assets:
		"30+ years IT experience stated on the BedlampDM website.\n30K+ hours technical support stated on the BedlampDM website.\n3,000+ managed websites stated on the BedlampDM website.\nPortfolio examples on BedlampDM include First Step Insurance Brokers and other website development work.\nBDLP Desk product demo and product page.\nBDLP Theme product and pattern library.\nBDLP BlueSky Feed plugin product page.\nTeam biographies for Durc Beyleveld and David Dinkelman on the contact page.",
	market_position:
		"A technical digital systems partner for small businesses, agencies, and service providers that need custom web development, productivity software, WordPress products, automation, and online security without carrying a large internal development or IT team.",
	positioning_canvas:
		"We help agencies, service providers, and growth-minded small businesses that are slowed down by disconnected tools, outdated websites, chaotic email workflows, security concerns, and manual processes.\nThey need digital systems that work as operational infrastructure, not marketing decoration.\nBedlampDM builds fast websites, custom plugins, productivity dashboards, automation, security support, and AI-enabled workflows that improve day-to-day work.\nUnlike generic website designers or ad agencies, BedlampDM is developer-led and can solve the operational problem behind the website, plugin, dashboard, or workflow.",
	business_goals:
		"Generate a pipeline for custom web development, productivity software, WordPress product, agency support, and security consulting work.\nEducate buyers on the value of lightweight, secure, custom-built digital systems.\nBuild trust in complex IT topics by explaining problems clearly without jargon overload.\nTurn product pages and thought leadership into qualified consultations.\nSupport reliable publishing to BedlampDM's WordPress site once credentials are added.",
	ideal_customer_profile:
		"Owner-led agencies, service businesses, and small to mid-sized companies with real operational complexity.\nTeams handling multiple inboxes, clients, websites, support requests, internal processes, or manual reporting.\nCompanies that already have a website or software stack but need it to become faster, safer, easier to manage, and more accountable.\nDecision-makers value technical depth, practical advice, speed, security, and systems that fit their workflow.",
	best_fit_customers:
		"Digital agencies needing white-label WordPress, plugin, theme, or web app support.\nService providers with client communication, support, or workflow bottlenecks.\nSmall businesses that need a fast website plus real operational tools.\nCompanies with multiple mailboxes, teams, branches, or client projects that require accountability.\nBusinesses worried about website security, hosting risk, downtime, slow pages, or plugin bloat.\nTeams ready to invest in custom systems rather than patching tools together indefinitely.",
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
	context_version_label: "BedlampDM context v1 - 2026-05-20",
	brand_voice:
		"Clear, technical, practical, and confident. Explain complex IT topics in plain business language. Use proof carefully. Avoid buzzwords, inflated claims, fearmongering, and generic marketing filler. Write like a developer-led partner who can diagnose the workflow, build the system, and support it after launch.",
	known_competitors:
		"South African WordPress development agencies\nLocal IT support and cybersecurity consultancies\nCustom software development shops\nMarketing agencies offering website development\nShared inbox and helpdesk tools such as Help Scout, Front, Zendesk, Freshdesk, and Gmail delegation\nWordPress performance theme and plugin vendors",
	research_attachment_ids: "[]",
	brand_primary: "#1e3a8a",
	brand_secondary: "#16a34a",
	logo_light_id: "",
	logo_dark_id: "",
	favicon_id: "",
};

const websitePages = [
	{
		url: "https://bedlampdm.com/",
		title: "Business Productivity and Web Development Solutions - BDLP",
		description: "Custom web development for business productivity, IT consulting, products, and digital systems.",
		headings: [
			"Custom Web Development for Business Productivity",
			"We build business productivity systems-not just websites.",
			"Tailored IT Solutions for the Modern Agency and Business.",
			"BDLP DESK - A Smarter Way to Manage your Business Emails",
		],
		excerpt:
			"BedlampDM positions itself around custom web development, productivity systems, AI workflows, IT consulting, security, cloud services, business intelligence, web development, IT support, digital marketing, training, and operational efficiency.",
		page_type: "home",
	},
	{
		url: "https://bedlampdm.com/web-development/",
		title: "Website Design and Web Development Services That Grow Your Business",
		description: "Website design, custom WordPress development, plugins, themes, and PWAs.",
		headings: [
			"Professional Website Designers and WordPress Developers",
			"Everything You Need to Build, Extend, and Evolve Your Website",
			"Websites That Look Beautiful - and Work Brilliantly",
			"Custom Plugins That Power Real Business Solutions",
			"Progressive Web Apps That Feel Native, Run Everywhere",
		],
		excerpt:
			"The web development service includes custom website development, WordPress web design, responsive design, full-stack development, custom plugins, WordPress themes, progressive web apps, performance, SEO, and conversion-focused builds.",
		page_type: "service",
	},
	{
		url: "https://tools.bedlampdm.com/",
		title: "BDLP Desk - Email Productivity",
		description: "Manage multiple mailboxes, assign conversations, and track team performance.",
		headings: [
			"Streamline Your Team's Inbox with BDLP Desk for Email Productivity",
			"Tag, Categorize and Assign",
			"Multi-Mailbox and User Control",
			"Reports, Charts and Productivity Insights",
			"White-Label and Customisable",
		],
		excerpt:
			"BDLP Desk centralises Gmail and IMAP mailboxes, assigns accountability, tracks status from new to closed, provides reporting, supports user roles, and can be white-labelled or extended with custom features.",
		page_type: "service",
	},
	{
		url: "https://bedlampdm.com/bdlp-theme/",
		title: "BDLP Theme - Fastest WordPress Theme for Your Website",
		description: "A lightweight block-based WordPress theme and pattern library.",
		headings: [
			"BDLP Theme - Wireframe block builder for Wordpress Wizards",
			"Built for Speed. Perfected for Performance.",
			"Build faster, lighter WordPress sites",
			"Pattern Library",
		],
		excerpt:
			"BDLP Theme is positioned as an ultra-light, block-based WordPress foundation for agencies and professionals who value performance, speed, patterns, responsiveness, accessibility, and creative control without page-builder bloat.",
		page_type: "service",
	},
	{
		url: "https://bedlampdm.com/online-security/",
		title: "Protect Your Business with Comprehensive Online Security Solutions",
		description: "Cybersecurity, data protection, encryption, threat detection, and IT consulting.",
		headings: [
			"Protect Your Business with Comprehensive Online Security Solutions",
			"Comprehensive Online Security Services to Protect Your Business",
			"Advanced Threat Detection",
			"Multi-Layered Network Protection",
			"Scalable Data Encryption",
		],
		excerpt:
			"The online security page discusses cybersecurity audits, data encryption, firewall management, vulnerability assessments, endpoint security, MFA, cloud security, threat monitoring, and agency infrastructure protection.",
		page_type: "service",
	},
	{
		url: "https://bedlampdm.com/contact/",
		title: "Contact - BDLP",
		description: "Contact details, team information, and enquiry form.",
		headings: ["Contact Us", "Team Members", "Durc Beyleveld", "David Dinkelman", "Our Development Work Speaks for Itself"],
		excerpt:
			"The contact page lists BedlampDM's phone number, email, Centurion address, and team bios for Durc Beyleveld and David Dinkelman.",
		page_type: "contact",
	},
];

const websiteContext = {
	id: `bedlampdm-${Date.now()}`,
	domain: "bedlampdm.com",
	start_url: "https://bedlampdm.com/",
	final_url: "https://bedlampdm.com/",
	status: "complete",
	pages_scanned: websitePages.length,
	brand_voice:
		"Practical, technical, confident, business-focused, and solution-led. The site often explains systems through productivity, security, speed, accountability, and growth rather than abstract technology.",
	brand_narrative:
		"BedlampDM helps modern agencies and businesses stop being slowed down by disconnected tools, inefficient workflows, insecure systems, and underperforming websites. The company builds custom digital systems, WordPress products, productivity software, web apps, security solutions, and AI workflows that make daily operations faster, safer, and easier to manage.",
	services:
		"Custom web development\nWebsite design and WordPress development\nCustom WordPress plugins\nCustom WordPress themes and BDLP Theme\nProgressive web apps\nBDLP Desk email productivity software\nBDLP BlueSky Feed WordPress plugin\nBusiness productivity dashboards\nAI workflows and automation\nIT consulting\nOnline security, cybersecurity audits, encryption, firewall management, vulnerability assessments, endpoint security, MFA, cloud security, and threat monitoring\nBusiness intelligence\nDigital marketing and SEO\nTraining and development\nOperational efficiency consulting",
	colors: ["#1e3a8a", "#16a34a", "#0f172a", "#f8fafc"],
	fonts: [],
	style_notes:
		"Use a clean, modern technology-service style. Prioritize screenshots, dashboards, website examples, technical diagrams, and practical proof over generic stock imagery. Keep content structured, scannable, and specific because the subject matter is complex.",
	content_themes:
		"Business productivity systems\nCustom web development for operational workflows\nWordPress performance, Core Web Vitals, block themes, plugins, and maintainability\nShared inbox and team email accountability\nWebsite security, threat detection, encryption, and agency infrastructure protection\nAutomation, AI workflows, dashboards, and integrations\nAgency white-label support and scalable client delivery\nPractical buyer education for technical decisions",
	important_context:
		"Do not make BedlampDM sound like only a marketing agency. The core strength is developer-led digital systems: web apps, WordPress builds, products, automation, security, and productivity. Blog content should help non-technical buyers understand operational risk, workflow improvement, and technical trade-offs. Avoid unverified claims about revenue, rankings, security guarantees, pricing, or performance metrics. Use stated proof points only when framed carefully: 30+ years IT experience, 30K+ technical support hours, 3,000+ managed websites, BDLP Desk, BDLP Theme, BlueSky plugin, and portfolio website work.",
	ctas: [
		"Schedule a Free Consultation",
		"Let's develop your project",
		"Book a Free Consultation",
		"Get a Free Quote",
		"View our portfolio",
		"Manage business emails on one dashboard",
		"Build fast websites with BDLP Theme",
	],
	pages: websitePages,
	raw_excerpt:
		"Sources reviewed: bedlampdm.com home, web-development, products, bdlp-theme, online-security, contact, and tools.bedlampdm.com BDLP Desk. BedlampDM emphasizes custom web development for business productivity, technical systems, WordPress products, security, and agency/business operations.",
	error: "",
};

const personas = [
	{
		id: "bedlampdm-agency-owner",
		name: "Marcus van der Merwe",
		role: "Agency owner needing dependable technical delivery",
		age_range: "35-52",
		location: "Johannesburg, Pretoria, Cape Town, or remote South Africa",
		company_context:
			"Runs a small digital or creative agency with multiple client websites, recurring support requests, and occasional custom WordPress or plugin needs.",
		bio:
			"Marcus has enough technical understanding to know when a client request is more complex than a normal website update, but he does not want to hire a permanent senior developer for uneven demand. He needs a partner who can build cleanly, communicate clearly, protect client relationships, and solve hard WordPress or workflow problems without turning every request into a long project.",
		quote: "I need someone technical enough to solve the problem and reliable enough not to create a new one.",
		goals:
			"Deliver client websites and technical features without stretching the agency team.\nProtect client trust with stable, secure, maintainable builds.\nOffer better WordPress performance, plugins, and workflow tools without hiring full-time senior capacity.\nFind a white-label or partner model that can scale with demand.",
		pain_points:
			"Plugin conflicts, slow WordPress sites, unclear estimates, and client requests that outgrow templates.\nDevelopers who disappear or overcomplicate communication.\nFear that custom work will become hard to maintain.\nPressure to deliver fast while preserving agency reputation.",
		motivations:
			"Client retention, smoother delivery, fewer emergencies, and higher-confidence technical proposals.\nWants proof that BedlampDM understands agency delivery, performance, security, and white-label expectations.",
		behaviors:
			"Compares portfolio, technical depth, response quality, and whether the partner can explain trade-offs simply.\nLikes concise technical articles, case examples, checklists, and service pages that show process.",
		channels: "LinkedIn\nReferral networks\nWordPress communities\nAgency owner groups\nOrganic search for WordPress developer, plugin developer, and white-label web development",
		tools: "WordPress\nWooCommerce\nGmail or Google Workspace\nProject management tools\nAnalytics and SEO tools\nHosting dashboards\nShared docs and spreadsheets",
		personality: "Commercially careful, reputation-conscious, practical, moderately technical, time-poor.",
		decision_factors:
			"Technical credibility\nClear scope and handoff process\nMaintainable code\nSecurity awareness\nFast communication\nWhite-label discretion\nRelevant WordPress and custom development proof",
		success_definition:
			"Client projects ship cleanly, support load decreases, sites perform well, and the agency can say yes to more technical opportunities with less risk.",
		avatar_tone: "#1e3a8a",
		source_variant: "primary-buyer",
		source_research_job_id: "",
	},
	{
		id: "bedlampdm-operations-lead",
		name: "Thandi Mokoena",
		role: "Operations lead with inbox and workflow accountability problems",
		age_range: "30-48",
		location: "Centurion, Pretoria, Johannesburg, or Cape Town",
		company_context:
			"Manages a service business or internal team where customer emails, support requests, sales leads, and admin follow-ups move through several people.",
		bio:
			"Thandi feels the cost of messy communication every day. Messages get missed, clients chase for updates, managers cannot see who owns what, and reporting takes manual effort. She does not want a huge enterprise helpdesk rollout; she wants a practical system that turns email into accountable work without making the team hate the tool.",
		quote: "I need to know who owns every client message before it becomes a problem.",
		goals:
			"Centralize multiple mailboxes.\nAssign messages to the right people.\nTrack status, response times, and workload.\nReduce manual reporting and missed follow-ups.\nImprove client experience without adding admin.",
		pain_points:
			"Shared inbox confusion.\nNo clear ownership for messages.\nManagers lack visibility.\nToo many manual spreadsheets.\nClients wait because emails are buried.\nExisting tools are either too basic or too heavy.",
		motivations:
			"Better accountability, fewer escalations, cleaner reporting, and less stress for the team.",
		behaviors:
			"Looks for demos, screenshots, feature lists, workflow examples, and practical implementation guidance.\nNeeds content that shows how the tool fits real daily operations.",
		channels: "Google search\nLinkedIn\nReferrals\nBusiness operations forums\nVendor websites\nProduct demos",
		tools: "Gmail\nIMAP mailboxes\nSpreadsheets\nCRM tools\nShared drives\nWhatsApp\nProject management systems",
		personality: "Organized, accountable, practical, risk-aware, impatient with vague software promises.",
		decision_factors:
			"Ease of adoption\nUser roles and permissions\nReports and visibility\nMailbox compatibility\nCustomisation\nSupport and onboarding\nCost compared with lost time and missed client messages",
		success_definition:
			"Every message has an owner, managers can see progress quickly, fewer clients are missed, and reporting no longer eats hours each week.",
		avatar_tone: "#16a34a",
		source_variant: "operations-influencer",
		source_research_job_id: "",
	},
	{
		id: "bedlampdm-business-owner",
		name: "Leon Naidoo",
		role: "Business owner comparing website, security, and automation partners",
		age_range: "38-58",
		location: "South Africa, especially Gauteng or Western Cape",
		company_context:
			"Owns or directs a growing small business with a website, staff, customer enquiries, and increasing dependence on digital tools.",
		bio:
			"Leon is not trying to become technical, but he knows the business is too dependent on fragile systems. The website is slow, tools do not talk to each other, security feels unclear, and the team still does too much manually. He needs a partner who can explain priorities, separate nice-to-have from urgent, and build systems that are useful after launch.",
		quote: "I do not need more tech jargon. I need to know what to fix first and why it matters.",
		goals:
			"Modernize the website.\nReduce operational friction.\nUnderstand security risks.\nUse automation or AI where it genuinely saves time.\nChoose a technical partner who can support the system long term.",
		pain_points:
			"Slow or outdated website.\nToo many disconnected tools.\nUnclear security posture.\nManual admin and reporting.\nDifficulty comparing developers, IT consultants, and software vendors.\nFear of expensive custom work that does not deliver value.",
		motivations:
			"Lower risk, faster operations, better online credibility, clearer decision-making, and a system that grows with the company.",
		behaviors:
			"Reads buyer guides, security explainers, pricing pages, portfolio examples, and articles that translate technical decisions into business outcomes.",
		channels: "Google search\nLinkedIn\nReferrals from other business owners\nLocal business networks\nWebsite contact forms",
		tools: "WordPress\nEmail\nAccounting software\nCRM or spreadsheets\nHosting account\nAnalytics\nCloud storage",
		personality: "Commercial, skeptical, practical, values plain language and proof.",
		decision_factors:
			"Trust\nTechnical experience\nPlain-language explanation\nVisible portfolio\nSecurity awareness\nSupport model\nAbility to prioritize work in phases",
		success_definition:
			"The business has a faster, safer, clearer digital foundation and the owner understands the roadmap without needing to manage every technical detail.",
		avatar_tone: "#0f172a",
		source_variant: "comparison-shopper",
		source_research_job_id: "",
	},
];

const seoPayload = {
	generated_at: new Date().toISOString(),
	seed_theme: "Custom digital systems for business productivity",
	target_region: businessProfile.target_region,
	service_focus: "WordPress development, BDLP Desk, custom web apps, online security, automation, and agency support",
	summary:
		"BedlampDM content should connect complex technical topics to buyer problems: missed messages, slow websites, plugin bloat, security risk, manual work, agency delivery pressure, and the need for maintainable custom systems.",
	context_sources: ["BedlampDM website", "BDLP Desk product site", "Business Context", "Website Context", "Personas"],
	clusters: [
		{
			id: "custom-web-development",
			label: "Custom Web Development and WordPress Systems",
			pillar_title: "Custom Web Development for Businesses That Have Outgrown Templates",
			commercial_angle: "Explain when a normal website is not enough and how custom WordPress, plugins, PWAs, and dashboards solve real workflow problems.",
			keywords: [
				"custom web development company South Africa",
				"WordPress developer for business systems",
				"custom WordPress plugin developer South Africa",
				"website performance and Core Web Vitals developer",
				"progressive web app development for small business",
			],
			content_plan: [
				{
					type: "Service page",
					title: "Custom Web Development for Business Productivity",
					intent: "Ready to work",
					primary_keyword: "custom web development company South Africa",
					supporting_keywords: ["WordPress developer for business systems", "custom WordPress plugin developer South Africa"],
					cta: "Book a free consultation",
				},
				{
					type: "Buyer guide",
					title: "When Your Business Website Needs Custom Development, Not Another Plugin",
					intent: "Comparing",
					primary_keyword: "custom WordPress plugin developer South Africa",
					supporting_keywords: ["website performance developer", "WordPress plugin conflicts"],
					cta: "Discuss your workflow",
				},
			],
		},
		{
			id: "bdlp-desk-email-productivity",
			label: "BDLP Desk and Email Productivity",
			pillar_title: "How to Stop Shared Inbox Work from Falling Through the Cracks",
			commercial_angle: "Position BDLP Desk around accountability, assignment, multi-mailbox control, reporting, and white-label workflow fit.",
			keywords: [
				"manage multiple business mailboxes",
				"shared inbox accountability software",
				"email productivity dashboard for teams",
				"Gmail IMAP team mailbox management",
				"white label shared inbox software",
			],
			content_plan: [
				{
					type: "Product page",
					title: "BDLP Desk for Team Email Productivity",
					intent: "Ready to work",
					primary_keyword: "email productivity dashboard for teams",
					supporting_keywords: ["manage multiple business mailboxes", "shared inbox accountability software"],
					cta: "View BDLP Desk demo",
				},
				{
					type: "Problem/solution blog",
					title: "Why Shared Inboxes Fail as Teams Grow",
					intent: "Problem aware",
					primary_keyword: "shared inbox accountability software",
					supporting_keywords: ["email assignment workflow", "team mailbox reporting"],
					cta: "See how BDLP Desk handles ownership",
				},
			],
		},
		{
			id: "security-automation-it",
			label: "Security, Automation, and IT Consulting",
			pillar_title: "Practical IT Systems, Security, and Automation for Growing Businesses",
			commercial_angle: "Translate security, automation, and AI workflows into operational risk reduction, better visibility, and less manual work.",
			keywords: [
				"online security solutions for small business South Africa",
				"website security audit for WordPress",
				"business automation consultant South Africa",
				"AI workflows for business productivity",
				"IT consulting for digital systems",
			],
			content_plan: [
				{
					type: "Service page",
					title: "Online Security and IT Consulting for Business Websites",
					intent: "Ready to work",
					primary_keyword: "online security solutions for small business South Africa",
					supporting_keywords: ["website security audit for WordPress", "IT consulting for digital systems"],
					cta: "Book a security consultation",
				},
				{
					type: "Educational blog",
					title: "What to Automate Before You Buy Another Software Subscription",
					intent: "Learning",
					primary_keyword: "business automation consultant South Africa",
					supporting_keywords: ["AI workflows for business productivity", "manual process automation"],
					cta: "Map your workflow",
				},
			],
		},
	],
	keywords: [],
	mindmap: {},
};

seoPayload.keywords = seoPayload.clusters.flatMap((cluster, clusterIndex) =>
	cluster.keywords.map((phrase, index) => ({
		id: `${cluster.id}-${index + 1}`,
		phrase,
		cluster_id: cluster.id,
		cluster_label: cluster.label,
		intent_stage: index <= 1 ? "ready_to_work" : index === 2 ? "comparing" : "problem_aware",
		intent_label: index <= 1 ? "Transactional: ready to work with the company" : index === 2 ? "Commercial: comparing options" : "Problem aware: understands pain",
		transactional_intent_score: Math.max(54, 92 - clusterIndex * 6 - index * 5),
		funnel_stage: index <= 1 ? "Bottom" : index === 2 ? "Middle" : "Upper-middle",
		audience: "Agencies, service providers, and small business teams",
		content_type: index <= 1 ? "Service or product landing page" : "Commercial blog or buyer guide",
		recommended_page: index <= 1 ? `/services/${cluster.id}/` : `/blog/${phrase.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/`,
		recommended_title: cluster.content_plan[0]?.title || cluster.pillar_title,
		cta: cluster.content_plan[0]?.cta || "Book a free consultation",
		rationale: "Matches BedlampDM's developer-led services and buyer problems found in the website context.",
		priority: 100 - clusterIndex * 10 - index,
	})),
);
seoPayload.mindmap = {
	label: "BedlampDM SEO Content Map",
	children: seoPayload.clusters.map((cluster) => ({
		label: cluster.label,
		children: cluster.content_plan.map((item) => ({ label: item.title, intent: item.intent })),
	})),
};

const researchBrief = {
	generated_at: new Date().toISOString(),
	method: "manual BedlampDM baseline from official website context",
	business: "BedlampDM",
	industry: businessProfile.industry,
	region: businessProfile.target_region,
	sections: {
		"industry-summary": {
			title: "Industry Summary",
			items: [
				"BedlampDM sits between web development, IT consulting, online security, WordPress product development, business automation, and productivity software.",
				"The most useful content angle is operational improvement: faster websites, safer systems, clearer team accountability, fewer manual handoffs, and maintainable custom tools.",
				"Buyers may not know whether they need a website, plugin, dashboard, automation workflow, security help, or software product; content should help them diagnose the problem before selling the service.",
				"The audience includes agencies, service providers, and small to mid-sized businesses that need technical depth without hiring a large internal team.",
			],
			citations: [
				{ label: "BedlampDM home", url: "https://bedlampdm.com/", type: "official website" },
				{ label: "BedlampDM web development", url: "https://bedlampdm.com/web-development/", type: "official website" },
			],
		},
		"pains-triggers": {
			title: "Pains And Buying Triggers",
			items: [
				"Shared inboxes and customer emails become unmanageable when no one owns the next action.",
				"WordPress sites become slow, fragile, or hard to update when too many plugins or template decisions accumulate.",
				"Agencies need dependable custom development capacity when client requests outgrow standard page-builder work.",
				"Security becomes urgent after plugin vulnerabilities, downtime, data exposure, or client trust concerns.",
				"Teams want AI and automation, but need a practical workflow map rather than vague transformation promises.",
			],
			citations: [{ label: "BDLP Desk", url: "https://tools.bedlampdm.com/", type: "official product site" }],
		},
		"market-gaps": {
			title: "Market Gaps",
			items: [
				"Many web providers talk about design or SEO but do not explain the operational system behind the website.",
				"Many IT providers discuss security in fear-heavy terms; BedlampDM can win trust by translating risk into practical maintenance and decision steps.",
				"Shared inbox and workflow products are often positioned as enterprise helpdesks; BDLP Desk can be explained for smaller service teams that need accountability without heavy tooling.",
				"AI content in this industry often sounds generic; BedlampDM content should show technical judgment, constraints, and implementation detail.",
			],
		},
		"messaging-angles": {
			title: "Messaging Angles",
			items: [
				"Build business productivity systems, not just websites.",
				"Turn chaotic email into accountable work.",
				"Use custom WordPress development when off-the-shelf plugins start creating risk.",
				"Make website performance, security, and maintainability understandable for non-technical decision-makers.",
				"Treat AI workflows as practical process improvement, not a buzzword.",
				"Help agencies say yes to more technical client work without adding permanent overhead.",
			],
		},
		"proof-and-objection-bank": {
			title: "Proof And Objection Bank",
			items: [
				"Use stated proof carefully: 30+ years IT experience, 30K+ technical support hours, and 3,000+ managed websites.",
				"Use BedlampDM product proof: BDLP Desk, BDLP Theme, and BDLP BlueSky Feed plugin.",
				"Use portfolio proof such as the First Step Insurance Brokers website rebuild when discussing performance-focused WordPress development.",
				"Common objection: custom development sounds expensive. Response: explain when custom work prevents plugin bloat, manual work, or repeated operational cost.",
				"Common objection: we already have a developer. Response: position BedlampDM as specialist capacity for workflow, security, WordPress, or product work that the current setup cannot absorb.",
			],
		},
		"risks-assumptions": {
			title: "Risks And Assumptions",
			items: [
				"Do not invent performance scores, revenue outcomes, testimonials, pricing, or security guarantees.",
				"Separate WordPress product content from custom service content so readers understand when to buy a product and when to book a consultation.",
				"Keep complex topics practical: define the risk, show the symptom, explain the decision, and offer a next step.",
				"Before publishing client-specific examples, verify permissions, metrics, and any technical claims with BedlampDM.",
			],
		},
	},
};

const newsSources = [
	{
		id: "wordpress-news",
		label: "WordPress News",
		url: "https://wordpress.org/news/feed/",
		source_type: "rss",
		notes: "WordPress platform updates relevant to BedlampDM development and theme/plugin content.",
	},
	{
		id: "wordfence-blog",
		label: "Wordfence Blog",
		url: "https://www.wordfence.com/blog/feed/",
		source_type: "rss",
		notes: "WordPress security and vulnerability context.",
	},
	{
		id: "cloudflare-blog",
		label: "Cloudflare Blog",
		url: "https://blog.cloudflare.com/rss/",
		source_type: "rss",
		notes: "Web performance, security, cloud, and infrastructure themes.",
	},
	{
		id: "search-engine-journal",
		label: "Search Engine Journal",
		url: "https://www.searchenginejournal.com/feed/",
		source_type: "rss",
		notes: "SEO and digital marketing updates for website and content strategy.",
	},
	{
		id: "smashing-magazine",
		label: "Smashing Magazine",
		url: "https://www.smashingmagazine.com/feed/",
		source_type: "rss",
		notes: "Web design, UX, frontend, and performance content.",
	},
];

const dbBackup = backupDatabase();
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

const profileColumns = Object.keys(businessProfile);
db.prepare(`
	INSERT INTO business_profiles (id, ${profileColumns.join(", ")}, created_at, updated_at)
	VALUES (?, ${profileColumns.map(() => "?").join(", ")}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	ON CONFLICT(id) DO UPDATE SET
		${profileColumns.map((column) => `${column} = excluded.${column}`).join(", ")},
		updated_at = CURRENT_TIMESTAMP
`).run("default", ...profileColumns.map((column) => businessProfile[column]));

for (const table of [
	"publish_events",
	"automation_runs",
	"blog_drafts",
	"content_items",
	"newsletter_drafts",
	"kimi_artifacts",
	"kimi_jobs",
	"research_jobs",
	"seo_content_maps",
	"personas",
	"website_context_scans",
	"news_items",
	"news_scan_runs",
	"news_sources",
]) {
	try {
		db.prepare(`DELETE FROM ${table}`).run();
	} catch {
		// Fresh installs may not have every table yet.
	}
}

db.prepare(`
	INSERT INTO website_context_scans (
		id, domain, start_url, final_url, status, pages_scanned, brand_voice, brand_narrative, services,
		colors, fonts, style_notes, content_themes, important_context, ctas, pages, raw_excerpt, error,
		created_at, updated_at, completed_at
	)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?)
`).run(
	websiteContext.id,
	websiteContext.domain,
	websiteContext.start_url,
	websiteContext.final_url,
	websiteContext.status,
	websiteContext.pages_scanned,
	websiteContext.brand_voice,
	websiteContext.brand_narrative,
	websiteContext.services,
	json(websiteContext.colors),
	json(websiteContext.fonts),
	websiteContext.style_notes,
	websiteContext.content_themes,
	websiteContext.important_context,
	json(websiteContext.ctas),
	json(websiteContext.pages),
	websiteContext.raw_excerpt,
	websiteContext.error,
	nowSql(),
);

for (const persona of personas) {
	const columns = Object.keys(persona);
	db.prepare(`
		INSERT INTO personas (id, ${columns.filter((column) => column !== "id").join(", ")}, created_at, updated_at)
		VALUES (?, ${columns.filter((column) => column !== "id").map(() => "?").join(", ")}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(persona.id, ...columns.filter((column) => column !== "id").map((column) => persona[column]));
}

db.prepare("INSERT INTO seo_content_maps (id, title, payload, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)").run(
	randomUUID(),
	"BedlampDM SEO Content Map",
	json(seoPayload),
);

db.prepare(`
	INSERT INTO research_jobs (
		id, title, status, progress, stage, profile_snapshot, payload, brief, method, error,
		created_at, updated_at, completed_at
	)
	VALUES (?, ?, 'complete', 100, 'Research brief ready', ?, ?, ?, 'manual_baseline', '',
		CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
`).run(
	"bedlampdm-baseline-research",
	"BedlampDM baseline research brief",
	json(businessProfile),
	json({
		job_id: "bedlampdm-baseline-research",
		profile: businessProfile,
		context_quality: { score: 100, level: "Launch-ready", sections: [], strengths: [], gaps: [] },
		context_version: { label: businessProfile.context_version_label, hash: "manual-bedlampdm-baseline" },
		lead_criteria: {
			segments: businessProfile.target_segments.split("\n"),
			territories: businessProfile.lead_search_territories.split("\n"),
			channels: businessProfile.lead_source_channels.split("\n"),
			taxonomy: businessProfile.lead_signal_taxonomy.split("\n"),
			triggers: businessProfile.buying_triggers.split("\n"),
			qualification_rules: businessProfile.qualification_rules.split("\n"),
			disqualification_rules: businessProfile.disqualification_rules.split("\n"),
		},
		files: [],
		competitors: [],
		search_queries: [
			"custom WordPress development South Africa",
			"shared inbox software for small business",
			"WordPress security maintenance agency",
			"business automation consultant South Africa",
		],
		created_at: new Date().toISOString(),
	}),
	json(researchBrief),
);

for (const source of newsSources) {
	db.prepare(`
		INSERT INTO news_sources (id, label, url, source_type, notes, enabled, last_scanned_at, last_status, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, 1, '', 'Ready for BedlampDM industry scan', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(source.id, source.label, source.url, source.source_type, source.notes);
}

try {
	db.prepare("DELETE FROM website_connections").run();
	db.prepare(`
		INSERT INTO website_connections (
			id, site_label, site_url, platform, api_base_url, username, auth_type, credential_name,
			application_password, status, can_publish_posts, can_publish_pages, notes, last_verified_at,
			last_verified_message, created_at, updated_at
		)
		VALUES (?, ?, ?, 'wordpress', ?, '', 'wordpress_application_password', '', '', 'needs_login', 1, 0, ?, '', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		"bedlampdm-wordpress",
		"BedlampDM WordPress",
		"https://bedlampdm.com",
		"https://bedlampdm.com/wp-json",
		"Add a BedlampDM WordPress application password here before publishing real posts.",
		"Connection reset for BedlampDM. Awaiting WordPress username and application password.",
	);
} catch {
	// Connection setup is optional on older database snapshots.
}

try {
	db.prepare(`
		INSERT INTO ai_context_settings (id, business_context, website_context, research_brief, fresh_news, personas, updated_at)
		VALUES ('default', 1, 1, 1, 1, 1, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			business_context = 1,
			website_context = 1,
			research_brief = 1,
			fresh_news = 1,
			personas = 1,
			updated_at = CURRENT_TIMESTAMP
	`).run();
} catch {
	// Fresh installs may not have this table until the page is opened.
}

db.exec("PRAGMA wal_checkpoint(FULL);");
db.close();

console.log(`BedlampDM context installed.${dbBackup ? ` Backup: ${dbBackup}` : ""}`);
