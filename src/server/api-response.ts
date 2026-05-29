type JsonRecord = Record<string, unknown>;

export function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

export function jsonOk(body: JsonRecord, status = 200): Response {
	return Response.json({ ok: true, ...body }, { status });
}

export function jsonError(error: unknown, fallback: string, status = 400): Response {
	return Response.json(
		{
			ok: false,
			message: errorMessage(error, fallback),
		},
		{ status },
	);
}

export function jsonAccepted(body: JsonRecord): Response {
	return jsonOk({ accepted: true, ...body }, 202);
}
