import { ActionError, defineAction } from "astro:actions";
import { z } from "astro/zod";
import { fieldErrors } from "formfor";
import { guarded } from "./guarded";

export const server = {
	guarded,
	order: defineAction({
		accept: "form",
		input: z.discriminatedUnion("method", [
			z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
			z.object({
				method: z.literal(["pickup", "locker"]),
				storeId: z.string("Choose a store"),
				note: z.string().optional(),
			}),
		]),
		handler: (input) => input,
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
