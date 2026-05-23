import type { PublisherConnection } from "../server/automation-db";

export type PublisherChannelKey = PublisherConnection["channel"];

export type PublisherChannelProfile = {
	channel: PublisherChannelKey;
	key: string;
	label: string;
	shortLabel: string;
	title: string;
	eyebrow: string;
	url: string;
	intro: string;
	loginLabel: string;
	loginPlaceholder: string;
	credentialPlaceholder: string;
	passwordHelp: string;
	methodHint: string;
	readyCopy: string;
};

export const publisherChannelProfiles: Record<PublisherChannelKey, PublisherChannelProfile> = {
	linkedin: {
		channel: "linkedin",
		key: "connection-linkedin",
		label: "LinkedIn",
		shortLabel: "LinkedIn",
		title: "LinkedIn Connection",
		eyebrow: "LinkedIn Publishing",
		url: "/connections/linkedin/",
		intro: "Connect the LinkedIn account or browser profile that n8n should use for approved LinkedIn posts.",
		loginLabel: "LinkedIn Email or Profile Login",
		loginPlaceholder: "name@example.com",
		credentialPlaceholder: "linkedin-main-profile",
		passwordHelp: "Use only for the current setup action. Astro records that a password was supplied, but never saves the password.",
		methodHint: "LinkedIn usually works best with an n8n credential or a controlled local browser profile because 2FA checks may appear.",
		readyCopy: "Mark ready only after the LinkedIn account can publish through n8n or the selected browser session.",
	},
	threads: {
		channel: "threads",
		key: "connection-threads",
		label: "Threads",
		shortLabel: "Threads",
		title: "Threads Connection",
		eyebrow: "Threads Publishing",
		url: "/connections/threads/",
		intro: "Connect the Threads account that should publish approved short-form social posts.",
		loginLabel: "Threads Username or Login Email",
		loginPlaceholder: "@brandhandle or name@example.com",
		credentialPlaceholder: "threads-brand-profile",
		passwordHelp: "Use only for setup. Astro does not save the password value.",
		methodHint: "Threads posting may need browser-session handoff when Meta login or 2FA is required.",
		readyCopy: "Mark ready after n8n or the browser profile can reach the correct Threads account.",
	},
	x: {
		channel: "x",
		key: "connection-twitter",
		label: "Twitter / X",
		shortLabel: "Twitter",
		title: "Twitter / X Connection",
		eyebrow: "Twitter / X Publishing",
		url: "/connections/twitter/",
		intro: "Connect the Twitter/X account that should publish approved social posts.",
		loginLabel: "Twitter/X Username or Login Email",
		loginPlaceholder: "@brandhandle or name@example.com",
		credentialPlaceholder: "twitter-main-profile",
		passwordHelp: "Use only while setting up the publishing session. Astro does not store it.",
		methodHint: "Twitter/X can challenge automated logins, so use a stable n8n credential or an approved browser profile.",
		readyCopy: "Mark ready only after a real post test or authenticated session check succeeds.",
	},
	email: {
		channel: "email",
		key: "connection-email",
		label: "Email / Newsletter",
		shortLabel: "Email",
		title: "Email Setup",
		eyebrow: "Email Publishing",
		url: "/connections/email/",
		intro: "Connect the sender mailbox that should send approved newsletters through SMTP, with IMAP available for mailbox checks.",
		loginLabel: "Email Login or Sender Account",
		loginPlaceholder: "newsletter@example.com",
		credentialPlaceholder: "newsletter-smtp-imap",
		passwordHelp: "SMTP sends newsletters. IMAP is saved for mailbox verification or reply checks. Use provider app passwords where possible.",
		methodHint: "Save SMTP for sending and IMAP for mailbox access. Automation can fetch the stored credentials only with the n8n token.",
		readyCopy: "Mark ready after SMTP delivery and IMAP login checks both pass for the right mailbox.",
	},
};

export const publisherConnectionChannels: PublisherChannelProfile[] = [
	publisherChannelProfiles.linkedin,
	publisherChannelProfiles.threads,
	publisherChannelProfiles.x,
	publisherChannelProfiles.email,
];

export const publisherConnectionStatusLabels: Record<PublisherConnection["status"], string> = {
	needs_login: "Needs login",
	n8n_ready: "n8n ready",
	ready: "Ready to post",
	failed: "Needs attention",
};

export function getPublisherChannelProfile(channel: PublisherChannelKey): PublisherChannelProfile {
	return publisherChannelProfiles[channel] || publisherChannelProfiles.linkedin;
}
