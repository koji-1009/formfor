// A form for an action: the names, values and errors of its fields, by the action's schema.

import { ACTION_QUERY_PARAMS, ActionError, isInputError } from "astro:actions";
import type { AstroGlobal } from "astro";
import { submissions } from "./internal.ts";
import type {
	Args,
	CheckedAction,
	CheckedSchema,
	FieldErrors,
	Form,
	FormAction,
	InputSchema,
	Issue,
	OptionsOf,
	Schema,
	ShapesOf,
	WithoutInput,
} from "./types.ts";

export type { Branch, Fields, Form } from "./types.ts";

type Page = Pick<AstroGlobal, "getActionResult" | "locals" | "url">;

/** An object that has each property, made from its name. */
const byName = <T>(get: (name: string) => T) =>
	new Proxy({} as Record<string, T>, {
		get: (_, name) => (typeof name === "string" ? get(name) : undefined),
	});

const issuesByName = (errors: FieldErrors<Record<string, unknown>>): Issue[] =>
	Object.entries(errors).flatMap(([name, messages = []]) =>
		[messages].flat().map((message) => ({ path: [name], message })),
	);

/**
 * What an action throws for `error` and `errors` to have the issues of the validator it calls, or
 * its own messages, as of an API. The names of these are any, or those of the fields with
 * `fieldErrors<typeof input>()`.
 */
export function fieldErrors(issues: readonly Issue[]): ActionError;
export function fieldErrors<Input extends object = Record<string, unknown>>(
	errors: FieldErrors<Input>,
): ActionError;
export function fieldErrors(
	errors: readonly Issue[] | FieldErrors<Record<string, unknown>>,
): ActionError {
	const given = Array.isArray(errors)
		? (errors as readonly Issue[])
		: issuesByName(errors as FieldErrors<Record<string, unknown>>);
	// Of an issue these alone: Valibot's has what was sent too, which may be a password.
	const issues = given.map(({ message, path = [] }) => ({
		code: "custom",
		path: path.map((at) => String(typeof at === "object" ? at.key : at)),
		message,
	}));
	// Astro keeps the fields of its ActionInputError alone, whose class it does not export.
	return ActionError.fromJson({ type: "AstroActionInputError", issues });
}

/** The form of an action with an `input`, or of one without, by the `schema` it validates with. */
export function getForm<A extends FormAction>(
	action: A & CheckedAction<A>,
	page: Page,
	...options: Args<InputSchema<A>>
): Form<ShapesOf<InputSchema<A>>>;
export function getForm<A extends FormAction, S extends Schema>(
	action: A & WithoutInput<A>,
	page: Page,
	options: { schema: S & CheckedSchema<S> } & OptionsOf<S>,
): Form<ShapesOf<S>>;
export function getForm(
	action: FormAction,
	page: Page,
	// The schema is for the types alone.
	{
		initial = {},
		multipart,
	}: { initial?: Record<string, unknown>; multipart?: boolean } = {},
): unknown {
	const { actionName } = ACTION_QUERY_PARAMS;
	const name = new URLSearchParams(String(action)).get(actionName) as string;
	const error = page.getActionResult(action)?.error;
	const given = new Map(Object.entries(initial));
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
		enctype: multipart ? "multipart/form-data" : undefined,
	};
	return {
		...fields(true),
		action: `?${query}`,
		...attrs,
		attrs,
		formError: isInputError(error)
			? issues.find(({ path }) => path.length === 0)?.message
			: ownError,
	};
}
