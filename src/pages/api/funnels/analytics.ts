import type { APIRoute } from "astro";
import {
	getAnalyticsRecommendation,
	getFunnelAnalytics,
	saveFunnelAnalytics,
	type FunnelAnalyticsInput,
} from "../../../server/funnel-builder";

export const prerender = false;

export const GET: APIRoute = async () => {
	return Response.json({
		ok: true,
		analytics: getFunnelAnalytics(50),
		recommendation: getAnalyticsRecommendation(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as FunnelAnalyticsInput;
		const record = saveFunnelAnalytics(payload);
		return Response.json({
			ok: true,
			record,
			analytics: getFunnelAnalytics(50),
			recommendation: getAnalyticsRecommendation(),
			message: "Analytics signal saved.",
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Analytics signal could not be saved.",
			},
			{ status: 400 },
		);
	}
};
