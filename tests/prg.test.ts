import type { APIContext } from "astro";
import { expect, test, vi } from "vitest";
import { omitted, submissions } from "../src/internal.ts";
import { type PrgOptions, prg } from "../src/prg.ts";
import { actions, given } from "./astro-actions.ts";

/** The cookies of a browser, with what was last said of them. */
class Cookies extends Map<string, { value: string; path?: string }> {
	options: unknown;
	put(name: string, value: string, options: { path: string }) {
		this.options = options;
		super.set(name, { value, path: options.path });
	}
	/** A browser keeps one that is deleted at another path than its own. */
	drop(name: string, { path }: { path?: string } = {}) {
		if (this.get(name)?.path === path) super.delete(name);
	}
}

/** A session, how long it keeps each value and how many times it was written, and its browser. */
class Session extends Map<string, unknown> {
	ttl: unknown;
	writes = 0;
	cookies = new Cookies();
	override set(key: string, value: unknown, { ttl }: { ttl?: number } = {}) {
		this.ttl = ttl;
		this.writes++;
		return super.set(key, value);
	}
	override delete(key: string) {
		this.writes++;
		return super.delete(key);
	}
}

/** A request to a page, and the answer of prg() to it: `rendered` where the page gives it. */
async function ask(
	session: Session | undefined,
	{
		origin = "http://localhost",
		path = "/order",
		method = "GET",
		headers = {},
		error,
		calledFrom = "form",
		options,
		isPrerendered = false,
		isProxied = false,
		originPathname,
		props = {},
		cache,
		raw,
		reader,
		locals = {},
		page = () =>
			new Response("rendered", { headers: { "cache-control": "public" } }),
	}: {
		origin?: string;
		path?: string;
		method?: string;
		headers?: Record<string, string>;
		error?: { code: string; status?: number; message?: string };
		calledFrom?: string;
		options?: PrgOptions;
		isPrerendered?: boolean;
		/** By a proxy that Astro trusts: it makes the request anew, by the URL it has decoded. */
		isProxied?: boolean;
		/** What the browser asked for, where a middleware before rewrote it to `path`. */
		originPathname?: string;
		props?: object;
		cache?: { enabled: boolean; set: (options: unknown) => void };
		/** Sent instead of the form. */
		raw?: string;
		/** What reads the body of the request itself, of which Astro reads a clone. */
		reader?: "middleware" | "action";
		/** Those of an earlier run of the middleware, for the same request. */
		locals?: object;
		page?: () => Response;
	} = {},
) {
	const url = new URL(origin + path);
	const body = new FormData();
	for (const [name, value] of [
		["tag", "a"],
		["tag", "b"],
		["newPassword", "p"],
		["changePassword", "on"],
		["card", "c"],
		["__proto__", "x"],
		["toString", "y"],
	] as const)
		body.append(name, value);
	body.append("file", new File([""], "f"));
	const asked = url.href;
	// As Astro gives it.
	url.pathname = decodeURI(url.pathname).replace(/^\/+/, "/");
	const request = new Request(isProxied ? url : asked, {
		method,
		headers,
		...(method === "POST" && { body: raw ?? body }),
	});
	let ran = 0;
	if (method === "POST")
		actions.set(locals, {
			calledFrom,
			name: "order",
			handler: async () => {
				ran++;
				if (reader === "action") await request.text();
				return { error };
			},
		});
	const cookies = session?.cookies ?? new Cookies();
	const context = {
		cookies: {
			get: (name: string) => cookies.get(name),
			set: cookies.put.bind(cookies),
			delete: cookies.drop.bind(cookies),
		},
		isPrerendered,
		locals,
		url,
		originPathname: originPathname ?? url.pathname,
		props,
		cache,
		session,
		request,
		redirect: (to: string, status: number) =>
			new Response(`${status} ${to}`, { status }),
	} as unknown as APIContext;
	if (reader === "middleware") await request.text();
	const answer = (await prg(options)(context, async () => page())) as Response;
	const { headers: got } = answer;
	return {
		answer: await answer.text(),
		status: answer.status,
		cached: got.get("cache-control"),
		cachedByCdn:
			got.get("cdn-cache-control") ?? got.get("surrogate-control") ?? undefined,
		/** A header that is only named as those are. */
		note: got.get("x-cdn-cache-control-note") ?? undefined,
		ran,
		given: given.get(locals),
		sent: submissions.get(locals),
	};
}

const refused = { code: "BAD_REQUEST" };
const post = { method: "POST", error: refused };

test("a form's action runs, and its page shows once what was sent and is wrong", async () => {
	const session = new Session();
	const path = "/order?ref=a&_action=order";
	const posted = await ask(session, { ...post, path });
	expect(posted).toEqual({
		answer: "303 /order?ref=a",
		status: 303,
		cached: null,
		ran: 1,
	});
	expect(session.ttl).toBe(60);
	expect(session.cookies.options).toEqual({
		httpOnly: true,
		maxAge: 60,
		path: "/",
		sameSite: "lax",
		secure: false,
	});
	expect([...session.cookies.keys()]).toEqual(["formfor"]);

	expect((await ask(session, { path: "/other" })).given).toBeUndefined();
	const headers = { "sec-purpose": "prefetch;prerender" };
	expect((await ask(session, { headers })).given).toBeUndefined();
	expect((await ask(session, { method: "HEAD" })).given).toBeUndefined();

	// For another purpose than to have the page ahead.
	const shown = await ask(session, { headers: { "sec-purpose": "other" } });
	expect(shown.answer).toBe("rendered");
	expect(shown.given).toEqual({
		name: "order",
		result: { type: "error", body: JSON.stringify(refused) },
	});
	expect(shown.sent).toEqual({
		name: "order",
		values: new Map([
			["tag", ["a", "b"]],
			// A checkbox's, which is no password.
			["changePassword", ["on"]],
			["card", ["c"]],
			["__proto__", ["x"]],
			["toString", ["y"]],
		]),
	});
	expect(shown.cached).toBe("no-store");
	const after = await ask(session);
	expect([after.given, after.cached]).toEqual([undefined, "public"]);
	// Cloudflare KV takes one write a second to a session, and the page is asked for at once.
	expect(session.writes).toBe(1);
});

test("by HTTPS, the cookie is sent by that alone", async () => {
	const session = new Session();
	await ask(session, { ...post, origin: "https://localhost" });
	expect(session.cookies.options).toMatchObject({ secure: true });
});

test("what an earlier form sent is not shown for a later one", async () => {
	const session = new Session();
	await ask(session, post);
	// As a store that does not give what was just written gives.
	const stale = new Map(session);
	await ask(session, post);
	const written = new Map(session);
	for (const [key, value] of stale) session.set(key, value);
	expect((await ask(session)).given).toBeUndefined();
	// It is shown as the page is read again.
	for (const [key, value] of written) session.set(key, value);
	expect((await ask(session)).given?.name).toBe("order");
});

test("of an action that succeeds, only the result is kept", async () => {
	const session = new Session();
	await ask(session, { method: "POST" });
	expect(await ask(session)).toEqual({
		answer: "rendered",
		status: 200,
		cached: "no-store",
		ran: 0,
		given: { name: "order", result: { type: "empty", status: 204 } },
	});
});

test("the page may answer an action that succeeds with a redirect", async () => {
	const session = new Session();
	await ask(session, { method: "POST" });
	// Its headers cannot be changed.
	const page = () => Response.redirect("http://localhost/thanks");
	expect((await ask(session, { page })).given?.name).toBe("order");
});

test.each([
	[
		"that Astro refused for its size",
		{
			code: "CONTENT_TOO_LARGE",
			message: "Request body exceeds 1048576 bytes",
		},
		{},
	],
	["for no action, of no known size", { code: "NOT_FOUND", message: "" }, {}],
	[
		"that is not a form's",
		{ code: "BAD_REQUEST" },
		{ raw: "{", headers: { "content-type": "application/json" } },
	],
	[
		"that is broken",
		{ code: "UNSUPPORTED_MEDIA_TYPE" },
		{ raw: "x", headers: { "content-type": "multipart/form-data" } },
	],
])(
	"of a body %s, only the error is kept: the form has its initial values",
	async (_, error, request) => {
		const session = new Session();
		await ask(session, { ...post, ...request, error });
		const shown = await ask(session);
		expect(shown.given?.name).toBe("order");
		expect(shown.sent).toBeUndefined();
	},
);

test.each([
	"text/plain",
	"text/plain;multipart/form-data",
	"multipart/form-data-like",
])(
	"a body of the type %s, whose size Astro does not limit, is not read",
	async (type) => {
		const formData = vi.spyOn(Request.prototype, "formData");
		const error = { code: "UNSUPPORTED_MEDIA_TYPE" };
		const headers = { "content-type": type };
		await ask(undefined, { ...post, error, raw: "a", headers });
		expect(formData).not.toHaveBeenCalled();
	},
);

test("the type of a form's body is one in any case", async () => {
	const headers = { "content-type": "Application/X-WWW-Form-Urlencoded" };
	const { sent } = await ask(undefined, { ...post, raw: "tag=a", headers });
	expect(sent?.values.get("tag")).toEqual(["a"]);
});

test.each([
	[{ code: "CONTENT_TOO_LARGE", message: "Choose a smaller file" }, {}],
	[{ code: "CONTENT_TOO_LARGE", message: "Request body exceeds 9 bytes." }, {}],
	[
		{ code: "CONTENT_TOO_LARGE", message: "A Request body exceeds 9 bytes" },
		{},
	],
	[{ code: "NOT_FOUND", message: "No such store" }, {}],
	[{ code: "NOT_FOUND", message: "" }, { "content-length": "1048576" }],
])(
	"an action's own error, though of a code of Astro's, keeps the values: %o",
	async (error, headers) => {
		const { sent } = await ask(undefined, { ...post, error, headers });
		expect(sent?.values.get("tag")).toEqual(["a", "b"]);
	},
);

test("an action may read the request itself, and what it was sent is kept", async () => {
	const { sent } = await ask(undefined, { ...post, reader: "action" });
	expect(sent?.values.get("tag")).toEqual(["a", "b"]);
});

test("where a middleware before has read the request, the error is still shown", async () => {
	const { given, sent } = await ask(undefined, {
		...post,
		reader: "middleware",
	});
	expect([given?.name, sent]).toEqual(["order", undefined]);
});

test("a page that Astro renders again for the request, as in another language, is not cached either", async () => {
	const locals = {};
	await ask(undefined, { method: "POST", locals });
	const again = await ask(undefined, { method: "POST", locals });
	expect([again.answer, again.cached, again.ran]).toEqual([
		"rendered",
		"no-store",
		0,
	]);
});

test.each([
	["/tags/100%25", "/tags/100%25"],
	["/tags/a%2520b", "/tags/a%2520b"],
	["/%E8%A8%AD%E5%AE%9A?q=%25", "/%E8%A8%AD%E5%AE%9A?q=%25"],
	// Not another host, as a browser reads two slashes.
	["//example.com/", "/example.com/"],
])("the browser is sent back to %s as it asked for it", async (path, to) => {
	const at = `${path}${path.includes("?") ? "&" : "?"}_action=order`;
	const { answer } = await ask(new Session(), { ...post, path: at });
	expect(answer).toBe(`303 ${to}`);
});

test.each([
	["/tags/a%20b", "/tags/a%20b"],
	// The path that Astro gives is not valid, so that the browser stays by a relative one.
	["/tags/100%25", "?"],
	["/tags/100%25ab", "?"],
])(
	"behind a proxy that Astro trusts, it is sent back to %s by %s",
	async (path, to) => {
		const at = `${path}?_action=order`;
		const proxied = { ...post, path: at, isProxied: true };
		expect((await ask(new Session(), proxied)).answer).toBe(`303 ${to}`);
	},
);

test("an action's NOT_FOUND does not make its page one that is not there", async () => {
	const page = () => new Response("rendered", { status: 404 });
	const error = { code: "NOT_FOUND", status: 404, message: "No such store" };
	const request = { ...post, error, page, locals: {} };
	expect((await ask(undefined, request)).status).toBe(400);
	// As Astro renders it again.
	expect((await ask(undefined, request)).status).toBe(400);
	// The page's own.
	expect((await ask(undefined, { ...post, page })).status).toBe(404);
	const away = () => Response.redirect("http://localhost/stores");
	expect(
		(await ask(undefined, { ...request, page: away, locals: {} })).status,
	).toBe(302);
});

test("a name that is sent very many times takes no long time", async () => {
	const { sent } = await ask(undefined, {
		...post,
		raw: "a=&".repeat(300_000),
		headers: { "content-type": "application/x-www-form-urlencoded" },
	});
	expect(sent?.values.get("a")?.length).toBe(300_000);
}, 5_000);

test("an error page does not run the action again, nor take what is to be shown", async () => {
	const props = { error: new Error("The page broke") };
	const posted = await ask(new Session(), { ...post, props });
	expect([posted.answer, posted.ran]).toEqual(["rendered", 0]);
	const session = new Session();
	await ask(session, post);
	expect((await ask(session, { props })).given).toBeUndefined();
	expect((await ask(session)).given?.name).toBe("order");
});

test("where a middleware rewrote the URL, the browser stays where it is", async () => {
	const at = (path: string, originPathname: string) =>
		ask(new Session(), { ...post, path, originPathname });
	expect((await at("/t/order?ref=a&_action=order", "/order")).answer).toBe(
		"303 ?ref=a",
	);
	expect((await at("/t/order?_action=order", "/order")).answer).toBe("303 ?");
	expect((await at("/order/?_action=order", "/order")).answer).toBe(
		"303 /order/",
	);
});

test("with a route cache, the POST is answered, and what it shows is not cached", async () => {
	const session = new Session();
	const calls: unknown[] = [];
	const cache = {
		enabled: true,
		set: (options: unknown) => {
			calls.push(options);
		},
	};
	const headers = {
		"cdn-cache-control": "max-age=300",
		"surrogate-control": "max-age=300",
		"x-cdn-cache-control-note": "a",
	};
	const page = () => {
		cache.set({ maxAge: 300 });
		return new Response("rendered", { headers });
	};
	const posted = await ask(session, { ...post, cache, page });
	expect([posted.answer, posted.cached]).toEqual(["rendered", "no-store"]);
	expect([posted.cachedByCdn, posted.note]).toEqual([undefined, "a"]);
	// After the page's own.
	expect(calls).toEqual([{ maxAge: 300 }, false]);
	expect(session.size).toBe(0);
});

test("in development, a field that is refused and was not sent is told of", async () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	// Of an error of no field, nothing is.
	await ask(undefined, post);
	expect(warn).not.toHaveBeenCalled();
	const error = {
		code: "BAD_REQUEST",
		type: "AstroActionInputError",
		issues: [],
		fields: { zip: ["Enter a zip"], newPassword: ["Too short"], file: [""] },
	};
	await ask(undefined, { ...post, error });
	expect(warn.mock.calls).toEqual([[expect.stringContaining('"zip"')]]);
	vi.stubEnv("DEV", false);
	await ask(undefined, { ...post, error });
	expect(warn).toHaveBeenCalledTimes(1);
});

test("omit adds names to those with password, or says which instead", async () => {
	const kept = async (omit: PrgOptions["omit"] & {}) => {
		const { sent } = await ask(undefined, { ...post, options: { omit } });
		return [...(sent?.values.keys() ?? [])];
	};
	expect(await kept(["card"])).toEqual([
		"tag",
		"changePassword",
		"__proto__",
		"toString",
	]);
	expect(await kept((name) => /_|tag|to/.test(name))).toEqual([
		"newPassword",
		"changePassword",
		"card",
	]);
	// The action has it too, for its messages.
	const locals = {};
	await ask(undefined, { ...post, options: { omit: ["card"] }, locals });
	expect(omitted.get(locals)?.("card", "c")).toBe(true);
});

test("a checkbox is kept whatever it is of, as one that shows the password", async () => {
	const { sent } = await ask(undefined, {
		...post,
		raw: "showPassword=true&hidePassword=false&password=p",
		headers: { "content-type": "application/x-www-form-urlencoded" },
	});
	expect([...(sent?.values.keys() ?? [])]).toEqual([
		"showPassword",
		"hidePassword",
	]);
});

test.each([
	["without a session", undefined, {}],
	["with redirect: false", new Session(), { redirect: false }],
])(
	"%s, the page renders in answer to the POST",
	async (_, session, options) => {
		const { answer, ran, given, sent } = await ask(session, {
			...post,
			options,
		});
		expect([answer, ran, given?.name]).toEqual(["rendered", 1, "order"]);
		expect(sent?.values.get("tag")).toEqual(["a", "b"]);
		expect(session?.size ?? 0).toBe(0);
		expect((await ask(session, { options })).answer).toBe("rendered");
	},
);

test("errors that are longer than any form are shown, and not kept in the session", async () => {
	const session = new Session();
	/** Of an error that is so long as the session has it. */
	const long = (length: number) => {
		const { length: rest } = JSON.stringify({ ...refused, message: "" });
		const error = { ...refused, message: "x".repeat(length - rest) };
		return ask(session, { ...post, error });
	};
	const posted = await long(1024 * 1024 + 1);
	expect([posted.answer, posted.given?.name]).toEqual(["rendered", "order"]);
	expect(posted.sent?.values.get("tag")).toEqual(["a", "b"]);
	expect(session.size).toBe(0);
	expect((await long(1024 * 1024)).status).toBe(303);
	expect(session.size).toBe(1);
});

test("a script's call of an action, and a page built ahead, are Astro's", async () => {
	const call = await ask(new Session(), { ...post, calledFrom: "rpc" });
	expect([call.answer, call.ran]).toEqual(["rendered", 0]);
	const built = await ask(new Session(), { ...post, isPrerendered: true });
	expect([built.answer, built.ran]).toEqual(["rendered", 0]);
});
