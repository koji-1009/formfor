import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { type } from "arktype";
import { z } from "astro/zod";
import * as v from "valibot";
import { expect, test } from "vitest";
import { defineFormAction } from "../src/index.ts";
import { omitted } from "../src/internal.ts";

const file = new File(["a"], "a.txt");
/** What a browser sends of a file input with none chosen. */
const noFile = new File([], "");

function sent(values: Record<string, unknown>) {
	const data = new FormData();
	for (const [name, value] of Object.entries(values))
		for (const one of [value].flat())
			data.append(name, one instanceof File ? one : String(one));
	return data;
}

/** What the handler gets of a form, or the messages of its fields. */
async function send(
	input: unknown,
	values: Record<string, unknown>,
	locals = {},
) {
	// Without the types, which tests/fixtures/app/src/contract.ts checks, on the stub of Astro.
	const action = defineFormAction({
		input: input as z.ZodObject,
		handler: (input) => input,
	}) as unknown as (sent: FormData, context: object) => Promise<unknown>;
	try {
		return await action(sent(values), { locals });
	} catch (error) {
		const { issues } = error as {
			issues: { path: string[]; message: string }[];
		};
		return issues.map(({ path, message }) => [path.join("."), message]);
	}
}

/** The same form for each validator: a union of variants, by one value or several. */
const orders = {
	Zod: z.discriminatedUnion("method", [
		z.object({ method: z.literal("ship"), zip: z.string() }),
		z.object({
			method: z.enum(["pickup", "locker"]),
			count: z.number(),
			note: z.string().optional(),
			tags: z.array(z.string()),
			gift: z.boolean(),
			receipt: z.instanceof(File).optional(),
		}),
	]),
	Valibot: toStandardJsonSchema(
		v.variant("method", [
			v.object({ method: v.literal("ship"), zip: v.string() }),
			v.object({
				method: v.picklist(["pickup", "locker"]),
				count: v.number(),
				note: v.optional(v.string()),
				tags: v.array(v.string()),
				gift: v.boolean(),
				receipt: v.optional(v.file()),
			}),
		]),
	),
	// Of a variant by several values, ArkType tells what is wrong for no one field.
	ArkType: type({ method: "'ship'", zip: "string" })
		.or({ method: "'pickup'", zip: "string" })
		.or({
			method: "'locker'",
			count: "number",
			"note?": "string",
			tags: "string[]",
			gift: "boolean",
			"receipt?": "File",
		}),
};

test.each(Object.entries(orders))(
	"the handler gets what a schema of %s makes of a form",
	async (_, order) => {
		const pickup = { method: "locker", count: "2" };
		expect(
			await send(order, {
				...pickup,
				note: "",
				tags: ["a", "b"],
				gift: "on",
				receipt: file,
			}),
		).toEqual({
			method: "locker",
			count: 2,
			tags: ["a", "b"],
			gift: true,
			receipt: file,
		});
		expect(await send(order, { ...pickup, receipt: noFile })).toEqual({
			method: "locker",
			count: 2,
			tags: [],
			gift: false,
		});
		expect(await send(order, { method: "ship", zip: "1" })).toEqual({
			method: "ship",
			zip: "1",
		});
		expect(await send(order, { method: "ship", zip: "" })).toEqual([
			["zip", expect.any(String)],
		]);
		expect(await send(order, { ...pickup, count: "two" })).toEqual([
			["count", expect.any(String)],
		]);
		for (const values of [{}, { method: "drone" }])
			expect(await send(order, values)).toEqual([
				["method", expect.any(String)],
			]);
	},
);

test("an empty field is a missing one, for the message of its own type", async () => {
	const zod = z.object({
		name: z.string("Enter a name"),
		on: z.coerce.date("Enter a date"),
		count: z.coerce.number("Enter a number"),
		photo: z.instanceof(File, { error: "Choose a photo" }),
		nick: z.string().nullable(),
	});
	const empty = { name: "", on: "", count: "", photo: noFile, nick: "" };
	expect(await send(zod, empty)).toEqual([
		["name", "Enter a name"],
		["on", "Enter a date"],
		["count", "Enter a number"],
		["photo", "Choose a photo"],
	]);
	const valibot = v.object({ name: v.string("Enter a name") });
	expect(await send(toStandardJsonSchema(valibot), {})).toEqual([
		["name", "Enter a name"],
	]);
	expect(await send(z.object({ nick: z.string().nullable() }), {})).toEqual({
		nick: null,
	});
	// Unless it is a value that the schema has.
	const size = z.object({ size: z.enum(["", "s"]) });
	expect(await send(size, { size: "" })).toEqual({ size: "" });
});

test("a file that is empty, or has no name, is one all the same", async () => {
	const input = z.object({ doc: z.instanceof(File) });
	for (const doc of [new File([], "a.txt"), new File(["a"], "")])
		expect(await send(input, { doc })).toEqual({ doc });
});

test("a box that is not checked is false, whatever its default", async () => {
	const input = z.object({
		news: z.boolean().default(true),
		ads: z
			.boolean()
			.optional()
			.transform((is) => is),
		terms: z.literal(true, "Agree"),
	});
	expect(await send(input, { terms: "on", ads: "true" })).toEqual({
		news: false,
		ads: true,
		terms: true,
	});
	expect(await send(input, { news: "false" })).toEqual([["terms", "Agree"]]);
});

test("a field is made what its schema takes, however that is written", async () => {
	const Size = z.enum(["s", "m"]).meta({ id: "Size" });
	const input = z.object({
		size: Size,
		color: z.enum(["red", "blue"]).nullable(),
		shape: z.literal(["round", null]),
		seats: z.int(),
		floor: z.literal([1, 2]),
		ids: z.array(z.number()).readonly(),
		photos: z.array(z.file()),
		code: z.union([z.number(), z.string()]),
		mark: z.union([z.number(), z.boolean()]),
		price: z.preprocess((value) => value, z.number()),
		day: z.string().pipe(z.coerce.date()),
		json: z.unknown().transform((value) => JSON.parse(String(value))),
	});
	const values = {
		size: "s",
		color: "red",
		shape: "",
		seats: "3",
		floor: "2",
		ids: ["1", "2"],
		photos: [file, noFile],
		code: "007",
		mark: "on",
		price: "1.5",
		day: "2026-12-30",
		json: "[1]",
	};
	expect(await send(input, values)).toEqual({
		size: "s",
		color: "red",
		shape: null,
		seats: 3,
		floor: 2,
		ids: [1, 2],
		photos: [file],
		code: "007",
		mark: true,
		price: 1.5,
		day: new Date("2026-12-30"),
		json: [1],
	});
	const lists = z.object({
		either: z.union([z.array(z.number()), z.array(z.string())]),
	});
	expect(await send(lists, { either: ["1", "a"] })).toEqual({
		either: ["1", "a"],
	});
	expect(await send(type({ any: "unknown[]" }), { any: ["1"] })).toEqual({
		any: ["1"],
	});
	// An empty one keeps its place, as those beside it may be of another field's.
	const ids = z.object({ ids: z.array(z.number("No id")) });
	expect(await send(ids, { ids: ["1", "", "3"] })).toEqual([
		["ids.1", "No id"],
	]);
});

test("a field of several types is made the one that fits what was sent", async () => {
	const input = z.object({
		email: z.email().or(z.literal("")),
		size: z.number().or(z.literal(["all", ""])),
		count: z.number().or(z.undefined()),
		news: z.boolean().or(z.undefined()),
		json: z.json(),
	});
	const values = { email: "", size: "5", count: "5", news: "on", json: "1" };
	expect(await send(input, values)).toEqual({
		email: "",
		size: 5,
		count: 5,
		news: true,
		json: ["1"],
	});
	expect(await send(input, { ...values, size: "all" })).toMatchObject({
		size: "all",
	});
	expect(await send(input, { ...values, size: "" })).toMatchObject({
		size: "",
	});
	const valibot = v.object({ count: v.union([v.number(), v.undefined()]) });
	expect(await send(toStandardJsonSchema(valibot), { count: "5" })).toEqual({
		count: 5,
	});
	const arktype = type({ count: "number | undefined" });
	expect(await send(arktype, { count: "5" })).toEqual({ count: 5 });
	// A box that is not checked, though the field takes more than a boolean.
	const box = z.object({ news: z.boolean().or(z.undefined()) });
	expect(await send(box, {})).toEqual({ news: false });
	// Beside its type, the limits of one are no types of it.
	const limits = [{ maximum: 2 }, { minimum: 5 }];
	const outside = z.object({ n: z.number().meta({ anyOf: limits }) });
	expect(await send(outside, { n: "5" })).toEqual({ n: 5 });
});

test("a field that takes one value has the first of those sent", async () => {
	const input = z.object({
		name: z.string(),
		// Its JSON Schema has a type and, for the two patterns, an `allOf`.
		code: z.string().regex(/^./).regex(/.$/),
		// That of a class has none.
		doc: z.string().or(z.instanceof(File)),
	});
	const two = ["a", "b"];
	expect(await send(input, { name: two, code: two, doc: two })).toEqual({
		name: "a",
		code: "a",
		doc: "a",
	});
});

test("a number of spaces alone is a missing one, and a string of them is not", async () => {
	const input = z.object({ count: z.number("No count"), name: z.string() });
	expect(await send(input, { count: " ", name: " " })).toEqual([
		["count", "No count"],
	]);
});

test("a boolean by a select may be empty, and a box that takes true alone may be left out", async () => {
	const answer = z.object({
		is: z.boolean().nullable(),
		was: z.boolean().optional(),
	});
	expect(await send(answer, { is: "", was: "" })).toEqual({ is: null });
	expect(await send(answer, { is: "false" })).toEqual({
		is: false,
		was: false,
	});
	const box = z.object({
		a: z.literal(true).optional(),
		b: z.literal(true).nullable(),
	});
	expect(await send(box, {})).toEqual({ b: null });
	expect(await send(box, { a: "on", b: "on" })).toEqual({ a: true, b: true });
	expect(await send(type({ "t?": "true" }), {})).toEqual({});
});

test("a list with nothing chosen is empty, or missing where the schema takes no empty one", async () => {
	const some = z.array(z.string()).min(1, "Choose one");
	const input = z.object({
		plain: z.array(z.string()).default(["a"]),
		optional: some.optional(),
		preset: some.default(["a"]),
		nullable: some.nullable(),
	});
	expect(await send(input, {})).toEqual({
		plain: [],
		preset: ["a"],
		nullable: null,
	});
	expect(await send(z.object({ some }), {})).toEqual([["some", "Choose one"]]);
	expect(await send(z.object({ some }), { some: ["a"] })).toEqual({
		some: ["a"],
	});
	const either = z.union([z.array(z.number()).min(1), z.array(z.string())]);
	expect(await send(z.object({ either: either.optional() }), {})).toEqual({
		either: [],
	});
});

test("where a union is not told, a list is missing as all its variants have it", async () => {
	const some = z.array(z.string()).min(1, "Choose one");
	const beside = z
		.object({ some })
		.and(
			z.union([z.object({ email: z.string() }), z.object({ tel: z.string() })]),
		);
	expect(await send(beside, { email: "a", tel: "1" })).toEqual([
		["some", "Choose one"],
	]);
	const inOne = z.union([
		z.object({ some }),
		z.object({ some: some.optional() }),
	]);
	expect(await send(inOne, {})).toEqual({});
});

test("a field of any type has all that is sent", async () => {
	const input = z.looseObject({
		set: z.preprocess((all) => new Set(all as string[]), z.set(z.string())),
	});
	expect(
		await send(input, { set: ["1", "2"], more: ["a", "b"], one: "c" }),
	).toEqual({ set: new Set(["1", "2"]), more: ["a", "b"], one: "c" });
	const nullable = z.object({ set: input.shape.set.nullable() });
	expect(await send(nullable, { set: ["1", "2"] })).toEqual({
		set: new Set(["1", "2"]),
	});
});

test("a record has its boxes that are not checked", async () => {
	const input = z.record(z.enum(["a", "b"]), z.boolean());
	expect(await send(input, { a: "on" })).toEqual({ a: true, b: false });
});

test("a union may be told by a box, or by the fields that were sent", async () => {
	const gift = z.union([
		z.strictObject({ gift: z.literal(true), n: z.number() }),
		z.strictObject({ gift: z.literal(false), n: z.string() }),
		z.strictObject({ gift: z.literal(false), m: z.string() }),
	]);
	expect(await send(gift, { gift: "on", n: "3" })).toEqual({
		gift: true,
		n: 3,
	});
	expect(await send(gift, { n: "3" })).toEqual({ gift: false, n: "3" });
	expect(await send(gift, { m: "3" })).toEqual({ gift: false, m: "3" });
	const either = z.union([
		z.object({ n: z.number() }),
		z.object({ n: z.string() }),
	]);
	expect(await send(either, { n: "a" })).toEqual({ n: "a" });
});

test("a union told by the fields that were sent has the types of that variant", async () => {
	const phone = z.object({ phone: z.string(), n: z.string() });
	const required = z.union([
		z.object({ email: z.string(), n: z.number() }),
		phone,
	]);
	expect(await send(required, { email: "a", n: "3" })).toEqual({
		email: "a",
		n: 3,
	});
	const optional = z.union([
		z.object({ email: z.string().optional(), n: z.number() }),
		phone,
	]);
	expect(await send(optional, { phone: "1", n: "3" })).toEqual({
		phone: "1",
		n: "3",
	});
});

test("a union may be told by a field that takes null, or a type beside its options", async () => {
	const nullable = z.union([
		z.object({ k: z.literal("a").nullable(), n: z.string() }),
		z.object({ k: z.literal("b"), n: z.number() }),
	]);
	expect(await send(nullable, { k: "b", n: "3" })).toEqual({ k: "b", n: 3 });
	const none = z.union([
		z.object({ k: z.literal("a").nullable(), n: z.number() }),
		z.object({ k: z.literal("b"), n: z.string() }),
	]);
	expect(await send(none, { n: "3" })).toEqual({ k: null, n: 3 });
	const mixed = z.union([
		z.object({ k: z.literal("a").or(z.number()), n: z.number() }),
		z.object({ k: z.literal("b"), n: z.string() }),
	]);
	expect(await send(mixed, { k: "5", n: "3" })).toEqual({ k: 5, n: 3 });
});

test("a wrong option beside a union, or in a variant, is wrong alone", async () => {
	const beside = v.intersect([
		v.object({ name: v.string(), size: v.picklist(["s", "m"], "No size") }),
		v.variant("k", [
			v.object({ k: v.literal("a"), n: v.number() }),
			v.object({ k: v.literal("b"), n: v.string() }),
		]),
	]);
	const values = { name: "Ann", k: "a", n: "1" };
	expect(
		await send(toStandardJsonSchema(beside), { ...values, size: "xl" }),
	).toEqual([["size", "No size"]]);
	expect(
		await send(toStandardJsonSchema(beside), { ...values, size: "s" }),
	).toEqual({ ...values, n: 1, size: "s" });
	const inside = z.discriminatedUnion("k", [
		z.object({ size: z.enum(["s"], "No size"), k: z.literal("a") }),
		z.object({ k: z.literal("b") }),
	]);
	expect(await send(inside, { k: "a", size: "xl" })).toEqual([
		["size", "No size"],
	]);
});

test("a wrong option in a union within a union is wrong alone", async () => {
	const input = z.discriminatedUnion("k", [
		z.discriminatedUnion("j", [
			z.object({
				k: z.literal("a"),
				size: z.enum(["s"], "No size"),
				j: z.literal("1"),
				n: z.number(),
			}),
			z.object({ k: z.literal("a"), j: z.literal("2"), n: z.string() }),
		]),
		z.object({ k: z.literal("b") }),
	]);
	expect(await send(input, { k: "a", size: "xl", j: "1", n: "3" })).toEqual([
		["size", "No size"],
	]);
});

/** A body of 1 MiB, which is Astro's limit, may have as many: each is looked at once. */
test("a form of very many fields is read and refused at once", async () => {
	const many = Array.from({ length: 100_000 }, (_, i) => String(i));
	const names = Object.fromEntries(many.map((name) => [`n${name}`, "x"]));
	expect(
		Object.keys((await send(z.looseObject({}), names)) as object),
	).toHaveLength(many.length);
	const passwords = z.object({ passwords: z.array(z.literal("a")) });
	expect(await send(passwords, { passwords: many })).toHaveLength(many.length);
});

test("a schema may be named by any id", async () => {
	const input = z.object({
		a: z.number().meta({ id: "x/y" }),
		b: z.number().meta({ id: "x~1y%" }),
	});
	expect(await send(input, { a: "1", b: "2" })).toEqual({ a: 1, b: 2 });
});

test("a field may take what the whole schema does", async () => {
	const input = z.object({
		name: z.string(),
		get parent() {
			return z.union([z.string(), input]).optional();
		},
	});
	const values = { name: "a", parent: "b" };
	expect(await send(input, values)).toEqual(values);
});

test("a field of a name that every object has is refused as any other", async () => {
	const counts = z.record(z.string(), z.number("No number"));
	expect(await send(counts, { a: "x" })).toEqual([["a", "No number"]]);
	for (const name of ["toString", "constructor"])
		expect(await send(counts, { [name]: "x" })).toEqual([["", "No number"]]);
});

test("a union may have fields beside it, options by reference, and be told by no field", async () => {
	const Paid = z
		.object({ plan: z.literal("paid"), seats: z.number() })
		.meta({ id: "Paid" });
	const input = z
		.object({ email: z.string(), terms: z.literal(true).nullable() })
		.and(
			z.discriminatedUnion("plan", [
				z.object({ plan: z.literal("free"), seats: z.string() }),
				Paid,
			]),
		);
	expect(
		await send(input, { email: "a", plan: "paid", seats: "3", terms: "on" }),
	).toEqual({ email: "a", plan: "paid", seats: 3, terms: true });
	const either = z.union([
		z.object({ email: z.string() }),
		z.object({ phone: z.string() }),
	]);
	expect(await send(either, { phone: "1" })).toEqual({ phone: "1" });
});

test("of an intersection, a missing field has the message of its own type", async () => {
	const input = v.intersect([
		v.object({ a: v.string("No a") }),
		v.object({ b: v.string("No b") }),
	]);
	expect(await send(toStandardJsonSchema(input), {})).toEqual([
		["a", "No a"],
		["b", "No b"],
	]);
});

test("a loose object has the other fields that the form sends", async () => {
	const values = { name: "a", toString: "b", list: "1" };
	const loose = z.looseObject({ name: z.string() });
	expect(Object.entries((await send(loose, values)) as object)).toEqual([
		["name", "a"],
		["toString", "b"],
		["list", "1"],
	]);
	const counts = z.record(z.string(), z.number());
	expect(await send(counts, { a: "1", b: "2" })).toEqual({ a: 1, b: 2 });
	const beside = z
		.record(z.string(), z.string())
		.and(z.object({ name: z.string() }));
	expect(await send(beside, { name: "a", b: "c" })).toEqual({
		name: "a",
		b: "c",
	});
	expect(await send(z.object({ name: z.string() }), values)).toEqual({
		name: "a",
	});
	expect(
		await send(type({ name: "string", "[string]": "unknown" }), values),
	).toMatchObject({ list: "1" });
});

const a = z.string();
test.each([
	["a loose object", z.looseObject({ a })],
	["a type for the rest", z.object({ a }).catchall(z.file())],
	[
		"a pattern of their names",
		z
			.object({ a })
			.and(z.record(z.templateLiteral(["photo-", z.number()]), z.file())),
	],
	["a loose object of Valibot", toStandardJsonSchema(v.looseObject({}))],
	["the rest of ArkType", type({ a: "string", "[string]": "unknown" })],
])(
	"files of fields that the schema does not name are had by %s",
	async (_, input) => {
		const values = { a: "x", "photo-1": file, "photo-2": noFile };
		expect(await send(input, values)).toEqual({ a: "x", "photo-1": file });
	},
);

test("a file of a field that the schema does not name is refused at it", async () => {
	const input = z.object({}).catchall(z.file("Choose a photo"));
	expect(await send(input, { "photo-1": "a.txt" })).toEqual([
		["photo-1", "Choose a photo"],
	]);
	// One that takes no others does not have it.
	expect(await send(z.object({ a }), { a: "x", "photo-1": file })).toEqual({
		a: "x",
	});
});

const text = z.string();
const orEmpty = text.or(z.literal(""));
const some = z.array(text.optional());
test.each([
	["an empty string", orEmpty.optional(), { memo: "" }, {}],
	["an array", some, { memo: [undefined] }, { memo: [] }],
	["null, which both are", text.nullish(), { memo: null }, { memo: null }],
])(
	"a field sent empty is told from one not sent by %s",
	async (_, memo, empty, unsent) => {
		const input = z.object({ memo });
		expect(await send(input, { memo: "" })).toStrictEqual(empty);
		expect(await send(input, {})).toStrictEqual(unsent);
	},
);

const rest = z.object({});
test.each([
	["a loose object", z.looseObject({}), {}],
	["null", rest.catchall(text.nullable()), { memo: null }],
	["an empty string", rest.catchall(orEmpty), { memo: "" }],
	["an array", rest.catchall(some), { memo: [undefined] }],
	[
		"null of Valibot",
		toStandardJsonSchema(v.objectWithRest({}, v.nullable(v.string()))),
		{ memo: null },
	],
	["null of ArkType", type({ "[string]": "string | null" }), { memo: null }],
])(
	"of the fields a schema does not name, one sent empty is, by %s, %o",
	async (_, input, empty) => {
		expect(await send(input, { memo: "" })).toStrictEqual(empty);
		expect(await send(input, {})).toStrictEqual({});
	},
);

test("an array that takes no missing value refuses an empty field", async () => {
	const input = z.object({ memo: z.array(z.string("No memo")) });
	expect(await send(input, { memo: "" })).toEqual([["memo.0", "No memo"]]);
});

const looseZod = z.looseObject({ a: z.string() });
const looseValibot = v.looseObject({ a: v.string() });
test.each([
	["Zod beside another", looseZod.and(z.looseObject({ b: z.literal("2") }))],
	["Zod beside one that is not", looseZod.and(z.object({ b: z.string() }))],
	[
		"Zod beside a union",
		looseZod.and(
			z.union([
				z.object({ b: z.literal("1") }),
				z.object({ b: z.literal("2") }),
			]),
		),
	],
	["Valibot", toStandardJsonSchema(looseValibot)],
	[
		"Valibot in a pipe",
		toStandardJsonSchema(
			v.pipe(
				looseValibot,
				v.check(() => true),
			),
		),
	],
	[
		"Valibot beside another",
		toStandardJsonSchema(
			v.intersect([looseValibot, v.object({ b: v.string() })]),
		),
	],
])("a loose object of %s has the other fields too", async (_, input) => {
	const values = { a: "1", b: "2", c: "3" };
	expect(await send(input, values)).toEqual(values);
});

test("beside a loose object, the other fields are of the type another has for them", async () => {
	const n = z.number();
	const input = z.looseObject({ a: n }).and(z.object({ b: n }).catchall(n));
	const values = { a: "1", b: "2", c: "3" };
	expect(await send(input, values)).toEqual({ a: 1, b: 2, c: 3 });
});

const untold = z.object({ a: z.any() });
const numbers = z.object({}).catchall(z.number());
test.each([
	["before", untold.and(numbers)],
	["after", numbers.and(untold)],
])(
	"a field of any type %s an object is of the type that has for the others",
	async (_, input) => {
		expect(await send(input, { a: "1" })).toEqual({ a: 1 });
	},
);

test("a field that an object names is not of the type it has for the others", async () => {
	const named = z.object({ a: z.number() }).catchall(z.string());
	const values = { a: "1", b: "2" };
	expect(await send(untold.and(named), values)).toEqual({ a: 1, b: "2" });
});

test("a choice tells its variant beside an object that takes any others", async () => {
	const choice = z.union([
		z.object({ a: z.literal("1"), b: z.number() }),
		z.object({ a: z.literal("2"), b: z.string() }),
	]);
	const input = choice.and(z.record(z.string(), z.any()));
	expect(await send(input, { a: "1", b: "2" })).toEqual({ a: "1", b: 2 });
});

test.each([
	["a strict object of Zod", z.strictObject({ a: z.string() })],
	[
		"a strict object of Valibot",
		toStandardJsonSchema(v.strictObject({ a: v.string() })),
	],
	["ArkType, which would keep them", type({ a: "string" })],
])("the other fields are left out for %s", async (_, input) => {
	expect(await send(input, { a: "1", c: "3" })).toEqual({ a: "1" });
});

test("what is wrong with no one field has no path", async () => {
	const input = type({ method: "'ship'", zip: "string" }).or({
		method: "'pickup' | 'locker'",
		count: "number",
	});
	expect(await send(input, { method: "ship" })).toEqual([
		["", expect.any(String)],
	]);
	const zod = z.object({ a: z.string() }).refine(() => false, "Closed");
	expect(await send(zod, { a: "1" })).toEqual([["", "Closed"]]);
	// Valibot's issue then has no path at all.
	const valibot = v.pipe(
		v.object({ a: v.string() }),
		v.check(() => false, "Closed"),
	);
	expect(await send(toStandardJsonSchema(valibot), { a: "1" })).toEqual([
		["", "Closed"],
	]);
});

test("what is wrong is told without what was sent, which may be a password", async () => {
	const password = 'hun"ter2';
	const digits = v.pipe(v.string(), v.digits());
	const valibot = toStandardJsonSchema(
		v.object({ password: digits, email: digits, note: v.string() }),
	);
	const values = { password, email: "a", note: "" };
	expect(await send(valibot, values)).toEqual([
		["password", 'Invalid digits: Received "..."'],
		["email", 'Invalid digits: Received "a"'],
		["note", expect.any(String)],
	]);
	const arktype = type({ password: "/^\\d$/" });
	expect(await send(arktype, { password })).toEqual([
		["password", 'password must be matched by ^\\d$ (was "...")'],
	]);
	const whole = type({ password: "string" }).narrow((_, ctx) =>
		ctx.mustBe("other"),
	);
	expect(await send(whole, { password })).toEqual([
		["", 'must be other (was {"password":"..."})'],
	]);
	const pin = type({ passwordPin: "number < 9" });
	expect(await send(pin, { passwordPin: "1234" })).toEqual([
		["passwordPin", expect.stringContaining("(was ...)")],
	]);
	const integer = v.object({ password: v.pipe(v.number(), v.integer()) });
	// As JavaScript writes them: 12.55, 1.5e-10.
	for (const password of ["12.55", "0.00000000015"])
		expect(await send(toStandardJsonSchema(integer), { password })).toEqual([
			["password", "Invalid integer: Received ..."],
		]);
	const small = v.object({ password: v.pipe(v.number(), v.maxValue(9)) });
	// And 1e+21.
	expect(
		await send(toStandardJsonSchema(small), { password: `1${"0".repeat(21)}` }),
	).toEqual([["password", "Invalid value: Expected <=9 but received ..."]]);
	const pins = type({ passwords: "number[]", n: "number" }).narrow((_, ctx) =>
		ctx.mustBe("other"),
	);
	expect(await send(pins, { passwords: ["12", "34"], n: "1234" })).toEqual([
		["", 'must be other (was {"n":1234,"passwords":[...,...]})'],
	]);
	const list = type({ passwords: "/^\\d$/[]" });
	expect(await send(list, { passwords: ["1", "ab"] })).toEqual([
		["passwords.1", expect.stringContaining('(was "...")')],
	]);
	const action = defineFormAction({ input: valibot, handler: () => {} });
	const run = action as unknown as (...given: unknown[]) => Promise<unknown>;
	const error = await run(sent(values), { locals: {} }).catch((err) => err);
	expect((error as { issues: object[] }).issues[0]).toStrictEqual({
		code: "custom",
		path: ["password"],
		message: 'Invalid digits: Received "..."',
	});
});

test("the messages are without the values that prg() is told to omit", async () => {
	const input = type({ card: "/^\\d$/", password: "/^\\d$/" });
	const locals = {};
	omitted.set(locals, (name) => name === "card");
	expect(await send(input, { card: "a", password: "b" }, locals)).toEqual([
		["card", expect.stringContaining('(was "...")')],
		["password", expect.stringContaining('(was "b")')],
	]);
});
