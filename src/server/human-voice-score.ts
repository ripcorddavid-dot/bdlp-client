import type { ContentChannel } from "./content-calendar-db";

export type HumanVoiceReport = {
	score: number;
	warnings: string[];
	filler_hits: string[];
	long_sentence_count: number;
	vague_claim_count: number;
	polished_phrase_count: number;
	summary: string;
};

export type ContentQualityGateReport = {
	score: number;
	warnings: string[];
	blockers: string[];
	human_voice: HumanVoiceReport;
	summary: string;
};

const fillerPhrases = [
	"elevate",
	"leverage",
	"seamless",
	"seamlessly",
	"invaluable",
	"cultivate",
	"fluff",
	"in today's world",
	"in today's digital landscape",
	"in the digital age",
	"game changer",
	"game-changing",
	"secret weapon",
	"here's the thing",
	"unlock",
	"unlock your potential",
	"unlock the power",
	"transform your",
	"take your business to the next level",
	"next level",
	"ever-evolving",
	"cutting-edge",
	"revolutionize",
	"revolutionary",
	"robust solution",
	"robust platform",
	"tailored solutions",
	"tailored solution",
	"turnkey solution",
	"synergy",
	"dynamic",
	"holistic",
];

const vagueClaimPhrases = [
	"best-in-class",
	"world-class",
	"industry-leading",
	"proven results",
	"trusted partner",
	"high-quality",
	"results-driven",
	"innovative",
	"comprehensive",
	"state-of-the-art",
	"next-level",
	"unmatched",
	"supercharge",
	"premium",
	"exceptional",
	"powerful",
	"scalable",
	"robust",
	"customer-centric",
	"data-driven",
	"bespoke",
	"leading provider",
];

const polishedPhrases = [
	"designed to help you",
	"empower your business",
	"empower teams",
	"drive growth",
	"accelerate growth",
	"maximize efficiency",
	"optimize performance",
	"streamline your workflow",
	"streamline operations",
	"crafted to deliver",
	"at scale",
	"move the needle",
	"future-proof",
	"elevate your brand",
	"transform your business",
	"seamlessly integrate",
	"tailored to your needs",
	"meet your unique needs",
	"stand out from the competition",
];

function textFromHtml(value: unknown): string {
	return String(value || "")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function normalize(value: string): string {
	return value
		.replace(/[’‘]/g, "'")
		.replace(/[“”]/g, '"')
		.toLowerCase();
}

function phrasePattern(phrase: string): RegExp {
	const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\ /g, "\\s+");
	return new RegExp(`(^|\\b)${escaped}(\\b|$)`, "gi");
}

function phraseHits(text: string, phrases: string[]): string[] {
	const hits: string[] = [];
	for (const phrase of phrases) {
		const matches = text.match(phrasePattern(phrase));
		if (!matches) continue;
		for (let index = 0; index < matches.length; index += 1) hits.push(phrase);
	}
	return hits;
}

function sentenceWordCount(sentence: string): number {
	return sentence.split(/\s+/).filter((word) => /[a-z0-9]/i.test(word)).length;
}

function longSentenceCount(text: string, channel: ContentChannel): number {
	const limit = channel === "x" ? 24 : channel === "threads" ? 28 : 34;
	const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
	return sentences.filter((sentence) => sentenceWordCount(sentence) > limit).length;
}

function paragraphWordCounts(text: string): number[] {
	return textFromHtml(text)
		.split(/\n{2,}|(?<=\.)\s+(?=[A-Z])/)
		.map((paragraph) => sentenceWordCount(paragraph))
		.filter((count) => count > 0);
}

function hasSpecificProof(text: string): boolean {
	return /\b(source|study|research|survey|report|case|example|because|for instance|according to|data|tested|measured|client|proof|evidence)\b/i.test(text)
		|| /https?:\/\//i.test(text)
		|| /\b\d+[%x]?\b/.test(text);
}

function hasClearCta(text: string): boolean {
	return /\b(book|reply|call|contact|schedule|download|read|compare|check|review|ask|send|share|forward|visit|start)\b/i.test(text)
		|| /<a\b/i.test(text);
}

function hasHumanEntertainmentSignal(text: string): boolean {
	return /\b(you|your|we|us|real|small|moment|story|example|mistake|surprise|awkward|useful|honest|plain|specific|picture|imagine)\b/i.test(text);
}

function weakHook(title: string, body: string): boolean {
	const opening = textFromHtml(`${title}. ${body}`).split(/(?<=[.!?])\s+/)[0] || "";
	if (opening.length < 24) return true;
	return /\b(update|newsletter|welcome|introduction|learn more|important information|in today's|this article|this post)\b/i.test(opening)
		&& !/\bwhy|how|what|when|cost|risk|proof|mistake|before|after|specific|real\b/i.test(opening);
}

export function scoreContentQuality(input: { title?: unknown; body?: unknown; channel: ContentChannel }): ContentQualityGateReport {
	const title = String(input.title || "");
	const body = String(input.body || "");
	const text = textFromHtml(`${title}. ${body}`);
	const human = scoreHumanVoice(input);
	const warnings: string[] = [...human.warnings];
	const blockers: string[] = [];
	let score = human.score;
	const paragraphs = paragraphWordCounts(body);
	const overlongParagraphs = paragraphs.filter((count) => count > (input.channel === "newsletter" || input.channel === "blog" ? 120 : 55)).length;

	if (weakHook(title, body)) {
		score -= 12;
		warnings.push("Weak hook: open with a more specific tension, question, or useful surprise.");
	}
	if (!hasSpecificProof(text)) {
		score -= 16;
		warnings.push("Missing proof: add a concrete example, source, number, or grounded reason.");
	}
	if (!hasClearCta(body)) {
		score -= 10;
		warnings.push("CTA is unclear: give the reader one obvious next action.");
	}
	if (!hasHumanEntertainmentSignal(text)) {
		score -= 10;
		warnings.push("Human entertainment pass: add a more concrete human moment or memorable line.");
	}
	if (overlongParagraphs > 0) {
		score -= Math.min(18, overlongParagraphs * 6);
		warnings.push(`${overlongParagraphs} section${overlongParagraphs === 1 ? "" : "s"} are too dense for easy reading.`);
	}

	const finalScore = Math.max(0, Math.min(100, score));
	if (finalScore < 70) blockers.push("Quality gate below 70/100. Keep this in review until the hook, proof, CTA, and human specificity are improved.");
	if (human.score < 65) blockers.push("Human voice score below 65/100. Reduce generic or over-polished wording before approval.");

	const summary = blockers.length
		? `Quality gate ${finalScore}/100. ${blockers[0]}`
		: warnings.length
			? `Quality gate ${finalScore}/100. ${warnings[0]}`
			: `Quality gate ${finalScore}/100. The draft is specific enough for human review.`;

	return {
		score: finalScore,
		warnings: [...new Set(warnings)],
		blockers,
		human_voice: human,
		summary,
	};
}

export function scoreHumanVoice(input: { title?: unknown; body?: unknown; channel: ContentChannel }): HumanVoiceReport {
	const text = textFromHtml(`${input.title || ""}. ${input.body || ""}`);
	const normalized = normalize(text);
	const fillerHits = phraseHits(normalized, fillerPhrases);
	const vagueHits = phraseHits(normalized, vagueClaimPhrases);
	const polishedHits = phraseHits(normalized, polishedPhrases);
	const longSentences = longSentenceCount(text, input.channel);

	const fillerPenalty = Math.min(32, fillerHits.length * 8);
	const longSentencePenalty = Math.min(25, longSentences * 5);
	const vaguePenalty = Math.min(28, vagueHits.length * 7);
	const polishedPenalty = Math.min(24, polishedHits.length * 6);
	const score = Math.max(0, Math.min(100, 100 - fillerPenalty - longSentencePenalty - vaguePenalty - polishedPenalty));

	const warnings: string[] = [];
	if (fillerHits.length > 0) warnings.push(`This sounds too generic: ${fillerHits.length} filler phrase${fillerHits.length === 1 ? "" : "s"} found.`);
	if (longSentences > 0) warnings.push(`Too many long sentences: ${longSentences} sentence${longSentences === 1 ? "" : "s"} need tightening.`);
	if (vagueHits.length > 0) warnings.push(`Vague claim risk: ${vagueHits.length} polished claim${vagueHits.length === 1 ? "" : "s"} need proof or plainer wording.`);
	if (polishedHits.length > 0) warnings.push(`Over-polished wording: ${polishedHits.length} phrase${polishedHits.length === 1 ? "" : "s"} feel more corporate than conversational.`);

	const summary = warnings.length
		? `Human voice score ${score}/100. ${warnings[0]}`
		: `Human voice score ${score}/100. The draft avoids obvious AI-tell phrases and keeps the wording fairly natural.`;

	return {
		score,
		warnings,
		filler_hits: [...fillerHits, ...vagueHits, ...polishedHits],
		long_sentence_count: longSentences,
		vague_claim_count: vagueHits.length,
		polished_phrase_count: polishedHits.length,
		summary,
	};
}
