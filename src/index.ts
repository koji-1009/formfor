// A form for an action: the names, values and errors of its fields, by the action's schema.

import { ACTION_QUERY_PARAMS, isInputError } from "astro:actions";
import type { AstroGlobal } from "astro";
import { submissions } from "./internal.ts";
import type {
	Args,
	Defined,
	Form,
	FormAction,
	Schema,
	ShapesOf,
} from "./types.ts";

export { defineFormAction, fieldErrors } from "./action.ts";
export type { Branch, Fields, Form, FormAction } from "./types.ts";

type Page = Pick<AstroGlobal, "getActionResult" | "locals" | "url">;

/** An object that has each property, made from its name. */
const byName = <T>(get: (name: string) => T) =>
	new Proxy({} as Record<string, T>, {
		get: (_, name) => (typeof name === "string" ? get(name) : undefined),
	});

/** The form of an action that `defineFormAction` defines. */
export function getForm<S extends Schema>(
	action: Defined<S>,
	page: Page,
	...[options]: Args<S>
): Form<ShapesOf<S>> {
	const { actionName } = ACTION_QUERY_PARAMS;
	const name = new URLSearchParams(String(action)).get(actionName) as string;
	const error = page.getActionResult(action as FormAction<S, unknown>)?.error;
	const given = new Map<string, unknown>(
		Object.entries(options?.initial ?? {}),
	);
	const issues = isInputError(error) ? error.issues : [];
	const issuesOf = Map.groupBy(issues, ({ path }) => String(path[0]));
	const submission = submissions.get(page.locals);
	const sent = submission?.name === name ? submission.values : undefined;

	const values = (key: string): string[] =>
		sent === undefined
			? [given.get(key) ?? []].flat().map(String)
			: (sent.get(key) ?? []);
	const errors = (key: string): string[] =>
		(issuesOf.get(key) ?? []).map(({ message }) => message);
	const checked = (key: string, value?: string) =>
		value === undefined
			? values(key).length > 0 && values(key)[0] !== "false"
			: values(key).includes(value);
	/** `isOpen`: whether the branches around these are active. */
	const fields = (isOpen: boolean) => ({
		name: byName((key) => key),
		value: byName((key) => values(key)[0]),
		values: byName(values),
		error: byName((key) => errors(key)[0]),
		errors: byName(errors),
		option: (_: string, value: string) => value,
		checked,
		selected: checked,
		input: "input",
		select: "select",
		textarea: "textarea",
		button: "button",
		when(by: string, match?: string | readonly string[]) {
			const wanted = match === undefined ? undefined : [match].flat();
			const active =
				isOpen && (wanted?.some((value) => checked(by, value)) ?? checked(by));
			const attrs = {
				"data-branch": by,
				"data-when": wanted && JSON.stringify(wanted),
				hidden: !active,
				disabled: !active,
			};
			return { ...fields(active), active, attrs };
		},
	});

	/**
	 * Astro gives this code to whatever an action throws, with its message, which may tell of the
	 * server. An error without a message is one all the same.
	 */
	const ownError =
		error?.code === "INTERNAL_SERVER_ERROR"
			? error.code
			: error?.message || error?.code;

	const query = new URLSearchParams(page.url.search);
	query.set(actionName, name);
	const attrs = {
		method: "post",
		enctype: options?.multipart ? "multipart/form-data" : undefined,
	};
	return {
		...fields(true),
		action: `?${query}`,
		...attrs,
		attrs,
		formError: isInputError(error)
			? issues.find(({ path }) => path.length === 0)?.message
			: ownError,
	} as unknown as Form<ShapesOf<S>>;
}
