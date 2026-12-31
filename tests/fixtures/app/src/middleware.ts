import { defineMiddleware, sequence } from "astro:middleware";
import { prg } from "formfor/prg";

const login = defineMiddleware(({ url }, next) =>
	url.pathname === "/admin" ? new Response("Log in", { status: 401 }) : next(),
);
const alias = defineMiddleware(({ url }, next) =>
	url.pathname === "/alias" ? next(`/signup${url.search}`) : next(),
);
/** Fails once the action has run, as a session's store does that cannot be written. */
const failing = defineMiddleware(async ({ url }, next) => {
	const response = await next();
	if (url.searchParams.has("fail")) throw new Error("Not saved");
	return response;
});
const redirecting = prg({ omit: ["pin"] });
const rendering = prg({ redirect: false });

export const onRequest = sequence(login, alias, failing, (context, next) =>
	(context.url.pathname === "/inline" ? rendering : redirecting)(context, next),
);
