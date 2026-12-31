// The app with Astro's route cache, built beside the other.
import { defineConfig, memoryCache } from "astro/config";
import config from "./astro.config.mjs";

export default defineConfig({
	...config,
	outDir: "dist/cached",
	cache: { provider: memoryCache() },
	routeRules: { "/signup": { maxAge: 300 } },
});
