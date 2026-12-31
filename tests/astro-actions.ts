// `astro:actions` for the tests of src/ on its own: what formfor calls of it, on what a test gives.
// tests/astro.test.ts runs the same code with Astro's.

import type { APIContext } from "astro";

/** The action a request names, by the request's `locals`; and what a page has been given. */
export const actions = new WeakMap<object, unknown>();
export const given = new WeakMap<object, { name: string; result: unknown }>();

export const ACTION_QUERY_PARAMS = { actionName: "_action" };

export const ActionError = { fromJson: (body: unknown) => body };

export const defineAction = ({ handler }: { handler: unknown }) => handler;

export const isInputError = (error?: { type: string }) =>
	error?.type === "AstroActionInputError";

export const getActionContext = ({ locals }: APIContext) => ({
	action: actions.get(locals),
	serializeActionResult: ({ error }: { error?: { status?: number } }) =>
		error
			? { type: "error", status: error.status, error }
			: { type: "empty", status: 204 },
	setActionResult: (name: string, result: unknown) =>
		given.set(locals, { name, result }),
});
