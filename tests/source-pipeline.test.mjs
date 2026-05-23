import test from "node:test";
import assert from "node:assert/strict";
import { checkSourceClaims } from "../src/server/source-claim-checker.ts";
import { parseSourceReferences, sourceReferenceDataJson } from "../src/server/source-reference-utils.ts";

const channels = ["blog", "newsletter", "linkedin", "x", "threads"];

test("source-based claims without public references stay in draft for every generated channel", () => {
	for (const channel of channels) {
		const result = checkSourceClaims({
			title: "Latest buyer behavior signal",
			channel,
			content_role: channel === "blog" ? "helpful" : "news",
			source_labels: ["Fresh News"],
			source_references: [],
			body: "The latest industry report says buyer demand rose 18% this month, so teams should change their offer timing.",
		});

		assert.equal(result.passed, false, channel);
		assert.equal(result.status, "needs_source", channel);
		assert.equal(result.recommended_status, "draft", channel);
		assert.equal(result.requires_public_source, true, channel);
		assert.equal(result.has_public_source, false, channel);
	}
});

test("source-based claims with public references pass for every generated channel", () => {
	for (const channel of channels) {
		const result = checkSourceClaims({
			title: "Latest buyer behavior signal",
			channel,
			content_role: "news",
			source_labels: ["Fresh News"],
			source_references: ["Buyer demand report | Article | News | Date 2026-05-20 - https://example.com/buyer-demand"],
			body: "The latest industry report says buyer demand rose 18% this month, so teams should check offer timing.",
		});

		assert.equal(result.passed, true, channel);
		assert.equal(result.status, "passed", channel);
		assert.equal(result.has_public_source, true, channel);
		assert.equal(result.public_urls[0], "https://example.com/buyer-demand", channel);
	}
});

test("source provenance records preserve source_type, source_title, source_url, source_date, and used_for", () => {
	const records = parseSourceReferences([
		{
			source_title: "Buyer demand report",
			source_url: "https://example.com/buyer-demand",
			source_type: "Article",
			source_date: "2026-05-20",
			used_for: "Buyer behavior / news-led social post",
		},
	]);

	assert.equal(records.length, 1);
	assert.equal(records[0].source_title, "Buyer demand report");
	assert.equal(records[0].source_url, "https://example.com/buyer-demand");
	assert.equal(records[0].source_type, "Article");
	assert.equal(records[0].source_date, "2026-05-20");
	assert.equal(records[0].used_for, "Buyer behavior / news-led social post");

	const json = sourceReferenceDataJson(records);
	assert.match(json, /"source_title":"Buyer demand report"/);
	assert.match(json, /"used_for":"Buyer behavior \/ news-led social post"/);
});
