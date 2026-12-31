// The tests, run as Node runs src/ (type stripping, nothing built first); those named
// *.browser.test.ts run in Chromium through Playwright, as syncBranches runs in an app.

import path from "node:path";
import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";

const BROWSER_TESTS = "tests/**/*.browser.test.ts";

export default defineConfig({
	test: {
		restoreMocks: true,
		unstubEnvs: true,
		coverage: {
			// The table only: no report files.
			reporter: ["text"],
			include: ["src/**/*.ts"],
			thresholds: { lines: 100, branches: 100, functions: 100 },
		},
		projects: [
			{
				extends: true,
				// Astro gives the module to an app only. tests/astro.test.ts runs src/ with Astro's own.
				resolve: {
					alias: {
						"astro:actions": path.join(
							import.meta.dirname,
							"tests/astro-actions.ts",
						),
					},
				},
				test: {
					name: "node",
					include: ["tests/**/*.test.ts"],
					exclude: [...configDefaults.exclude, BROWSER_TESTS],
					// Only to end a test that hangs: a busy computer may take long for any.
					testTimeout: 60_000,
					hookTimeout: 60_000,
				},
			},
			{
				extends: true,
				test: {
					name: "browser",
					include: [BROWSER_TESTS],
					browser: {
						enabled: true,
						provider: playwright(),
						headless: true,
						instances: [{ browser: "chromium" }],
					},
				},
			},
		],
	},
});
