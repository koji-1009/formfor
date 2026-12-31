import type { AstroGlobal } from "astro";
import { expect, test } from "vitest";
import { fieldErrors, getForm } from "../src/index.ts";
import { submissions } from "../src/internal.ts";

/** Without the types, which tests/fixtures/app/src/contract.ts checks. */
// biome-ignore lint/suspicious/noExplicitAny: any field.
const form = getForm as (...args: any[]) => any;

const order = { toString: () => "?_action=shop.order" };
const page = (error?: object, search = "") =>
	({
		locals: {},
		url: new URL(`http://localhost/order${search}`),
		getActionResult: () => error && { error },
	}) as unknown as AstroGlobal;
const invalid = (...issues: { path: string[]; message: string }[]) => ({
	type: "AstroActionInputError",
	issues,
});

test("the form posts to the page it is on, and keeps its query", () => {
	const f = form(order, page(undefined, "?ref=a&_action=other"));
	expect(f.action).toBe("?ref=a&_action=shop.order");
	expect([f.method, f.enctype]).toEqual(["post", undefined]);
	// Without `action`, which a form for another page changes: Astro would render it twice.
	expect(form(order, page(), { multipart: true }).attrs).toEqual({
		method: "post",
		enctype: "multipart/form-data",
	});
});

test("the values are the initial ones until the form is sent", () => {
	const f = form(order, page(), {
		initial: { plan: "a", count: 2, tags: ["x", "y"], news: true, ads: false },
	});
	expect(f.name.plan).toBe("plan");
	expect(f.option("plan", "b")).toBe("b");
	expect([f.value.plan, f.value.count, f.value.none]).toEqual([
		"a",
		"2",
		undefined,
	]);
	expect(f.values.tags).toEqual(["x", "y"]);
	expect([f.checked("tags", "y"), f.selected("plan", "b")]).toEqual([
		true,
		false,
	]);
	expect([f.checked("news"), f.checked("ads"), f.checked("none")]).toEqual([
		true,
		false,
		false,
	]);
	expect(f.name[Symbol.iterator]).toBeUndefined();
	expect(f.value.toString).toBeUndefined();
});

test("what was sent replaces all the initial values, in the form of its action only", () => {
	const sent = page();
	submissions.set(sent.locals, {
		name: "shop.order",
		values: new Map([["plan", ["b"]]]),
	});
	const options = { initial: { plan: "a", news: true } };
	const f = form(order, sent, options);
	expect([f.value.plan, f.checked("news")]).toEqual(["b", false]);
	const other = form({ toString: () => "?_action=other" }, sent, options);
	expect([other.value.plan, other.checked("news")]).toEqual(["a", true]);
});

test("errors are of their fields, and those of none are the form's", () => {
	const f = form(
		order,
		page(
			invalid(
				{ path: ["zip"], message: "short" },
				{ path: ["zip"], message: "no zip" },
				{ path: [], message: "closed" },
			),
		),
	);
	expect([f.error.zip, f.errors.zip, f.error.plan, f.errors.plan]).toEqual([
		"short",
		["short", "no zip"],
		undefined,
		[],
	]);
	expect(f.formError).toBe("closed");
	expect(
		form(order, page(invalid({ path: ["zip"], message: "short" }))).formError,
	).toBeUndefined();
	const own = (code: string, message: string) =>
		form(order, page({ type: "AstroActionError", code, message })).formError;
	expect(own("CONFLICT", "taken")).toBe("taken");
	expect(own("FORBIDDEN", "")).toBe("FORBIDDEN");
	// Of what the action did not expect to throw, which is not for a visitor to read.
	expect(own("INTERNAL_SERVER_ERROR", "connect 10.0.3.12:5432")).toBe(
		"INTERNAL_SERVER_ERROR",
	);
	expect(form(order, page()).formError).toBeUndefined();
});

test("an action's own errors of its fields are as those of its schema", () => {
	const error = fieldErrors({
		email: "taken",
		zip: ["short", "no zip"],
		plan: undefined,
	});
	const f = form(order, page(error));
	expect([f.errors.email, f.errors.zip, f.errors.plan]).toEqual([
		["taken"],
		["short", "no zip"],
		[],
	]);
	expect(f.formError).toBeUndefined();
});

test("the issues of any validator are errors of the fields, without what was sent", () => {
	const error = fieldErrors([
		{ path: ["zip"], message: "short" },
		{ path: [{ key: "tags" }, { key: 0 }], message: "no tag" },
		// As Valibot's, which has more than the types tell.
		{ message: "closed", input: "secret" } as { message: string },
	]);
	const f = form(order, page(error));
	expect([f.error.zip, f.error.tags, f.formError]).toEqual([
		"short",
		"no tag",
		"closed",
	]);
	expect(JSON.stringify(error)).not.toContain("secret");
});

test("the tags that take only the names of the fields are plain ones", () => {
	const f = form(order, page());
	for (const { input, select, textarea, button } of [f, f.when("news")])
		expect([input, select, textarea, button]).toEqual([
			"input",
			"select",
			"textarea",
			"button",
		]);
});

test("a branch is active while its condition and those around it hold", () => {
	const f = form(order, page(), { initial: { method: "ship", fast: true } });
	const ship = f.when("method", "ship");
	expect(ship.active).toBe(true);
	expect(ship.attrs).toEqual({
		"data-branch": "method",
		"data-when": '["ship"]',
		hidden: false,
		disabled: false,
	});
	const any = f.when("method", ["pickup", "ship"]);
	expect([any.active, any.attrs["data-when"]]).toEqual([
		true,
		'["pickup","ship"]',
	]);
	expect(f.when("method", ["pickup", "locker"]).active).toBe(false);
	expect(ship.when("fast").active).toBe(true);
	const closed = f.when("method", "pickup").when("fast");
	expect(closed.active).toBe(false);
	expect(closed.attrs).toEqual({
		"data-branch": "fast",
		"data-when": undefined,
		hidden: true,
		disabled: true,
	});
});
