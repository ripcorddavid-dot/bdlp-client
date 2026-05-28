import { getAutomationRecipeRuns } from "./automation-recipes";
import { getCalendarItems, type ContentCalendarItem, type ContentChannel, type ContentStatus } from "./content-calendar-db";
import { getLeadFunnels } from "./funnel-builder";
import { getRepurposedAssets, getRepurposingRuns } from "./repurposing-engine";
import { parseSourceReferences } from "./source-reference-utils";

export type GeneratedPackageType = "campaign" | "funnel" | "repurposing" | "automation" | "manual";

export type GeneratedWorkItemLink = {
	id: string;
	title: string;
	channel: string;
	status: string;
	scheduled_at: string;
	href: string;
};

export type GeneratedWorkPackage = {
	id: string;
	title: string;
	package_type: GeneratedPackageType;
	source_type: string;
	created_at: string;
	updated_at: string;
	channels: string[];
	channel_summary: string;
	item_count: number;
	review_count: number;
	approved_count: number;
	scheduled_count: number;
	published_count: number;
	failed_count: number;
	source_reference_count: number;
	source_summary: string;
	summary: string;
	items: GeneratedWorkItemLink[];
};

export type GeneratedWorkLibrary = {
	packages: GeneratedWorkPackage[];
	items: ContentCalendarItem[];
	counts: {
		packages: number;
		items: number;
		review: number;
		approved: number;
		scheduled: number;
		published: number;
		failed: number;
	};
};

function safeJsonArray(value: unknown): string[] {
	try {
		const parsed = JSON.parse(String(value || "[]"));
		return Array.isArray(parsed) ? parsed.map((item) => String(item || "")).filter(Boolean) : [];
	} catch {
		return [];
	}
}

function safeJsonObject(value: unknown): Record<string, unknown> {
	try {
		const parsed = JSON.parse(String(value || "{}"));
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
	} catch {
		return {};
	}
}

function uniqueStrings(values: unknown[]): string[] {
	return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function itemHref(item: ContentCalendarItem): string {
	return item.channel === "newsletter"
		? `/newsletter-builder/?draft=${encodeURIComponent(item.id)}`
		: `/content-calendar/?item=${encodeURIComponent(item.id)}`;
}

function packageItems(items: ContentCalendarItem[]): GeneratedWorkItemLink[] {
	return items.map((item) => ({
		id: item.id,
		title: item.title,
		channel: item.channel,
		status: item.status,
		scheduled_at: item.scheduled_at,
		href: itemHref(item),
	}));
}

function sourceCountForItems(items: ContentCalendarItem[]): number {
	const urls = new Set<string>();
	for (const item of items) {
		for (const source of parseSourceReferences(item.source_reference_data || item.source_references || "")) {
			urls.add(source.url.toLowerCase());
		}
	}
	return urls.size;
}

function statusCount(items: ContentCalendarItem[], status: ContentStatus): number {
	return items.filter((item) => item.status === status).length;
}

function packageFromItems(input: {
	id: string;
	title: string;
	package_type: GeneratedPackageType;
	source_type: string;
	summary: string;
	items: ContentCalendarItem[];
	created_at?: string;
	updated_at?: string;
	source_reference_count?: number;
}): GeneratedWorkPackage {
	const channels = uniqueStrings(input.items.map((item) => item.channel));
	const sourceReferenceCount = input.source_reference_count ?? sourceCountForItems(input.items);
	return {
		id: input.id,
		title: input.title,
		package_type: input.package_type,
		source_type: input.source_type,
		created_at: input.created_at || input.items.map((item) => item.created_at).sort()[0] || "",
		updated_at: input.updated_at || input.items.map((item) => item.updated_at).sort().at(-1) || "",
		channels,
		channel_summary: channels.length ? channels.join(", ") : "assets only",
		item_count: input.items.length,
		review_count: statusCount(input.items, "review") + statusCount(input.items, "draft"),
		approved_count: statusCount(input.items, "approved"),
		scheduled_count: input.items.filter((item) => Boolean(item.scheduled_at)).length,
		published_count: statusCount(input.items, "published"),
		failed_count: statusCount(input.items, "failed"),
		source_reference_count: sourceReferenceCount,
		source_summary: sourceReferenceCount === 0 ? "No public sources attached" : `${sourceReferenceCount} source${sourceReferenceCount === 1 ? "" : "s"}`,
		summary: input.summary,
		items: packageItems(input.items),
	};
}

function groupCampaignPackages(items: ContentCalendarItem[]): GeneratedWorkPackage[] {
	const groups = new Map<string, ContentCalendarItem[]>();
	for (const item of items) {
		if (!item.campaign || item.ai_model !== "astro:campaign-builder") continue;
		const current = groups.get(item.campaign) || [];
		current.push(item);
		groups.set(item.campaign, current);
	}
	return [...groups.entries()].map(([campaign, group]) => packageFromItems({
		id: `campaign:${campaign}`,
		title: campaign,
		package_type: "campaign",
		source_type: "Campaign Builder",
		summary: `Campaign package with ${group.length} saved item${group.length === 1 ? "" : "s"}.`,
		items: group,
	}));
}

function groupManualPackages(items: ContentCalendarItem[]): GeneratedWorkPackage[] {
	const manual = items.filter((item) => !item.campaign && ["astro:content-calendar", "astro:manual-newsletter-builder"].includes(item.ai_model));
	if (!manual.length) return [];
	return [packageFromItems({
		id: "manual:single-posts",
		title: "Manual single posts",
		package_type: "manual",
		source_type: "Manual composer",
		summary: `${manual.length} manually created item${manual.length === 1 ? "" : "s"} not attached to a generated package.`,
		items: manual,
	})];
}

function funnelPackages(items: ContentCalendarItem[]): GeneratedWorkPackage[] {
	const allFunnels = getLeadFunnels(60);
	return allFunnels.map((funnel) => {
		const ids = new Set(Object.values(safeJsonObject(funnel.item_ids_json)).flatMap((value) => Array.isArray(value) ? value : [value]).map(String));
		const packageItemList = items.filter((item) => ids.has(item.id));
		return packageFromItems({
			id: `funnel:${funnel.id}`,
			title: funnel.title,
			package_type: "funnel",
			source_type: "Lead Funnel Builder",
			created_at: funnel.created_at,
			updated_at: funnel.updated_at,
			summary: funnel.summary,
			items: packageItemList,
		});
	});
}

function repurposingPackages(items: ContentCalendarItem[]): GeneratedWorkPackage[] {
	const assets = getRepurposedAssets(500);
	return getRepurposingRuns(60).map((run) => {
		const ids = new Set(safeJsonArray(run.item_ids_json));
		const packageItemList = items.filter((item) => ids.has(item.id));
		const assetIds = new Set(safeJsonArray(run.asset_ids_json));
		const assetChannels = assets.filter((asset) => assetIds.has(asset.id)).map((asset) => asset.channel);
		const packageChannels = uniqueStrings([...packageItemList.map((item) => item.channel), ...assetChannels]);
		const sourceReferenceCount = run.source_url ? 1 : sourceCountForItems(packageItemList);
		return {
			...packageFromItems({
				id: `repurposing:${run.id}`,
				title: run.source_title,
				package_type: "repurposing",
				source_type: `${run.source_type} repurposing`,
				created_at: run.created_at,
				updated_at: run.updated_at,
				summary: run.summary,
				items: packageItemList,
				source_reference_count: sourceReferenceCount,
			}),
			channels: packageChannels,
			channel_summary: packageChannels.length ? packageChannels.join(", ") : "assets only",
			item_count: packageItemList.length + assetIds.size - ids.size,
		};
	});
}

function automationPackages(items: ContentCalendarItem[]): GeneratedWorkPackage[] {
	return getAutomationRecipeRuns(60).map((run) => {
		const ids = new Set(safeJsonArray(run.item_ids_json));
		const packageItemList = items.filter((item) => ids.has(item.id));
		return packageFromItems({
			id: `automation:${run.id}`,
			title: run.recipe_title,
			package_type: "automation",
			source_type: "Automation Recipes",
			created_at: run.created_at,
			updated_at: run.updated_at,
			summary: run.summary,
			items: packageItemList,
		});
	});
}

export function getGeneratedWorkLibrary(): GeneratedWorkLibrary {
	const items = getCalendarItems(500);
	const packages = [
		...automationPackages(items),
		...funnelPackages(items),
		...repurposingPackages(items),
		...groupCampaignPackages(items),
		...groupManualPackages(items),
	].sort((left, right) => (right.updated_at || right.created_at).localeCompare(left.updated_at || left.created_at));

	return {
		packages,
		items,
		counts: {
			packages: packages.length,
			items: items.length,
			review: items.filter((item) => item.status === "review" || item.status === "draft").length,
			approved: items.filter((item) => item.status === "approved").length,
			scheduled: items.filter((item) => Boolean(item.scheduled_at)).length,
			published: items.filter((item) => item.status === "published").length,
			failed: items.filter((item) => item.status === "failed").length,
		},
	};
}
