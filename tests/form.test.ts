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
	// Without `action`, of which a form may have its own: Astro would render it twice.
	expect(f.attrs).toEqual({ method: "post", enctype: undefined });
	expect(form(order, page(), { multipart: true }).attrs).toEqual({
		method: "post",
		enctype: "multipart/form-data",
	});
});

test.each([
	["/login", "/login?_action=shop.order"],
	["/login?next=/a?b", "/login?next=%2Fa%3Fb&_action=shop.order"],
	["/login?_action=other#form", "/login?_action=shop.order#form"],
	["/login#a?b", "/login?_action=shop.order#a?b"],
	["../login", "../login?_action=shop.order"],
	["", "?_action=shop.order"],
])(
	"the form posts to `to`, %j, without the query of the page it is on",
	(to, action) => {
		expect(form(order, page(undefined, "?ref=a"), { to }).action).toBe(action);
	},
);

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
	expect([f.option("count", 2), f.selected("count", 2)]).toEqual([2, true]);
	expect(f.checked("count", 3)).toBe(false);
	expect([f.checked("news"), f.checked("ads"), f.checked("none")]).toEqual([
		true,
		false,
		false,
	]);
	expect(f.name[Symbol.iterator]).toBeUndefined();
	expect(f.value.toString).toBeUndefined();
	// Only the errors are listed.
	expect(Object.keys(f.value)).toEqual([]);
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
				{ path: [], message: "late" },
			),
		),
	);
	expect([f.error.zip, f.errors.zip, f.error.plan, f.errors.plan]).toEqual([
		"short",
		["short", "no zip"],
		undefined,
		[],
	]);
	expect([f.formError, f.formErrors]).toEqual(["closed", ["closed", "late"]]);
	expect(f.errors.undefined).toEqual([]);
	const one = form(order, page(invalid({ path: ["zip"], message: "short" })));
	expect([one.formError, one.formErrors]).toEqual([undefined, []]);
	const own = (code: string, message: string) => {
		const f = form(order, page({ type: "AstroActionError", code, message }));
		expect(f.formErrors).toEqual([f.formError]);
		return f.formError;
	};
	expect(own("CONFLICT", "taken")).toBe("taken");
	expect(own("FORBIDDEN", "")).toBe("FORBIDDEN");
	// Of what the action did not expect to throw, which is not for a visitor to read.
	expect(own("INTERNAL_SERVER_ERROR", "connect 10.0.3.12:5432")).toBe(
		"INTERNAL_SERVER_ERROR",
	);
	expect(form(order, page()).formError).toBeUndefined();
});

test("the errors can be listed, as for a summary of them", () => {
	const error = invalid(
		{ path: ["zip"], message: "short" },
		{ path: ["zip"], message: "no zip" },
		{ path: ["plan"], message: "none" },
		{ path: [], message: "closed" },
	);
	const f = form(order, page(error));
	for (const { error, errors } of [f, f.when("news")]) {
		expect(Object.entries(errors)).toEqual([
			["zip", ["short", "no zip"]],
			["plan", ["none"]],
		]);
		expect({ ...error }).toEqual({ zip: "short", plan: "none" });
	}
	expect(Object.keys(form(order, page()).errors)).toEqual([]);
});

test("an error of no message, which would show nothing, cannot be thrown", () => {
	for (const errors of [{}, { zip: undefined }, { zip: [] }])
		expect(() => fieldErrors(errors)).toThrow(
			new TypeError("[formfor] fieldErrors() was given no message."),
		);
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
	// By strings, as syncBranches has them of the form.
	const second = form(order, page(), { initial: { step: 2 } }).when("step", 2);
	expect([second.active, second.attrs["data-when"]]).toEqual([true, '["2"]']);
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
