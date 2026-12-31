// An action for a form, which its schema validates, and the errors it throws.

import {
	type ActionAPIContext,
	ActionError,
	defineAction,
} from "astro:actions";
import { readerOf } from "./input.ts";
import { type IsOmitted, isPassword, omitted } from "./internal.ts";
import type {
	CheckedSchema,
	FieldErrors,
	FormAction,
	Issue,
	OutputOf,
	Schema,
} from "./types.ts";

/** What is wrong with a field, or with one of its values, or by an empty path with no one field. */
interface Wrong {
	path: string[];
	message: string;
}

/**
 * Astro keeps the fields of its ActionInputError alone, whose class it does not export. That throws
 * for a field of a name that every object has, as `toString`, whose error is thus the form's.
 */
const inputError = (issues: Wrong[]): ActionError =>
	ActionError.fromJson({
		type: "AstroActionInputError",
		issues: issues.map(({ path, message }) => ({
			code: "custom",
			path: path[0] !== undefined && path[0] in {} ? [] : path,
			message,
		})),
	});

/** A number as a message has it: after "was" or "received", or in JSON. */
const NUMBER =
	/(?<=\b(?:was|received) |[:[,])-?(?:\d+(?:\.\d+)?(?:e[+-]\d+)?|Infinity)/gi;

/**
 * An issue without the values that are not to be shown. Valibot's has what was sent beside its
 * message, and in that Valibot and ArkType quote it, with the quotes in it escaped or not.
 */
function withoutValues(
	{ message, path = [] }: Issue,
	input: Record<string, unknown>,
	isOmitted: IsOmitted,
): Wrong {
	// Not by its own `map`, by which ArkType's has a 0 where there is no path.
	const keys = Array.from(path, (at) =>
		String(typeof at === "object" ? at.key : at),
	);
	const [name, index] = keys;
	// It quotes what it is about: one of a list, a field, or all of them.
	const about = Object.entries(
		name === undefined ? input : { [name]: input[name] },
	).flatMap(([name, value]) => {
		const all = Array.isArray(value) ? value : [value];
		const some = index === undefined ? all : [all[Number(index)]];
		return some.filter((one) => isOmitted(name, String(one)));
	});
	const strings = about.filter((value) => typeof value === "string");
	const numbers = new Set(about.map(String));
	return {
		path: keys,
		message: strings
			.flatMap((value) => [JSON.stringify(value), `"${value}"`])
			.reduce((text, quoted) => text.replaceAll(quoted, '"..."'), message)
			.replace(NUMBER, (number) => (numbers.has(number) ? "..." : number)),
	};
}

/**
 * What an action throws for `error` and `errors` to have its own messages, as of an API it calls.
 * The names are any, or those of the fields with `fieldErrors<typeof input>()`. Without a message,
 * the action would fail and the form not tell so.
 */
export function fieldErrors<Input extends object = Record<string, unknown>>(
	errors: FieldErrors<Input>,
): ActionError {
	const given: [string, string | readonly string[] | undefined][] =
		Object.entries(errors);
	const issues = given.flatMap(([name, messages = []]) =>
		[messages].flat().map((message) => ({ path: [name], message })),
	);
	if (issues.length === 0)
		throw new TypeError("[formfor] fieldErrors() was given no message.");
	return inputError(issues);
}

/**
 * Astro's `defineAction` for a form, with a schema of any validator, which `getForm` has from the
 * action. The handler runs with what the schema makes of what the form sends.
 */
export function defineFormAction<S extends Schema, Output>({
	input,
	handler,
}: {
	input: S & CheckedSchema<S>;
	handler: (
		input: OutputOf<S>,
		context: ActionAPIContext,
	) => Output | Promise<Output>;
}): FormAction<S, Output> {
	const read = readerOf(input);
	return defineAction({
		accept: "form",
		handler: async (sent: FormData, context: ActionAPIContext) => {
			const given = read(sent);
			const result = await input["~standard"].validate(given);
			if (!result.issues) return handler(result.value as OutputOf<S>, context);
			const isOmitted = omitted.get(context.locals) ?? isPassword;
			throw inputError(
				result.issues.map((issue) => withoutValues(issue, given, isOmitted)),
			);
		},
	}) as unknown as FormAction<S, Output>;
}
