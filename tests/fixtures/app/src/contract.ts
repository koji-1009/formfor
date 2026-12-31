// What getForm takes and gives, by the types: each line after an @ts-expect-error fails to compile.

import { defineAction } from "astro:actions";
import { type } from "arktype";
import type { AstroGlobal } from "astro";
import { z } from "astro/zod";
import { fieldErrors, getForm } from "formfor";
import * as v from "valibot";

const handler = () => {};
const note = z.string().optional();
const shipping = z.object({
	method: z.literal("shipping"),
	zip: z.string(),
	note,
});
const pickup = z.object({
	method: z.literal(["pickup", "locker"]),
	storeId: z.string(),
	count: z.coerce.number().optional(),
	note,
});
const union = z.discriminatedUnion("method", [shipping, pickup]);

const order = defineAction({ accept: "form", input: union, handler });
const profile = defineAction({
	accept: "form",
	input: z.object({
		email: z.string(),
		plan: z.enum(["free", "paid"]),
		tags: z.array(z.enum(["a", "b"])),
		news: z.boolean(),
		terms: z.boolean().default(true),
	}),
	handler,
});
const upload = defineAction({
	accept: "form",
	input: z.object({ file: z.instanceof(File) }),
	handler,
});
const event = defineAction({
	accept: "form",
	input: z.object({
		on: z.coerce.date().optional(),
		until: z.string("Enter a date").pipe(z.coerce.date()),
		isOpen: z
			.boolean()
			.transform((v) => v)
			.optional(),
	}),
	handler,
});

export function accepted(page: AstroGlobal) {
	const f = getForm(order, page, { initial: { method: "pickup", count: 1 } });
	const name: "storeId" = f.when("method", "locker").name.storeId;
	const p = getForm(profile, page, { initial: { news: true } });
	const e = getForm(event, page, {
		initial: { on: "2026-12-30", until: "2026-12-31" },
	});
	getForm(upload, page, { multipart: true });
	getForm(order, page, { initial: { note: "n" } });
	getForm(
		defineAction({
			accept: "form",
			input: union.refine(() => true).transform((order) => order),
			handler,
		}),
		page,
	);
	return [
		name,
		p.checked("news"),
		p.checked("tags", "a"),
		p.selected("plan", "free"),
		p.when("news").when("plan", "paid").name.email,
		e.checked("isOpen"),
	];
}

export function fields(page: AstroGlobal) {
	const f = getForm(order, page);
	const p = getForm(profile, page);
	return [
		// @ts-expect-error of one variant
		f.name.zip,
		// @ts-expect-error of the other variant
		f.when("method", "pickup").name.zip,
		// @ts-expect-error no such variant
		f.when("method", "drone"),
		// @ts-expect-error no such value
		p.option("plan", "gold"),
		// @ts-expect-error not a checkbox
		p.checked("email"),
		// @ts-expect-error Astro gives the default for a box that is not checked
		p.checked("terms"),
		// @ts-expect-error the same
		p.when("terms"),
	];
}

export function whenAny(page: AstroGlobal) {
	const f = getForm(order, page);
	const picked = f.when("method", ["pickup", "locker"]);
	return [
		picked.name.storeId,
		f.when("method", ["shipping", "pickup"]).name.note,
		// @ts-expect-error of the other variant
		picked.name.zip,
		// @ts-expect-error of one of the two variants
		f.when("method", ["shipping", "pickup"]).name.zip,
		// @ts-expect-error one is no variant
		f.when("method", ["pickup", "drone"]),
		// @ts-expect-error none would never be open
		f.when("method", []),
	];
}

/** Tags are functions to the types, and strings to Astro. */
export function tags(page: AstroGlobal) {
	const f = getForm(order, page);
	const picked = f.when("method", "pickup");
	f.input({ name: "note", value: f.value.note, "data-x": 1, required: true });
	picked.select({ name: "storeId" });
	picked.textarea({ name: "note", rows: 3 });
	f.button({ name: "method", value: "shipping" });
	// @ts-expect-error no such field
	f.input({ name: "nota" });
	// @ts-expect-error of one variant
	f.input({ name: "zip" });
	// @ts-expect-error of the other variant
	picked.input({ name: "zip" });
	const name: string = "note";
	// @ts-expect-error may be any
	f.input({ name });
	// @ts-expect-error has none, and is not sent
	f.input({ type: "text" });
	// @ts-expect-error no such attribute
	f.input({ name: "note", valeu: "" });
}

export function errors(input: z.output<typeof union>) {
	const several = ["short", "no digits"];
	return [
		fieldErrors({ anything: "taken", other: several, none: undefined }),
		fieldErrors<typeof input>({ zip: "taken", storeId: several }),
		fieldErrors(union.safeParse(input).error?.issues ?? []),
		fieldErrors(v.safeParse(v.string(), input).issues ?? []),
		// @ts-expect-error of no variant
		fieldErrors<typeof input>({ zap: "taken" }),
		// @ts-expect-error no message
		fieldErrors({ zip: 1 }),
	];
}

export function options(page: AstroGlobal) {
	// @ts-expect-error a file needs multipart
	getForm(upload, page);
	const blob = z.object({ file: z.instanceof(Blob) });
	// @ts-expect-error the same
	getForm(defineAction({ accept: "form", input: blob, handler }), page);
	// @ts-expect-error no field is a file
	getForm(order, page, { multipart: true });
	// @ts-expect-error a field of another variant
	getForm(order, page, { initial: { method: "shipping", storeId: "1" } });
	// @ts-expect-error a field of a variant without the discriminator
	getForm(order, page, { initial: { storeId: "1", note: "n" } });
	// @ts-expect-error a date is given as its control has it, which a Date does not say
	getForm(event, page, { initial: { on: new Date() } });
}

export function schemas(page: AstroGlobal) {
	const a = z.object({ kind: z.literal("a") });
	const b = z.object({ kind: z.literal("b") });
	const form = <S extends z.ZodType>(input: S) =>
		defineAction({ accept: "form", input, handler: handler as never });
	const bare = defineAction({ accept: "form", handler });
	// @ts-expect-error takes JSON
	getForm(defineAction({ input: a, handler }), page);
	// @ts-expect-error the same, without a schema of its own
	getForm(defineAction({ handler }), page, { schema: a });
	// @ts-expect-error has no schema
	getForm(bare, page);
	// @ts-expect-error has one, from which this may differ
	getForm(form(a), page, { schema: a });
	// @ts-expect-error it takes anything
	getForm(form(z.preprocess((v) => v, a)), page);
	// @ts-expect-error it takes nothing too
	getForm(form(a.optional()), page);
	// @ts-expect-error a field is an object
	getForm(form(z.object({ card: z.object({ name: z.string() }) })), page);
	// @ts-expect-error the same, of a schema given here
	getForm(bare, page, { schema: v.object({ card: v.object({}) }) });
	// @ts-expect-error the values of a field are objects
	getForm(form(z.object({ cards: z.array(a) })), page);
	// @ts-expect-error a form sends no Date
	getForm(form(z.object({ on: z.date() })), page);
	// @ts-expect-error nor true, but "on"
	getForm(form(z.object({ terms: z.literal(true) })), page);
	// The same helper with those that can have a form: what fails above is not the helper.
	getForm(form(z.discriminatedUnion("kind", [a, b])), page);
	getForm(form(z.looseObject({ email: z.string() })), page).name.email;
	// @ts-expect-error it lets others in, but does not have them
	getForm(form(z.looseObject({ email: z.string() })), page).name.mail;
	getForm(
		form(
			z.object({
				kind: z.literal("a").or(z.literal("")).nullish(),
				count: z.number().nullable().default(1),
				ids: z.array(z.number()).optional(),
				terms: z.boolean().refine((v) => v, "Agree"),
				json: z.preprocess((v) => JSON.parse(String(v)), a),
				none: z.undefined(),
			}),
		),
		page,
	);
}

export function coerced(page: AstroGlobal) {
	const input = z.object({
		day: z.coerce.date().transform((day) => day.getTime()),
		price: z.coerce
			.number()
			.transform((price) => ({ price }))
			.optional(),
		size: z.preprocess((v) => v || undefined, z.enum(["s", "m"]).optional()),
	});
	const action = defineAction({ accept: "form", input, handler });
	getForm(action, page, {
		initial: { day: "2026-12-30", price: 12 },
	}).selected("size", "s");
	// @ts-expect-error a control has no Date
	getForm(action, page, { initial: { day: new Date() } });
}

/** An action without `input` has its schema given here, of any validator with Standard Schema. */
export function given(page: AstroGlobal) {
	const action = defineAction({ accept: "form", handler });
	const byZod = getForm(action, page, { schema: union });
	const byValibot = getForm(action, page, {
		schema: v.variant("method", [
			v.object({ method: v.literal("shipping"), zip: v.string() }),
			v.object({
				method: v.picklist(["pickup", "locker"]),
				storeId: v.string(),
				gift: v.boolean(),
				wrap: v.optional(v.boolean(), true),
			}),
		]),
		initial: { method: "pickup", gift: true, wrap: true },
	});
	const byArkType = getForm(action, page, {
		schema: type({ method: "'shipping'", zip: "string" }).or({
			method: "'pickup' | 'locker'",
			storeId: "string",
			gift: "boolean",
		}),
		initial: { method: "locker", storeId: "1" },
	});
	const file = v.object({ file: v.file() });
	getForm(action, page, { schema: file, multipart: true });
	// @ts-expect-error a file needs multipart
	getForm(action, page, { schema: file });
	// @ts-expect-error a field of a variant without the discriminator
	getForm(action, page, { schema: union, initial: { storeId: "1" } });
	return [
		byZod.when("method", "locker").name.storeId,
		byValibot.when("method", ["pickup", "locker"]).checked("gift"),
		byArkType.when("method", "pickup").checked("gift"),
		// @ts-expect-error of the other variant
		byZod.when("method", "locker").name.zip,
		// @ts-expect-error of the other variant
		byValibot.when("method", "shipping").name.storeId,
		// @ts-expect-error a box that is not checked gets the default
		byValibot.when("method", "pickup").checked("wrap"),
		// @ts-expect-error no such variant
		byArkType.when("method", "drone"),
	];
}
