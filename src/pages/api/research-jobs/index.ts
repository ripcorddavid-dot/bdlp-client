import type { APIRoute } from "astro";
import {
	createResearchJob,
	getLatestResearchJob,
	type ResearchJob,
} from "../../../server/research-db";
import type { BusinessProfile } from "../../../data/bdlp";

export const prerender = false;

function jobPayload(job: ResearchJob) {
	return {
		ok: true,
		job,
	};
}

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		job: getLatestResearchJob(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const raw = (await request.json().catch(() => ({}))) as Partial<BusinessProfile>;
		const overrides: Partial<BusinessProfile> = {};

		if (typeof raw.known_competitors === "string") {
			overrides.known_competitors = raw.known_competitors;
		}

		const job = createResearchJob(overrides);
		return Response.json(jobPayload(job), { status: 201 });
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not create research job.",
			},
			{ status: 400 },
		);
	}
};
