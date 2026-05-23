import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("data/bdlp.sqlite");

function oneLine(value, limit = 180) {
	return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function escapeHtml(value) {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function textToPoints(value) {
	return String(value || "")
		.split(/\r?\n+/)
		.map((item) => item.trim().replace(/^[-*]\s+/, ""))
		.filter(Boolean);
}

function slugify(value) {
	return oneLine(value, 120)
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 78) || "blog-draft";
}

function titleCaseSmart(value) {
	return oneLine(value, 120)
		.toLowerCase()
		.replace(/\b(wordpress|seo|ux|ui|cta|faq|ai)\b/g, (match) => {
			if (match === "wordpress") return "WordPress";
			return match.toUpperCase();
		})
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/\b(And|For|With|To|Of|A|The)\b/g, (word) => word.toLowerCase());
}

function cleanTopic(value, fallback) {
	const clean = oneLine(value, 160)
		.replace(/\([^)]*\)/g, "")
		.replace(/\b(best|hire|services?|service|consultants?|specialists?|agency|company)\b/gi, " ")
		.replace(/\bSouth Africa\b/gi, " ")
		.replace(/\bfor\s+south african businesses\b/gi, "for businesses")
		.replace(/\bfor\s+small businesses\b/gi, "for small businesses")
		.replace(/\bfor\s+south african startups\b/gi, "for startups")
		.replace(/\s+/g, " ")
		.trim();
	return titleCaseSmart(clean || fallback);
}

function articleTitle(topic, index) {
	const templates = [
		"Website Builds: What South African Startups Should Check First",
		"How to Make a New Website Feel Trustworthy Before the First Enquiry",
		"A Practical Guide to WordPress Website Planning for Small Businesses",
		"Website Redesign: What to Fix Before You Rebuild",
		"How to Choose a WordPress and UX/UI Partner in South Africa",
		"What to Fix Before Investing in a New WordPress Website",
		"A Simple Website Checklist for Better Enquiries",
		"How Custom WordPress Websites Can Support Better Enquiries",
		"Why UX/UI Matters Before You Spend More on Website Traffic",
		"How Local SEO and Website Clarity Work Together",
		"What a First Business Website Needs to Prove",
		"How to Turn a Portfolio Website Into a Better Enquiry Path",
	];
	return oneLine(templates[index % templates.length], 110);
}

function latestProfile() {
	return db.prepare("SELECT * FROM business_profiles ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT 1").get() || {};
}

function latestSeoKeywords() {
	const row = db.prepare("SELECT payload FROM seo_content_maps ORDER BY datetime(created_at) DESC, rowid DESC LIMIT 1").get();
	if (!row?.payload) return [];
	try {
		const payload = JSON.parse(row.payload);
		return Array.isArray(payload.keywords) ? payload.keywords : [];
	} catch {
		return [];
	}
}

function buildBlogHtml({ title, topic, profile, index }) {
	const business = profile.business_name || "BedlampDM";
	const audience = textToPoints(profile.target_segments)[0] || profile.ideal_customer_profile || "South African businesses";
	const offer = textToPoints(profile.offer_summary)[0] || profile.offer_summary || "custom WordPress website and UX/UI work";
	const proof = textToPoints(profile.proof_assets)[0] || textToPoints(profile.differentiation)[0] || "clear process, portfolio examples, and practical project guidance";
	const color = /^#[0-9a-f]{6}$/i.test(profile.brand_primary) ? profile.brand_primary : "#179a55";
	const intro = `${topic} is not only a design decision. For ${audience}, it is often the first trust test a potential customer sees before they enquire, compare options, or decide to move on.`;
	const sections = [
		`<p class="eyebrow">${escapeHtml(business)}</p>`,
		`<h1>${escapeHtml(title)}</h1>`,
		`<p>${escapeHtml(intro)}</p>`,
		`<p>A useful website article should help the reader make a better decision. It should explain the problem in plain language, show what good looks like, and make the next step feel specific rather than vague.</p>`,
		`<h2>Why this matters before the first enquiry</h2>`,
		`<p>Many buyers do not contact a business because the website has more words. They contact when the message feels relevant, the process feels clear, and the proof reduces doubt.</p>`,
		`<p>For ${escapeHtml(business)}, the stronger angle is practical: connect ${escapeHtml(topic.toLowerCase())} to a clearer visitor journey, better service explanation, and a lower-friction path to enquiry.</p>`,
		`<h2>What a buyer is really trying to understand</h2>`,
		`<p>The reader usually wants to know whether the business understands their situation, whether the solution fits their stage, and whether the process will be manageable.</p>`,
		`<ul><li>What problem will this solve?</li><li>What does the process look like?</li><li>What proof can I inspect?</li><li>What is the smallest sensible next step?</li></ul>`,
		`<h2>What to improve on the page</h2>`,
		`<p>Start with the parts that reduce uncertainty. A clear headline, plain service explanation, relevant portfolio evidence, and a direct call to action usually matter more than decorative copy.</p>`,
		`<p>The offer should stay grounded in what the business can prove: ${escapeHtml(offer)}.</p>`,
		`<h2>Proof that makes the article stronger</h2>`,
		`<p>Use real proof wherever possible. For this business, the strongest available proof direction is: ${escapeHtml(proof)}.</p>`,
		`<p>Avoid fake metrics, invented testimonials, vague awards, or claims that sound bigger than the evidence. Clear, modest proof is more useful than inflated language.</p>`,
		`<h2>A practical checklist</h2>`,
		`<ul><li>Can a visitor understand the offer in ten seconds?</li><li>Does the page explain who the service is for?</li><li>Are portfolio examples or process details easy to find?</li><li>Is the CTA specific, such as booking a review or requesting an audit?</li></ul>`,
		`<h2>Next step</h2>`,
		`<p>Review the current website or article from the buyer's point of view. Mark every place where the reader has to guess. Those gaps become the first improvements to make before investing in more traffic or more content.</p>`,
		`<section class="cta"><strong>Need a clearer website path?</strong><p>Start with a focused review of the current website, message, and enquiry flow before committing to a larger rebuild.</p></section>`,
	];
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} | ${escapeHtml(business)}</title><meta name="description" content="${escapeHtml(`A practical guide to ${topic.toLowerCase()} with checks for clarity, proof, and a lower-risk next step.`)}"><style>body{margin:0;padding:28px;background:#f5f7f6;color:#17262b}.blog{max-width:820px;margin:0 auto;background:#fff;border:1px solid #dfe8e3;padding:42px;font-family:Arial,sans-serif;line-height:1.68}.eyebrow{margin:0 0 10px;color:${color};font-size:12px;font-weight:800;text-transform:uppercase}.blog h1{margin:0 0 18px;color:#18324a;font-size:40px;line-height:1.08}.blog h2{margin:34px 0 10px;color:#18324a;font-size:24px;line-height:1.22}.blog p,.blog li{font-size:17px}.blog p{margin:0 0 16px}.blog ul{padding-left:22px;margin:0 0 18px}.blog li{margin:8px 0}.cta{margin-top:30px;padding:18px;border-left:4px solid ${color};background:#f8fbfa}@media(max-width:720px){body{padding:0}.blog{border:0;padding:26px}.blog h1{font-size:31px}}</style></head><body><article class="blog">${sections.join("")}</article></body></html>`;
}

const profile = latestProfile();
const keywords = latestSeoKeywords()
	.filter((keyword) => String(keyword.content_type || "").toLowerCase().includes("blog"))
	.slice(0, 40);
const drafts = db.prepare(`
	SELECT id, title, status, published_url
	FROM blog_drafts
	WHERE published_url = ''
		AND status IN ('draft', 'review', 'approved', 'failed', 'published')
	ORDER BY datetime(scheduled_at) ASC, rowid ASC
`).all();

const update = db.prepare(`
	UPDATE blog_drafts
	SET title = ?,
		body = ?,
		seo_title = ?,
		meta_description = ?,
		slug = ?,
		natural_keywords = ?,
		image_prompt = ?,
		excerpt = ?,
		approval_warnings = ?,
		publish_readiness_score = ?,
		updated_at = CURRENT_TIMESTAMP
	WHERE id = ?
`);

let repaired = 0;
for (const [index, draft] of drafts.entries()) {
	const keyword = keywords[index % Math.max(1, keywords.length)];
	const topic = cleanTopic(keyword?.phrase || keyword?.recommended_title || profile.industry || draft.title, profile.industry || "website clarity");
	const title = articleTitle(topic, index);
	const body = buildBlogHtml({ title, topic, profile, index });
	const meta = oneLine(`A practical guide to ${topic.toLowerCase()} with checks for clarity, proof, and a lower-risk next step.`, 155);
	const excerpt = oneLine(`${topic} is not only a design decision. It is a trust and enquiry decision that should help buyers understand the next step.`, 220);
	const keywordsText = [topic, profile.industry, profile.target_region, keyword?.phrase].filter(Boolean).join(", ");
	const imagePrompt = `Create a clean editorial blog cover for ${profile.business_name || "the business"} about ${topic}. Show a realistic website planning or design review scene for South African businesses, calm professional mood, clear negative space, no readable text, no logos, no UI panels, no fake charts, normal hands and faces.`;
	update.run(title, body, oneLine(`${title} | ${profile.business_name || "Blog"}`, 68), meta, slugify(title), keywordsText, imagePrompt, excerpt, "Review the proof examples and CTA before publishing.", 82, draft.id);
	repaired += 1;
}

console.log(JSON.stringify({ repaired, skipped_published_posts: true }, null, 2));
