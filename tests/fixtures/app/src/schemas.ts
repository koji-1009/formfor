import { z } from "astro/zod";
import * as v from "valibot";

export const order = z.discriminatedUnion("method", [
	z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
	z.object({
		method: z.literal(["pickup", "locker"]),
		storeId: z.string("Choose a store"),
		note: z.string().optional(),
	}),
]);

export const contact = v.object({
	email: v.pipe(v.string(), v.email("Enter an email")),
	news: v.boolean(),
});
