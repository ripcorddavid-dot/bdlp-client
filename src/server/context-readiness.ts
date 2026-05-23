import { contextQualityReport } from "../data/bdlp";
import { getBusinessProfile } from "./business-profile-db";
import { getFreshNewsItems, getLatestNewsScanRun } from "./news-db";
import { getPersonas } from "./persona-db";
import { getLatestResearchJob } from "./research-db";
import { getLatestWebsiteContext, getWebsiteContextScans } from "./website-context-db";

export type AiContextStepKey = "business" | "research" | "news" | "personas" | "website";

export type AiContextStep = {
	key: AiContextStepKey;
	label: string;
	href: string;
	score: number;
	status: "complete" | "partial" | "missing";
	detail: string;
	action: string;
};

export type AiContextReadiness = {
	score: number;
	minimum_score: number;
	ready: boolean;
	steps: AiContextStep[];
	blocking_steps: AiContextStep[];
	message: string;
};

const minimumScore = 80;
const minimumStepScore = 50;

function stepStatus(score: number): AiContextStep["status"] {
	if (score >= 80) return "complete";
	if (score >= minimumStepScore) return "partial";
	return "missing";
}

function clampScore(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

function buildStep(input: Omit<AiContextStep, "status">): AiContextStep {
	const score = clampScore(input.score);
	return {
		...input,
		score,
		status: stepStatus(score),
	};
}

export function getAiContextReadiness(): AiContextReadiness {
	const profile = getBusinessProfile();
	const quality = contextQualityReport(profile);
	const latestResearch = getLatestResearchJob();
	const newsScan = getLatestNewsScanRun();
	const freshNews = getFreshNewsItems(12);
	const realNewsCount = freshNews.filter((item) => item.source !== "local research fallback").length;
	const personas = getPersonas();
	const websiteContext = getLatestWebsiteContext();
	const latestWebsiteAttempt = getWebsiteContextScans(1)[0] || null;
	const researchScore = !latestResearch
		? 0
		: latestResearch.status === "complete"
			? 100
			: latestResearch.status === "failed"
				? 20
				: 40;

	const steps: AiContextStep[] = [
		buildStep({
			key: "business",
			label: "Business Context",
			href: "/business-overview/",
			score: quality.score,
			detail: `${quality.score}% ${quality.level}. ${quality.gaps[0] || "Core business fields are ready."}`,
			action: "Complete the five Business Context tabs.",
		}),
		buildStep({
			key: "research",
			label: "Business Info Scraper",
			href: "/business-info-scraper/",
			score: researchScore,
			detail: latestResearch
				? `${latestResearch.status} research job with ${latestResearch.brief?.sections ? Object.keys(latestResearch.brief.sections).length : 0} saved section(s).`
				: "No saved research brief yet.",
			action: "Run the scraper and save a complete research brief.",
		}),
		buildStep({
			key: "news",
			label: "Industry News",
			href: "/industry-news/",
			score: newsScan?.status === "complete" && freshNews.length > 0 ? (realNewsCount > 0 ? 100 : 75) : newsScan ? 40 : 0,
			detail: newsScan
				? `${newsScan.status} scan with ${freshNews.length} saved signal(s)${realNewsCount > 0 ? `, ${realNewsCount} from preferred/env sources.` : "."}`
				: "No news scan has been run yet.",
			action: "Add preferred sources if available, then run the news scan.",
		}),
		buildStep({
			key: "personas",
			label: "Persona Builder",
			href: "/persona-builder/",
			score: personas.length > 0 ? 100 : 0,
			detail: personas.length > 0 ? `${personas.length} saved persona profile(s).` : "No saved persona profile yet.",
			action: "Save at least one persona from the context-driven draft.",
		}),
		buildStep({
			key: "website",
			label: "Website Context",
			href: "/persona-builder/website-context/",
			score: websiteContext ? 100 : latestWebsiteAttempt ? 40 : 0,
			detail: websiteContext
				? `${websiteContext.domain} scanned with ${websiteContext.pages_scanned} page(s).`
				: latestWebsiteAttempt
					? `${latestWebsiteAttempt.status} website scan attempt.`
					: "No saved website context scan yet.",
			action: "Run the Website Context scan and review/apply useful findings.",
		}),
	];

	const score = clampScore(steps.reduce((total, step) => total + step.score, 0) / steps.length);
	const blockingSteps = steps.filter((step) => step.score < minimumStepScore);
	const ready = score >= minimumScore && blockingSteps.length === 0;

	return {
		score,
		minimum_score: minimumScore,
		ready,
		steps,
		blocking_steps: blockingSteps,
		message: ready
			? "AI Context Profile is ready for content generation."
			: `AI Context Profile must be at least ${minimumScore}% complete, with every context source started, before generating content or templates.`,
	};
}

export function contextGateResponse(readiness = getAiContextReadiness()): Response | null {
	if (readiness.ready) return null;
	return Response.json(
		{
			ok: false,
			message: readiness.message,
			readiness,
		},
		{ status: 403 },
	);
}
