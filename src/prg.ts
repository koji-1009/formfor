// The middleware that runs a form's action, and has the page show what it sent and what is wrong.

import {
	ACTION_QUERY_PARAMS,
	type ActionError,
	getActionContext,
	isInputError,
} from "astro:actions";
import type { APIContext, MiddlewareHandler } from "astro";
import {
	type IsOmitted,
	isPassword,
	omitted,
	type Submission,
	submissions,
} from "./internal.ts";

export interface PrgOptions {
	/** The fields whose values are not kept: names beside those with "password", or which instead. */
	omit?: readonly string[] | ((name: string) => boolean);
	/** `false` renders the page in answer to the POST, and uses no session. */
	redirect?: boolean;
}

type Result = Parameters<
	ReturnType<typeof getActionContext>["setActionResult"]
>[1];

/** What the session holds for the page the browser asks for next. */
interface Flash {
	id: string;
	name: string;
	result: Result;
	/** Of an action that failed, unless what it was sent cannot be read. */
	values?: Submission["values"] | undefined;
}

/**
 * The cookie with the id of what is not shown yet. To take that out of the session instead would
 * write it twice in a moment, which Cloudflare KV refuses, and Astro then answers with a 500.
 */
const COOKIE = "formfor";

/**
 * The types of a form's body. Astro reads JSON too, and an action may refuse what it says. One of
 * another type it does not read, nor hold to its size limit, so that it may be of any size.
 */
const FORM_TYPE =
	/^(application\/x-www-form-urlencoded|multipart\/form-data)(;|$)/i;

/** Astro's default for `security.actionBodySizeLimit`, in bytes. The app's own is not told. */
const SIZE_LIMIT = 1024 * 1024;

/**
 * How long it can be shown, in seconds: the browser asks for the page at once. Astro takes it out
 * of the store when it next writes the session.
 */
const TTL = 60;

/** The headers by which a CDN caches a page whatever its `cache-control`. */
const CDN_CONTROL = /(cdn-cache|surrogate)-control$/;

const withoutSlash = (path: string) => path.replace(/\/$/, "");

/** Whether Astro held the body to its size limit. An action's own error may have a code of Astro's. */
function isWithinLimit({ code, message }: ActionError, { headers }: Request) {
	if (code === "CONTENT_TOO_LARGE")
		return !/^Request body exceeds \d+ bytes$/.test(message);
	// Astro's, for no such action, has no message, and comes before it looks at the body.
	if (code === "NOT_FOUND" && !message)
		return Number(headers.get("content-length") ?? Infinity) <= SIZE_LIMIT;
	return true;
}

/** What the form sent, or nothing where the body is not a form's, is broken or is too large. */
async function read(error: ActionError, request: Request) {
	const type = String(request.headers.get("content-type"));
	if (!FORM_TYPE.test(type) || !isWithinLimit(error, request)) return;
	return request.formData().catch(() => undefined);
}

/** Whether Astro takes the path: it answers one it cannot decode with a 400. */
function isValid(path: string) {
	try {
		decodeURI(path);
		return true;
	} catch {
		return false;
	}
}

/**
 * Where the browser finds the page again, without the action. If a middleware before rewrote the
 * URL, the browser is not to see the path it is rewritten to, and stays at its own by a relative
 * one. Astro tells the path it asked for without the base, and with or without a slash at its end.
 * It decodes that and the `url`. The request has the path as it was sent, but behind a proxy that
 * Astro trusts, where it is the decoded one too: with a `%` in it, that may be no valid path.
 */
function pageOf({ originPathname, request, url }: APIContext) {
	const query = new URLSearchParams(url.search);
	query.delete(ACTION_QUERY_PARAMS.actionName);
	const base = withoutSlash(import.meta.env.BASE_URL);
	const asked = new URL(base + originPathname, url).pathname;
	const isRewritten = withoutSlash(asked) !== withoutSlash(url.pathname);
	const { pathname } = new URL(request.url);
	if (isRewritten || !isValid(pathname)) return `?${query}`;
	// By two slashes at its start, a browser would go to another host.
	const path = pathname.replace(/^\/+/, "/");
	return path + (query.size > 0 ? `?${query}` : "");
}

/**
 * Tells of the fields that are refused and were not sent. A control that is left empty is sent, so
 * the template may lack these, and then shows no error of theirs. Radio buttons, none checked, are
 * not sent either.
 */
function warnOfUnsent(action: string, error: unknown, sent: FormData) {
	const refused = isInputError(error) ? Object.keys(error.fields) : [];
	for (const name of refused) {
		if (sent.has(name)) continue;
		console.warn(
			`[formfor] The form of "${action}" sent no "${name}", which is refused. Does the form have a control for it?`,
		);
	}
}

/** The status of the result that a request's page shows to who sent it, by the request's `locals`. */
const shown = new WeakMap<object, number>();

/** Goes last in `sequence()`: it runs the action, which what comes after it cannot stop. */
export function prg({
	omit = [],
	redirect = true,
}: PrgOptions = {}): MiddlewareHandler {
	const isOmitted: IsOmitted =
		typeof omit === "function"
			? omit
			: (name, value) => isPassword(name, value) || omit.includes(name);

	function valuesOf(sent: FormData) {
		const values: Submission["values"] = new Map();
		for (const [name, value] of sent) {
			if (typeof value !== "string" || isOmitted(name, value)) continue;
			const others = values.get(name);
			if (others) others.push(value);
			else values.set(name, [value]);
		}
		return values;
	}

	return async (context, next) => {
		if (context.isPrerendered) return next();
		const { cache, cookies, locals, request, url } = context;
		const renderUncached = async () => {
			const { body, headers, status, statusText } = await next();
			// Astro gives the page the status of the action's error. By a 404, `i18n.fallback` would take
			// the page for one that is not there, and send the browser to that of another language.
			const isNotFound = status === 404 && shown.get(locals) === 404;
			// A copy, as the headers of a redirect may not change, by this or by Astro.
			const response = new Response(body, {
				headers,
				status: isNotFound ? 400 : status,
				statusText,
			});
			// It holds what one person sent, whatever the page says of its caching.
			for (const header of [...response.headers.keys()])
				if (CDN_CONTROL.test(header)) response.headers.delete(header);
			response.headers.set("cache-control", "no-store");
			// Astro adds the headers of its route cache after this.
			if (cache?.enabled) cache.set(false);
			return response;
		};
		// Astro runs the middleware again for a page it renders in place of the first, as the one of
		// `i18n.fallback`, and drops the headers of that.
		if (shown.has(locals)) return renderUncached();
		// It does so too for 404.astro and 500.astro, which alone have this prop. The action has run,
		// or was not to.
		if ("error" in context.props) return next();

		const { action, setActionResult, serializeActionResult } =
			getActionContext(context);
		const show = ({ name, result, values }: Flash) => {
			setActionResult(name, result);
			if (values) submissions.set(locals, { name, values });
			shown.set(locals, result.status);
			return renderUncached();
		};
		const key = `formfor:${url.pathname}`;

		if (action?.calledFrom === "form") {
			// The action may read the request itself, as a middleware before may have.
			const copy = request.bodyUsed ? undefined : request.clone();
			omitted.set(locals, isOmitted);
			// Before the body is read here: Astro stops at its size limit.
			const result = await action.handler();
			const sent = result.error && copy && (await read(result.error, copy));
			if (import.meta.env.DEV && sent)
				warnOfUnsent(action.name, result.error, sent);
			const serialized = serializeActionResult(result);
			const flash: Flash = {
				id: crypto.randomUUID(),
				name: action.name,
				values: sent && valuesOf(sent),
				result: serialized,
			};
			// A body within Astro's limit may have errors of forty times its size, as of a very long
			// list. The session's store is not to hold what anyone can make so large.
			const isTooLarge =
				serialized.type === "error" && serialized.body.length > SIZE_LIMIT;
			// Astro's route cache would answer the redirect with the page it holds, without this.
			const session =
				redirect && !cache?.enabled && !isTooLarge
					? context.session
					: undefined;
			if (session === undefined) return show(flash);
			session.set(key, flash, { ttl: TTL });
			cookies.set(COOKIE, flash.id, {
				httpOnly: true,
				maxAge: TTL,
				path: "/",
				sameSite: "lax",
				secure: url.protocol === "https:",
			});
			return context.redirect(pageOf(context), 303);
		}

		const id = cookies.get(COOKIE)?.value;
		if (
			!redirect ||
			id === undefined ||
			request.method !== "GET" ||
			request.headers.get("sec-purpose")?.includes("prefetch")
		)
			return next();
		const flash: Flash | undefined = await context.session?.get(key);
		// Another page's, or one the store gives though a later one was written.
		if (flash?.id !== id) return next();
		cookies.delete(COOKIE, { path: "/" });
		return show(flash);
	};
}
