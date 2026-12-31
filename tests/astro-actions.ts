// `astro:actions` for the tests of src/ on its own: Astro's errors, and of the rest what formfor
// calls, on what a test gives. tests/astro.test.ts runs the same code with all of Astro's.

import type { APIContext } from "astro";

export { ACTION_QUERY_PARAMS } from "../node_modules/astro/dist/actions/consts.js";
export {
	ActionError,
	isInputError,
} from "../node_modules/astro/dist/actions/runtime/client.js";

/** The action a request names, by the request's `locals`; and what a page has been given. */
export const actions = new WeakMap<object, unknown>();
export const given = new WeakMap<object, { name: string; result: unknown }>();

export const defineAction = ({ handler }: { handler: unknown }) => handler;

export const getActionContext = ({ locals }: APIContext) => ({
	action: actions.get(locals),
	serializeActionResult: ({ error }: { error?: { status?: number } }) =>
		error
			? { type: "error", status: error.status, body: JSON.stringify(error) }
			: { type: "empty", status: 204 },
	setActionResult: (name: string, result: unknown) =>
		given.set(locals, { name, result }),
});
