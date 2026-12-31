import node from "@astrojs/node";
import { defineConfig } from "astro/config";

export default defineConfig({
	output: "server",
	adapter: node({ mode: "standalone" }),
	// Of a page that is not there in Japanese, Astro gives the English one.
	i18n: { locales: ["en", "ja"], defaultLocale: "en", fallback: { ja: "en" } },
	// It trusts a proxy before it, and then makes the request anew by its decoded URL.
	security: { allowedDomains: [{ hostname: "localhost" }] },
});
