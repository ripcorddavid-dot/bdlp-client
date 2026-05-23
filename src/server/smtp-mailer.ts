import net from "node:net";
import tls from "node:tls";

export type SmtpSendInput = {
	host: string;
	port: number;
	secure: boolean;
	username: string;
	password: string;
	from: {
		name?: string;
		address: string;
	};
	to: {
		name?: string;
		address: string;
	};
	subject: string;
	html: string;
	text: string;
};

type SmtpResponse = {
	code: number;
	text: string;
};

function cleanHeader(value: unknown): string {
	return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

function emailAddress(value: unknown): string {
	const email = String(value || "").trim();
	if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error("A valid email address is required.");
	return email;
}

function encodeHeader(value: string): string {
	const clean = cleanHeader(value);
	return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function formatAddress(input: { name?: string; address: string }): string {
	const address = emailAddress(input.address);
	const name = cleanHeader(input.name);
	return name ? `"${name.replace(/"/g, "'")}" <${address}>` : address;
}

function plainTextFromHtml(value: string): string {
	return String(value || "")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/p>/gi, "\n\n")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#039;/gi, "'")
		.replace(/\n\s+\n/g, "\n\n")
		.replace(/[ \t]+/g, " ")
		.trim();
}

function dotStuff(value: string): string {
	return value.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
}

function completeResponse(buffer: string): number {
	const lines = buffer.split(/\r?\n/).filter(Boolean);
	if (!lines.length) return -1;
	for (let index = 0; index < lines.length; index += 1) {
		if (/^\d{3} /.test(lines[index])) {
			const consumed = lines.slice(0, index + 1).join("\r\n").length + 2;
			return consumed;
		}
	}
	return -1;
}

function parseResponse(text: string): SmtpResponse {
	const match = /^(\d{3})[ -]/.exec(text);
	return {
		code: match ? Number(match[1]) : 0,
		text,
	};
}

function isOk(response: SmtpResponse): boolean {
	return response.code >= 200 && response.code < 400;
}

function hasStartTls(response: SmtpResponse): boolean {
	return /\bSTARTTLS\b/i.test(response.text);
}

export async function sendSmtpMail(input: SmtpSendInput): Promise<{ message_id: string; accepted: string[] }> {
	const host = cleanHeader(input.host);
	const port = Number(input.port);
	if (!host) throw new Error("SMTP host is required.");
	if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP port is invalid.");
	const fromAddress = emailAddress(input.from.address);
	const toAddress = emailAddress(input.to.address);
	const textBody = input.text || plainTextFromHtml(input.html);
	const messageId = `<bdlp-${Date.now()}-${Math.random().toString(16).slice(2)}@${host}>`;

	let socket!: net.Socket | tls.TLSSocket;
	let buffer = "";
	let onData = (chunk: Buffer) => {
		buffer += chunk.toString("utf8");
	};

	function bind(nextSocket: net.Socket | tls.TLSSocket): void {
		socket = nextSocket;
		socket.on("data", onData);
	}

	function waitForConnect(nextSocket: net.Socket | tls.TLSSocket, eventName: "connect" | "secureConnect"): Promise<void> {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error("SMTP connection timed out.")), 15000);
			nextSocket.once(eventName, () => {
				clearTimeout(timer);
				resolve();
			});
			nextSocket.once("error", (error) => {
				clearTimeout(timer);
				reject(error);
			});
		});
	}

	async function readResponse(): Promise<SmtpResponse> {
		const started = Date.now();
		while (Date.now() - started < 20000) {
			const consumed = completeResponse(buffer);
			if (consumed > -1) {
				const text = buffer.slice(0, consumed).trim();
				buffer = buffer.slice(consumed);
				return parseResponse(text);
			}
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		throw new Error("SMTP server did not respond in time.");
	}

	async function command(line: string, expected = isOk): Promise<SmtpResponse> {
		socket.write(`${line}\r\n`);
		const response = await readResponse();
		if (!expected(response)) throw new Error(`SMTP command failed: ${response.text}`);
		return response;
	}

	if (input.secure) {
		const secureSocket = tls.connect({ host, port, servername: host });
		bind(secureSocket);
		await waitForConnect(secureSocket, "secureConnect");
	} else {
		const plainSocket = net.connect({ host, port });
		bind(plainSocket);
		await waitForConnect(plainSocket, "connect");
	}

	try {
		const banner = await readResponse();
		if (!isOk(banner)) throw new Error(`SMTP connection rejected: ${banner.text}`);
		let ehlo = await command("EHLO bdlp-client.local");

		if (!input.secure && hasStartTls(ehlo)) {
			await command("STARTTLS");
			socket.removeListener("data", onData);
			const secureSocket = tls.connect({ socket: socket as net.Socket, servername: host });
			bind(secureSocket);
			await waitForConnect(secureSocket, "secureConnect");
			ehlo = await command("EHLO bdlp-client.local");
		}

		if (input.username || input.password) {
			const plainAuth = Buffer.from(`\u0000${input.username}\u0000${input.password}`, "utf8").toString("base64");
			const auth = await command(`AUTH PLAIN ${plainAuth}`, (response) => isOk(response) || response.code === 535);
			if (!isOk(auth)) {
				await command("AUTH LOGIN", (response) => response.code === 334);
				await command(Buffer.from(input.username, "utf8").toString("base64"), (response) => response.code === 334);
				await command(Buffer.from(input.password, "utf8").toString("base64"));
			}
		}

		const boundary = `bdlp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
		const message = [
			`Message-ID: ${messageId}`,
			`Date: ${new Date().toUTCString()}`,
			`From: ${formatAddress(input.from)}`,
			`To: ${formatAddress(input.to)}`,
			`Subject: ${encodeHeader(input.subject)}`,
			"MIME-Version: 1.0",
			`Content-Type: multipart/alternative; boundary="${boundary}"`,
			"",
			`--${boundary}`,
			"Content-Type: text/plain; charset=UTF-8",
			"Content-Transfer-Encoding: 8bit",
			"",
			textBody,
			"",
			`--${boundary}`,
			"Content-Type: text/html; charset=UTF-8",
			"Content-Transfer-Encoding: 8bit",
			"",
			input.html,
			"",
			`--${boundary}--`,
			"",
		].join("\r\n");

		await command(`MAIL FROM:<${fromAddress}>`);
		await command(`RCPT TO:<${toAddress}>`);
		await command("DATA", (response) => response.code === 354);
		socket.write(`${dotStuff(message)}\r\n.\r\n`);
		const dataResponse = await readResponse();
		if (!isOk(dataResponse)) throw new Error(`SMTP send failed: ${dataResponse.text}`);
		await command("QUIT", () => true).catch(() => undefined);

		return {
			message_id: messageId,
			accepted: [toAddress],
		};
	} finally {
		socket.destroy();
	}
}

export function htmlToPlainText(value: string): string {
	return plainTextFromHtml(value);
}
