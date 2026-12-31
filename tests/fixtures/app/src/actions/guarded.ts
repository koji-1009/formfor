import { z } from "astro/zod";
import { defineFormAction } from "formfor";

/** How many times the action behind the login has run. */
export const runs = { count: 0 };

export const guarded = defineFormAction({
	input: z.object({ name: z.string() }),
	handler: () => {
		runs.count++;
	},
});
