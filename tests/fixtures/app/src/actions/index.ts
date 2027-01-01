import { ActionError } from "astro:actions";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { z } from "astro/zod";
import { defineFormAction, fieldErrors } from "formfor";
import * as v from "valibot";
import { guarded } from "./guarded";

export const server = {
	guarded,
	order: defineFormAction({
		input: z.discriminatedUnion("method", [
			z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
			z.object({
				method: z.enum(["pickup", "locker"]),
				storeId: z.string("Choose a store"),
				note: z.string().optional(),
			}),
		]),
		handler: (input) => input,
	}),
	contact: defineFormAction({
		input: toStandardJsonSchema(
			v.object({
				email: v.pipe(v.string("Enter an email"), v.email("No such email")),
				news: v.boolean(),
				pin: v.optional(v.pipe(v.string(), v.digits())),
			}),
		),
		handler: (input) => input,
	}),
	profile: defineFormAction({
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
	rename: defineFormAction({
		input: z.object({ to: z.string() }),
		handler: () => {
			throw new ActionError({ code: "NOT_FOUND", message: "No such tag" });
		},
	}),
	album: defineFormAction({
		input: z
			.object({ title: z.string() })
			.and(
				z.record(
					z.templateLiteral(["photo-", z.number()]),
					z.file().max(3, "Choose a smaller photo"),
				),
			),
		handler: async ({ title, ...photos }) => {
			const texts = Object.entries(photos).map(
				async ([name, photo]) => `${name}: ${await photo.text()}`,
			);
			return [title, ...(await Promise.all(texts))].join(", ");
		},
	}),
	subscribe: defineFormAction({ input: z.object({}), handler: () => true }),
	signup: defineFormAction({
		input: z.object({ email: z.string(), password: z.string() }),
		handler: () => {
			throw new ActionError({ code: "CONFLICT", message: "Email is taken" });
		},
	}),
};
