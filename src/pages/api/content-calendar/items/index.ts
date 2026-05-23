import type { APIRoute } from "astro";
import { getCalendarItems, saveCalendarItem, type CalendarItemInput } from "../../../../server/content-calendar-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		items: getCalendarItems(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as CalendarItemInput;
		const item = saveCalendarItem(payload);

		return Response.json({
			ok: true,
			item,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not save calendar item.",
			},
			{ status: 400 },
		);
	}
};
