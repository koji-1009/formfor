import { ActionError, defineAction } from "astro:actions";
import { parseFormData } from "@standard-community/standard-form";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { z } from "astro/zod";
import { fieldErrors } from "formfor";
import { contact, order } from "../schemas";
import { guarded } from "./guarded";

/** What an action without `input` does with what the form sends. */
async function parse<S extends StandardSchemaV1>(schema: S, sent: FormData) {
	const result = await parseFormData(schema, sent);
	if (result.issues) throw fieldErrors(result.issues);
	return result.value;
}

export const server = {
	guarded,
	order: defineAction({
		accept: "form",
		handler: (sent) => parse(order, sent),
	}),
	contact: defineAction({
		accept: "form",
		handler: (sent) => parse(contact, sent),
	}),
	profile: defineAction({
		accept: "form",
		input: z.object({
			handle: z.string("Enter a handle"),
			plan: z.enum(["free", "paid"]),
			bio: z.string().optional(),
			intent: z.enum(["draft", "publish"]),
		}),
		handler: (input) => {
			throw fieldErrors<typeof input>({
				handle: "Handle is taken",
				intent: [`Cannot ${input.intent}`, "Try later"],
			});
		},
	}),
	rename: defineAction({
		accept: "form",
		input: z.object({ to: z.string() }),
		handler: () => {
			throw new ActionError({ code: "NOT_FOUND", message: "No such tag" });
		},
	}),
	subscribe: defineAction({
		accept: "form",
		input: z.object({}),
		handler: () => true,
	}),
	signup: defineAction({
		accept: "form",
		input: z.object({ email: z.string(), password: z.string() }),
		handler: () => {
			throw new ActionError({ code: "CONFLICT", message: "Email is taken" });
		},
	}),
};
