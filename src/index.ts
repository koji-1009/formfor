// A form for an action: the names, values and errors of its fields, by the action's schema.

import { ACTION_QUERY_PARAMS, isInputError } from "astro:actions";
import type { AstroGlobal } from "astro";
import { submissions } from "./internal.ts";
import type { Defined, FormAction, FormOf, Options, Schema } from "./types.ts";

export { defineFormAction, fieldErrors } from "./action.ts";
export type {
	Branch,
	CheckedSchema,
	Fields,
	Form,
	FormAction,
	OutputOf,
	Schema,
} from "./types.ts";

type Page = Pick<AstroGlobal, "getActionResult" | "locals" | "url">;

/** An object that has each property, made from its name, and lists those of `names`. */
const byName = <T>(get: (name: string) => T, names: string[] = []) =>
	new Proxy(Object.fromEntries(names.map((name) => [name, get(name)])), {
		get: (_, name) => (typeof name === "string" ? get(name) : undefined),
	});

/** The form of an action that `defineFormAction` defines. */
export function getForm<S extends Schema, Multipart extends boolean = false>(
	action: Defined<S>,
	page: Page,
	options?: Options<S, Multipart>,
): FormOf<S, Multipart> {
	const { actionName } = ACTION_QUERY_PARAMS;
	const name = new URLSearchParams(String(action)).get(actionName) as string;
	const error = page.getActionResult(action as FormAction<S, unknown>)?.error;
	const given = new Map<string, unknown>(
		Object.entries(options?.initial ?? {}),
	);
	const issues = isInputError(error) ? error.issues : [];
	// By `undefined`, those of no field.
	const issuesOf = Map.groupBy(issues, ({ path: [name] }) =>
		name === undefined ? name : String(name),
	);
	const refused = [...issuesOf.keys()].filter((name) => name !== undefined);
	const submission = submissions.get(page.locals);
	const sent = submission?.name === name ? submission.values : undefined;

	const values = (key: string): string[] =>
		sent === undefined
			? [given.get(key) ?? []].flat().map(String)
			: (sent.get(key) ?? []);
	const errors = (key: string | undefined): string[] =>
		(issuesOf.get(key) ?? []).map(({ message }) => message);
	const checked = (key: string, value?: string | number) =>
		value === undefined
			? values(key).length > 0 && values(key)[0] !== "false"
			: values(key).includes(String(value));
	/** What the form and its branches all have, made once, as the errors may be very many. */
	const common = {
		name: byName((key) => key),
		value: byName((key) => values(key)[0]),
		values: byName(values),
		error: byName((key) => errors(key)[0], refused),
		errors: byName(errors, refused),
		option: (_: string, value: string | number) => value,
		checked,
		selected: checked,
		input: "input",
		select: "select",
		textarea: "textarea",
		button: "button",
	};
	/** `isOpen`: whether the branches around these are active. */
	const fields = (isOpen: boolean) => ({
		...common,
		when(by: string, match?: string | number | readonly (string | number)[]) {
			// The strings that a form sends, which syncBranches compares.
			const wanted =
				match === undefined ? undefined : [match].flat().map(String);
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

	// Not by `URL`, which needs a whole one: the page's own may be one that a middleware rewrote.
	const target = (options?.to ?? page.url.search).replace(
		/^([^?#]*)([^#]*)/,
		(_, path: string, search: string) => {
			const query = new URLSearchParams(search);
			query.set(actionName, name);
			return `${path}?${query}`;
		},
	);
	const formErrors = isInputError(error)
		? errors(undefined)
		: [ownError ?? []].flat();
	return {
		...fields(true),
		action: target,
		attrs: {
			method: "post",
			enctype: options?.multipart ? "multipart/form-data" : undefined,
		},
		formError: formErrors[0],
		formErrors,
	} as unknown as FormOf<S, Multipart>;
}
