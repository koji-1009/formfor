import { defineAction } from "astro:actions";
import { z } from "astro/zod";

/** How many times the action behind the login has run. */
export const runs = { count: 0 };

export const guarded = defineAction({
	accept: "form",
	input: z.object({ name: z.string() }),
	handler: () => {
		runs.count++;
	},
});
