import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { demoProfile } from "../data/bdlp";
import { countAdministrators, countUsers } from "./auth-db";
import { getPublisherConnections } from "./automation-db";
import { saveBusinessProfile } from "./business-profile-db";
import { generateCampaignPackage } from "./campaign-builder";
import { getServerEnv } from "./env";
import { getNewsletterSubscriberSummary, saveNewsletterSubscriber } from "./newsletter-subscriber-db";
import { getPersonas, savePersona } from "./persona-db";
import { getWebsiteConnections } from "./website-connection-db";

export type SetupWizardStep = {
	id: string;
	label: string;
	status: "ready" | "needs" | "optional";
	detail: string;
	href: string;
};

export type SetupWizardState = {
	ready: boolean;
	score: number;
	steps: SetupWizardStep[];
};

function latestBackupDetail(): string {
	const dir = getServerEnv("BDLP_BACKUP_DIR", "./data/backups");
	const abs = path.resolve(dir);
	if (!existsSync(abs)) return "No backup folder found yet.";
	const files = readdirSync(abs)
		.map((file) => ({ file, stat: statSync(path.join(abs, file)) }))
		.filter((entry) => entry.stat.isFile())
		.sort((left, right) => right.stat.mtimeMs - left.stat.mtimeMs);
	if (!files.length) return "No backup file found yet.";
	return `Latest backup: ${files[0].file}.`;
}

export function getSetupWizardState(): SetupWizardState {
	const users = countUsers();
	const admins = countAdministrators();
	const websiteReady = getWebsiteConnections(20).some((connection) => connection.platform === "wordpress" && ["ready", "verified"].includes(connection.status));
	const emailReady = getPublisherConnections(50).some((connection) => connection.channel === "email" && ["ready", "n8n_ready"].includes(connection.status));
	const subscriberSummary = getNewsletterSubscriberSummary();
	const personas = getPersonas();
	const n8nToken = Boolean(getServerEnv("BDLP_N8N_TOKEN"));
	const openAiKey = Boolean(getServerEnv("BDLP_OPENAI_API_KEY"));
	const steps: SetupWizardStep[] = [
		{ id: "admin", label: "Administrator account", status: users > 0 ? "ready" : "needs", detail: `${users} user(s), ${admins} admin(s).`, href: "/settings/" },
		{ id: "second-admin", label: "Second administrator", status: admins >= 2 ? "ready" : "needs", detail: admins >= 2 ? "Backup admin exists." : "Add a second administrator before resale use.", href: "/settings/" },
		{ id: "business", label: "Business profile", status: demoProfile.business_name ? "ready" : "needs", detail: "Business context fields power every AI prompt.", href: "/business-overview/" },
		{ id: "personas", label: "Personas", status: personas.length > 0 ? "ready" : "needs", detail: `${personas.length} persona(s) saved.`, href: "/persona-builder/" },
		{ id: "wordpress", label: "WordPress publishing", status: websiteReady ? "ready" : "needs", detail: websiteReady ? "Ready/verified WordPress connection found." : "Add a WordPress Application Password connection.", href: "/connections/website/" },
		{ id: "email", label: "Email sending", status: emailReady ? "ready" : "needs", detail: emailReady ? "SMTP publisher connection found." : "Add SMTP/IMAP credentials.", href: "/connections/email/" },
		{ id: "subscribers", label: "Subscribers", status: subscriberSummary.sendable > 0 ? "ready" : "needs", detail: `${subscriberSummary.sendable} sendable subscriber(s).`, href: "/connections/email/" },
		{ id: "n8n", label: "n8n automation token", status: n8nToken ? "ready" : "needs", detail: n8nToken ? "Token exists in environment." : "Set BDLP_N8N_TOKEN.", href: "/n8n-connections/" },
		{ id: "backup", label: "Backup folder", status: latestBackupDetail().startsWith("Latest") ? "ready" : "needs", detail: latestBackupDetail(), href: "/marketing-readiness/" },
		{ id: "openai-image", label: "GPT Image key", status: openAiKey ? "ready" : "optional", detail: openAiKey ? "OpenAI key present." : "Optional until GPT Image API is ready.", href: "/prompt-studio/" },
	];
	const required = steps.filter((step) => step.status !== "optional");
	const readyCount = required.filter((step) => step.status === "ready").length;
	return {
		ready: readyCount === required.length,
		score: Math.round((readyCount / Math.max(1, required.length)) * 100),
		steps,
	};
}

export function seedDemoMode(): { ok: true; message: string; created: Record<string, number> } {
	saveBusinessProfile(demoProfile);
	const existingPersonas = getPersonas();
	if (existingPersonas.length < 3) {
		savePersona({
			name: "Operations Owner",
			role: "Founder or operations lead",
			age_range: "30-55",
			location: demoProfile.target_region,
			company_context: "Service business with manual processes and website/automation needs.",
			bio: "Owns growth and delivery risk. Wants practical systems that reduce handoffs, missed follow-ups, and vague marketing.",
			goals: "Clearer workflow, better qualified leads, safer publishing, easier reporting.",
			pain_points: "Disconnected tools, unclear ownership, slow website changes, manual follow-up.",
			decision_factors: "Proof, security, maintainability, speed, practical next step.",
			avatar_tone: demoProfile.brand_primary,
		}, "new");
		savePersona({
			name: "Agency Partner",
			role: "Agency owner",
			age_range: "28-50",
			location: "South Africa",
			company_context: "Small agency needing dependable development and automation support.",
			bio: "Needs white-label capacity without reputation risk.",
			goals: "Ship client work faster, reduce technical bottlenecks, protect client trust.",
			pain_points: "Plugin bloat, unreliable freelancers, unclear scope, support pressure.",
			decision_factors: "Technical depth, communication, security, clean handoff.",
			avatar_tone: demoProfile.brand_secondary,
		}, "new");
	}
	saveNewsletterSubscriber({ email: "demo.owner@example.com", name: "Demo Owner", status: "active", tags: "demo", notes: "Seeded demo recipient." });
	saveNewsletterSubscriber({ email: "demo.agency@example.com", name: "Demo Agency", status: "active", tags: "demo", notes: "Seeded demo recipient." });
	const campaign = generateCampaignPackage({
		goal: "Show how AI marketing automation can turn one business context into approved, scheduled content.",
		offer: demoProfile.offer_summary,
		topic: "AI marketing automation for practical business systems",
		channels: ["blog", "newsletter", "linkedin", "x", "threads"],
		cta: "Book a short workflow review before buying another tool.",
		status: "review",
		start_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
	});
	return {
		ok: true,
		message: "Demo mode seeded business context, personas, subscribers, and one campaign package.",
		created: {
			campaign_items: campaign.items.length,
			subscribers: 2,
			personas: Math.max(0, 3 - existingPersonas.length),
		},
	};
}
