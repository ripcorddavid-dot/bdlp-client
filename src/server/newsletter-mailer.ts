import type { AuthUser } from "./auth-db";
import {
	getPublisherConnectionSecret,
	getPublisherConnections,
	type PublisherConnection,
} from "./automation-db";
import { getNewsletterDraft, updateNewsletterDraftStatus, type NewsletterDraft } from "./newsletter-db";
import {
	getActiveNewsletterSubscribers,
	recordNewsletterSendEvent,
	type NewsletterSubscriber,
} from "./newsletter-subscriber-db";
import { htmlToPlainText, sendSmtpMail } from "./smtp-mailer";

export type NewsletterDeliveryResult = {
	newsletter_id: string;
	subject: string;
	connection_id: string;
	recipient_count: number;
	sent: number;
	failed: number;
	failures: Array<{ email: string; message: string }>;
	message_ids: string[];
};

function readyEmailConnection(): PublisherConnection {
	const connection = getPublisherConnections(100).find((entry) => entry.channel === "email" && ["ready", "n8n_ready"].includes(entry.status));
	if (!connection) throw new Error("No ready email SMTP connection is saved.");
	if (!connection.smtp_host) throw new Error("The ready email connection is missing an SMTP host.");
	if (!connection.smtp_secret_present) throw new Error("The ready email connection is missing an SMTP app password.");
	if (!(connection.email_from_address || connection.login_identifier)) throw new Error("The ready email connection needs a sender email address.");
	return connection;
}

function cleanSubject(value: string): string {
	return String(value || "Newsletter").replace(/\s+/g, " ").trim().slice(0, 180) || "Newsletter";
}

function ensureDraft(id: string): NewsletterDraft {
	const draft = getNewsletterDraft(id);
	if (!draft) throw new Error("Newsletter draft not found.");
	return draft;
}

function emailFooter(recipient: { email: string; id?: string }, testMode: boolean): string {
	const note = testMode
		? "This is a test send. No subscriber list was used."
		: "You are receiving this because this address is active in the BDLP newsletter list.";
	const recipientText = recipient.email ? `Sent to ${recipient.email}.` : "";
	const preferenceText = recipient.id
		? `Preference reference: ${recipient.id}.`
		: "Preference reference will be added when subscriber links are enabled.";
	return `<section style="padding:18px 30px;border-top:1px solid #e1e8e4;background:#f7faf8;color:#627983;font-family:Arial,sans-serif;font-size:12px;line-height:1.5"><p style="margin:0 0 8px">${note} ${recipientText}</p><p style="margin:0">To unsubscribe, reply with "Unsubscribe". Paused and unsubscribed addresses are blocked by the suppression list. ${preferenceText}</p></section>`;
}

function withSafetyFooter(html: string, recipient: { email: string; id?: string }, testMode = false): string {
	const footer = emailFooter(recipient, testMode);
	const bodyClose = /<\/body>/i;
	if (bodyClose.test(html)) return html.replace(bodyClose, `${footer}</body>`);
	return `${html}${footer}`;
}

async function sendOne(input: {
	draft: NewsletterDraft;
	connection: PublisherConnection;
	recipient: { email: string; name?: string; id?: string };
	eventType: "test" | "sent";
	testMode?: boolean;
}): Promise<string> {
	const smtpPassword = getPublisherConnectionSecret(input.connection.id, "smtp");
	const html = withSafetyFooter(input.draft.body, { email: input.recipient.email, id: input.recipient.id }, Boolean(input.testMode));
	const result = await sendSmtpMail({
		host: input.connection.smtp_host,
		port: input.connection.smtp_port,
		secure: Boolean(input.connection.smtp_secure),
		username: input.connection.smtp_username || input.connection.login_identifier,
		password: smtpPassword,
		from: {
			name: input.connection.email_from_name || input.connection.account_label,
			address: input.connection.email_from_address || input.connection.login_identifier,
		},
		to: {
			name: input.recipient.name,
			address: input.recipient.email,
		},
		subject: cleanSubject(input.draft.title),
		html,
		text: htmlToPlainText(html),
	});

	recordNewsletterSendEvent({
		newsletter_id: input.draft.id,
		subscriber_id: input.recipient.id || "",
		recipient_email: input.recipient.email,
		event_type: input.eventType,
		status: "success",
		provider: "smtp",
		message: result.message_id,
	});
	return result.message_id;
}

export async function sendNewsletterTest(id: string, user: AuthUser): Promise<NewsletterDeliveryResult> {
	const draft = ensureDraft(id);
	const connection = readyEmailConnection();
	const recipient = { email: user.email, name: user.name || user.username };

	try {
		const messageId = await sendOne({ draft, connection, recipient, eventType: "test", testMode: true });
		return {
			newsletter_id: draft.id,
			subject: cleanSubject(draft.title),
			connection_id: connection.id,
			recipient_count: 1,
			sent: 1,
			failed: 0,
			failures: [],
			message_ids: [messageId],
		};
	} catch (error) {
		recordNewsletterSendEvent({
			newsletter_id: draft.id,
			recipient_email: user.email,
			event_type: "test",
			status: "failed",
			provider: "smtp",
			message: error instanceof Error ? error.message : "Test send failed.",
		});
		throw error;
	}
}

export async function sendNewsletterToActiveSubscribers(id: string): Promise<NewsletterDeliveryResult> {
	const draft = ensureDraft(id);
	const connection = readyEmailConnection();
	const recipients = getActiveNewsletterSubscribers(5000);
	if (recipients.length === 0) throw new Error("No active newsletter recipients are available.");

	updateNewsletterDraftStatus(draft.id, "sending");

	const failures: NewsletterDeliveryResult["failures"] = [];
	const messageIds: string[] = [];
	let sent = 0;

	for (const subscriber of recipients) {
		try {
			const messageId = await sendOne({
				draft,
				connection,
				recipient: {
					id: subscriber.id,
					email: subscriber.email,
					name: subscriber.name,
				},
				eventType: "sent",
			});
			messageIds.push(messageId);
			sent += 1;
		} catch (error) {
			const message = error instanceof Error ? error.message : "Send failed.";
			failures.push({ email: subscriber.email, message });
			recordNewsletterSendEvent({
				newsletter_id: draft.id,
				subscriber_id: subscriber.id,
				recipient_email: subscriber.email,
				event_type: "failed",
				status: "failed",
				provider: "smtp",
				message,
			});
		}
	}

	updateNewsletterDraftStatus(draft.id, failures.length === 0 ? "published" : "failed");

	return {
		newsletter_id: draft.id,
		subject: cleanSubject(draft.title),
		connection_id: connection.id,
		recipient_count: recipients.length,
		sent,
		failed: failures.length,
		failures,
		message_ids: messageIds,
	};
}

export function recipientLabel(subscriber: NewsletterSubscriber): string {
	return subscriber.name ? `${subscriber.name} <${subscriber.email}>` : subscriber.email;
}
