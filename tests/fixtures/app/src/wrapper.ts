// A function of an app's own around defineFormAction, by the types that formfor exports: each line
// after an @ts-expect-error fails to compile.

import { type ActionAPIContext, ActionError } from "astro:actions";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import type { AstroGlobal } from "astro";
import { z } from "astro/zod";
import {
	type CheckedSchema,
	defineFormAction,
	type FormAction,
	getForm,
	type OutputOf,
	type Schema,
} from "formfor";
import * as v from "valibot";

interface User {
	id: string;
}
declare function userOf(context: ActionAPIContext): User | undefined;

function defineUserAction<S extends Schema, Output>({
	input,
	handler,
}: {
	input: S & CheckedSchema<S>;
	handler: (input: OutputOf<S>, user: User) => Output | Promise<Output>;
}): FormAction<S, Output> {
	return defineFormAction<S, Output>({
		input,
		handler: (input, context) => {
			const user = userOf(context);
			if (!user) throw new ActionError({ code: "UNAUTHORIZED" });
			return handler(input, user);
		},
	});
}

export function wrapped(page: AstroGlobal) {
	const rename = defineUserAction({
		input: z.object({ name: z.string(), age: z.string().transform(Number) }),
		handler: async ({ name, age }, { id }) => ({ id, name, next: age + 1 }),
	});
	const byValibot = defineUserAction({
		input: toStandardJsonSchema(v.object({ news: v.boolean() })),
		handler: ({ news }) => news,
	});
	const f = getForm(rename, page, { initial: { age: "1" } });
	const next: number | undefined = page.getActionResult(rename)?.data?.next;
	return [
		next,
		f.name.age,
		getForm(byValibot, page).checked("news"),
		// @ts-expect-error no such field
		f.name.nam,
		// @ts-expect-error the handler returns no such value
		page.getActionResult(rename)?.data?.total,
	];
}

export function refused() {
	const handler = () => {};
	const card = z.object({ number: z.string() });
	// @ts-expect-error a field is an object
	defineUserAction({ input: z.object({ card }), handler });
	// @ts-expect-error it takes nothing too
	defineUserAction({ input: card.optional(), handler });
	// @ts-expect-error Valibot needs toStandardJsonSchema()
	defineUserAction({ input: v.object({ email: v.string() }), handler });
}
