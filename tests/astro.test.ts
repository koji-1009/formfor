// formfor in a real Astro project, as an app installs it (the built package, dist/):
// tests/fixtures/app, built, served by Node and opened in Chromium.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";

const cwd = path.join(import.meta.dirname, "fixtures/app");
// Vitest's own would have Astro build as in a test.
const { NODE_ENV: _, VITEST: __, ...env } = process.env;
const bin = (file: string) => path.join(cwd, "node_modules", file);
const astro = bin("astro/bin/astro.mjs");
const run = (...args: string[]) =>
	promisify(execFile)(process.execPath, args, { cwd, env });

const servers: ChildProcess[] = [];
let browser: Browser;
let url: string;

/** Starts a server: its URL, and what it has written so far. */
async function serve(...args: string[]) {
	const server = spawn(process.execPath, args, {
		cwd,
		env: { ...env, HOST: "localhost", PORT: "0" },
	});
	servers.push(server);
	let output = "";
	const url = await new Promise<string>((resolve, reject) => {
		const read = (chunk: Buffer) => {
			output += chunk;
			const found = /http:\/\/localhost:\d+/.exec(output);
			if (found) resolve(found[0]);
		};
		server.stdout.on("data", read);
		server.stderr.on("data", read);
		server.on("exit", () => reject(new Error(output)));
	});
	return { url, output: () => output };
}

beforeAll(async () => {
	await run(astro, "build");
	({ url } = await serve("dist/server/entry.mjs"));
	browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
	await browser?.close();
	for (const server of servers) server.kill();
});

const branches = (page: Page) =>
	page.locator("fieldset:enabled").evaluateAll((all) => all.map((e) => e.id));

/** Sends the form of /signup, which its action refuses. */
async function signUp(page: Page) {
	await page.fill("[name=email]", "a@example.com");
	await page.fill("[name=password]", "secret");
	await page.click("button");
	await page.waitForSelector("p");
}

/** Sends requests as a browser does those of a form of the same site. */
async function sameSite() {
	const context = await browser.newContext({
		extraHTTPHeaders: { "sec-fetch-site": "same-origin" },
	});
	return context.request;
}

test("the types hold getForm to the schema, in .ts and .astro files", async () => {
	const tsc = run(bin("typescript/bin/tsc"), "--noEmit", "--runExternalCode");
	expect(await tsc.catch((err) => err.stdout)).toEqual({
		stdout: "",
		stderr: "",
	});
});

test.each([
	["/", "/?ref=a"],
	["/inline", "/inline?ref=a&_action=order"],
])(
	"%s shows what was sent and is wrong, and its branches work on",
	async (at, to) => {
		const page = await browser.newPage();
		await page.goto(`${url}${at}?ref=a`);
		expect(await branches(page)).toEqual(["shipping-fields"]);
		await page.check("#pickup");
		expect(await branches(page)).toEqual(["pickup-fields"]);
		await page.check("#locker");
		await page.fill("#note", "memo");
		await page.click("text=Order >> nth=-1");
		await page.waitForSelector("#store-error");
		expect(page.url()).toBe(url + to);
		expect(await page.textContent("#store-error")).toBe("Choose a store");
		expect(await page.inputValue("#note")).toBe("memo");
		expect(await branches(page)).toEqual(["pickup-fields"]);
		await page.check("#shipping");
		expect(await branches(page)).toEqual(["shipping-fields"]);
		await page.click("text=Reset");
		await expect.poll(() => branches(page)).toEqual(["pickup-fields"]);
		await page.close();
	},
);

test.each(["/signup", "/rewritten", "/alias"])(
	"%s keeps what was sent, but passwords, on an error of the action's own",
	async (at) => {
		const page = await browser.newPage();
		await page.goto(url + at);
		await signUp(page);
		expect(new URL(page.url()).pathname).toBe(at);
		expect(await page.textContent("p")).toBe("Email is taken");
		expect(await page.inputValue("[name=email]")).toBe("a@example.com");
		expect(await page.inputValue("[name=password]")).toBe("");
		await page.close();
	},
);

test("a form that posts to another page is shown there, as it was sent", async () => {
	const page = await browser.newPage();
	await page.goto(`${url}/teaser?ref=a`);
	await signUp(page);
	expect(page.url()).toBe(`${url}/signup?ref=b#form`);
	expect(await page.textContent("p")).toBe("Email is taken");
	expect(await page.inputValue("[name=email]")).toBe("a@example.com");
	await page.close();
});

test("a form by another validator than Zod shows its messages, and what was sent", async () => {
	const page = await browser.newPage();
	await page.goto(`${url}/contact`);
	await page.fill("[name=email]", "nobody");
	await page.check("[name=news]");
	await page.fill("[name=pin]", "12ab");
	await page.click("button");
	await page.waitForSelector("p");
	// Of one that prg() omits, not even in the validator's message.
	expect(await page.textContent("#pin-error")).toBe(
		'Invalid digits: Received "..."',
	);
	expect(await page.inputValue("[name=pin]")).toBe("");
	expect(await page.textContent("p")).toBe("No such email");
	expect(await page.inputValue("[name=email]")).toBe("nobody");
	expect(await page.isChecked("[name=news]")).toBe(true);
	await page.close();
});

test("files of fields named by a pattern are sent whole, or refused at their fields", async () => {
	const page = await browser.newPage();
	const choose = (text: string) =>
		page.setInputFiles("[name=photo-2]", {
			name: "a.txt",
			mimeType: "text/plain",
			buffer: Buffer.from(text),
		});
	await page.goto(`${url}/album`);
	await page.fill("[name=title]", "Trip");
	await choose("ocean");
	await page.click("button");
	await page.waitForSelector("p");
	expect(await page.textContent("#error-2")).toBe("Choose a smaller photo");
	expect(await page.locator("#error-1").count()).toBe(0);
	expect(await page.inputValue("[name=title]")).toBe("Trip");
	await choose("sea");
	await page.click("button");
	await page.waitForSelector("#saved");
	expect(await page.textContent("#saved")).toBe("Trip, photo-2: sea");
	await page.close();
});

test("an action's own errors are shown at their fields, whose tags are plain ones", async () => {
	const page = await browser.newPage();
	await page.goto(`${url}/profile`);
	await page.fill("input[name=handle].wide", "ann");
	await page.selectOption("select[name=plan]", "paid");
	await page.fill("textarea[name=bio]", "  a <b>\nc ");
	await page.click("button[name=intent]");
	await page.waitForSelector("#handle-error");
	expect(page.url()).toBe(`${url}/profile`);
	expect(await page.textContent("#handle-error")).toBe("Handle is taken");
	expect(await page.locator(".intent-error").allTextContents()).toEqual([
		"Cannot publish",
		"Try later",
	]);
	expect(await page.inputValue("input[name=handle]")).toBe("ann");
	expect(await page.inputValue("select[name=plan]")).toBe("paid");
	expect(await page.inputValue("textarea[name=bio]")).toBe("  a <b>\nc ");
	// By the page's scoped style.
	const input = page.locator("input[name=handle][required]");
	expect(await input.evaluate((e) => getComputedStyle(e).color)).toBe(
		"rgb(1, 2, 3)",
	);
	await page.close();
});

test.each([
	["/ja/tags/a", "/ja/tags/a", {}],
	["/ja/tags/100%25", "/ja/tags/100%25", {}],
	["/ja/tags/100%25", "/ja/tags/100%25?", { "x-forwarded-proto": "http" }],
	["/ja/tags/100%25ab", "/ja/tags/100%25ab?", { "x-forwarded-proto": "http" }],
])(
	"%s stays, at %s, and shows that the action found nothing, in a request with %o",
	async (at, to, extraHTTPHeaders) => {
		const page = await browser.newPage({ extraHTTPHeaders });
		await page.goto(url + at);
		await page.fill("[name=to]", "b");
		await page.click("button");
		await page.waitForLoadState();
		expect(page.url()).toBe(url + to);
		expect(await page.textContent("body")).toContain("No such tag");
		expect(await page.inputValue("[name=to]")).toBe("b");
		await page.close();
	},
);

test("a page that Astro's route cache holds shows what was sent, to its sender alone", async () => {
	await run(astro, "build", "--config", "cached.config.mjs");
	const cached = await serve("dist/cached/server/entry.mjs");
	const page = await browser.newPage();
	const at = `${cached.url}/signup`;
	await page.goto(at);
	expect((await page.goto(at))?.headers()["x-astro-cache"]).toBe("HIT");
	await signUp(page);
	expect(await page.inputValue("[name=email]")).toBe("a@example.com");
	await page.goto(at);
	expect(await page.inputValue("[name=email]")).toBe("");
	await page.close();
});

test.each([
	[
		"with fields no schema has, by names every object has,",
		"application/x-www-form-urlencoded",
		"toString=y&__proto__=z",
	],
	["that is not a form's", "application/json", "{"],
])("a body %s is refused, and breaks nothing", async (_, type, body) => {
	const request = await sameSite();
	const answer = await request.post(`${url}/inline?_action=order`, {
		headers: { "content-type": type },
		data: Buffer.from(body),
	});
	expect(answer.status()).toBe(400);
});

test("in development, a field the form lacks and a branch it cannot close are told of", async () => {
	// Without the flag, Astro leaves the server running after an agent's run of the tests.
	const dev = await serve(astro, "dev", "--ignore-lock");
	const request = await sameSite();
	await request.post(`${dev.url}/signup?_action=signup`, {
		form: { email: "a@example.com" },
	});
	await expect.poll(dev.output).toContain('sent no "password"');
	expect(dev.output()).not.toContain('sent no "email"');

	const page = await browser.newPage();
	const errors: string[] = [];
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.goto(`${url}/unclosed`, { waitUntil: "networkidle" });
	expect(errors.join()).not.toContain("[formfor]");
	await page.goto(`${dev.url}/unclosed`);
	await expect
		.poll(() => errors.join(), { timeout: 10_000 })
		.toContain("[formfor] A <div>");
	await page.close();
});

test("the page may answer an action that succeeds with a redirect", async () => {
	const page = await browser.newPage();
	await page.goto(`${url}/subscribe`);
	await page.click("button");
	await page.waitForURL(`${url}/runs`);
	// The result was shown to the page once.
	await page.goto(`${url}/subscribe`);
	expect(page.url()).toBe(`${url}/subscribe`);
	await page.close();
});

test("going back leaves the branches as the controls are", async () => {
	const page = await browser.newPage();
	await page.goto(url);
	await page.check("#pickup");
	await page.goto(`${url}/runs`);
	await page.goBack();
	const isPickup = await page.isChecked("#pickup");
	await expect
		.poll(() => branches(page))
		.toEqual([isPickup ? "pickup-fields" : "shipping-fields"]);
	await page.close();
});

test("an action behind a login does not run without it", async () => {
	const request = await sameSite();
	const answer = await request.post(`${url}/admin?_action=guarded`, {
		form: { name: "a" },
	});
	expect(answer.status()).toBe(401);
	// Nor for a form of another site, which Astro refuses before prg() runs it.
	const foreign = await request.post(`${url}/signup?_action=guarded`, {
		form: { name: "a" },
		headers: { "sec-fetch-site": "cross-site" },
	});
	expect(foreign.status()).toBe(403);
	expect(await (await request.get(`${url}/runs`)).text()).toBe("0");
	// Elsewhere it does.
	await request.post(`${url}/signup?_action=guarded`, {
		form: { name: "a" },
	});
	expect(await (await request.get(`${url}/runs`)).text()).toBe("1");
	// And once, though the answer fails and Astro renders 500.astro for the same request.
	const broken = await request.post(`${url}/signup?fail&_action=guarded`, {
		form: { name: "a" },
	});
	expect([broken.status(), await broken.text()]).toEqual([
		500,
		expect.stringContaining("Something broke"),
	]);
	expect(await (await request.get(`${url}/runs`)).text()).toBe("2");
});
