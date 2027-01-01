// What formfor takes and gives, by the types: each line after an @ts-expect-error fails to compile.

import { defineAction } from "astro:actions";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { type } from "arktype";
import type { AstroGlobal } from "astro";
import type { HTMLAttributes } from "astro/types";
import { z } from "astro/zod";
import {
	defineFormAction,
	type Fields,
	type Form,
	fieldErrors,
	getForm,
} from "formfor";
import * as v from "valibot";

const handler = () => {};
const note = z.string().optional();
const shipping = z.object({
	method: z.literal("shipping"),
	zip: z.string(),
	note,
});
const pickup = z.object({
	method: z.enum(["pickup", "locker"]),
	storeId: z.string(),
	count: z.coerce.number().optional(),
	note,
});
const union = z.discriminatedUnion("method", [shipping, pickup]);

const order = defineFormAction({ input: union, handler });
const profile = defineFormAction({
	input: z.object({
		email: z.string(),
		plan: z.enum(["free", "paid"]),
		tags: z.array(z.enum(["a", "b"])),
		news: z.boolean().default(true),
		terms: z.literal(true),
	}),
	handler,
});
const upload = defineFormAction({
	input: z.object({ file: z.instanceof(File) }),
	handler,
});
const event = defineFormAction({
	input: z.object({
		on: z.coerce.date().optional(),
		until: z.string("Enter a date").pipe(z.coerce.date()),
		isOpen: z
			.boolean()
			.optional()
			.transform((v) => v),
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
	getForm(upload, page, { multipart: true, to: "/upload" });
	getForm(order, page, { initial: { note: "n" }, to: "/order" });
	const input = union.refine(() => true).transform((order) => order);
	getForm(defineFormAction({ input, handler }), page);
	return [
		name,
		p.checked("news"),
		p.checked("terms"),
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

/** The variants may be told apart by a number, or by a checkbox. */
export function choices(page: AstroGlobal) {
	const step = defineFormAction({
		input: z.discriminatedUnion("step", [
			z.object({ step: z.literal(1), a: z.string() }),
			z.object({
				step: z.literal([2, 3]),
				b: z.string(),
				ids: z.array(z.number()),
			}),
		]),
		handler,
	});
	const s = getForm(step, page, { initial: { step: 2, b: "x" } });
	const second = s.when("step", [2, 3]);
	const gift = defineFormAction({
		input: z.discriminatedUnion("gift", [
			z.object({ gift: z.literal(true), to: z.string() }),
			z.object({ gift: z.literal(false) }),
		]),
		handler,
	});
	const g = getForm(gift, page, { initial: { gift: true, to: "x" } });
	return [
		s.option("step", 1),
		s.selected("step", 3),
		s.when("step", 1).name.a,
		second.name.b,
		second.checked("ids", 7),
		g.when("gift").name.to,
		// @ts-expect-error of one variant
		g.name.to,
		// @ts-expect-error no such value
		s.option("step", 4),
		// @ts-expect-error no such variant
		s.when("step", 4),
		// @ts-expect-error of the other variant
		second.name.a,
		// @ts-expect-error a field of another variant
		getForm(gift, page, { initial: { gift: false, to: "x" } }),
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

/** The handler has what the schema gives, and Astro what the handler does. */
export async function handled({ callAction, getActionResult }: AstroGlobal) {
	const action = defineFormAction({
		input: z.object({ count: z.string().transform(Number) }),
		handler: async ({ count }, { cookies }) => {
			// @ts-expect-error is a number
			count.trim();
			return { count, cookies: [...cookies.headers()] };
		},
	});
	const { data, error } = await callAction(action, new FormData());
	const count: number | undefined = data?.count;
	const again: number | undefined = getActionResult(action)?.data?.count;
	// @ts-expect-error has no such value
	return [error?.code, count, again, data?.total];
}

export function errors(input: z.output<typeof union>) {
	const several = ["short", "no digits"];
	return [
		fieldErrors({ anything: "taken", other: several, none: undefined }),
		fieldErrors<typeof input>({ zip: "taken", storeId: several }),
		// @ts-expect-error of no variant
		fieldErrors<typeof input>({ zap: "taken" }),
		// @ts-expect-error no message
		fieldErrors({ zip: 1 }),
	];
}

export function options(page: AstroGlobal) {
	// A part of a form, which has only the fields, needs no multipart.
	const part = getForm(upload, page, { to: "/upload" });
	part.input({ name: "file", type: "file" });
	const { file }: Fields<{ file: File }>["name"] = part.name;
	const sent = getForm(upload, page, { multipart: true });
	const whole: Form<{ file: File }> = sent;
	const input = z.object({ file: z.instanceof(Blob) });
	const blob = getForm(defineFormAction({ input, handler }), page);
	const attrs: HTMLAttributes<"form">[] = [
		{ ...whole.attrs },
		{ ...getForm(order, page).attrs },
		// @ts-expect-error a form with a file needs multipart
		{ ...part.attrs },
		// @ts-expect-error the same
		{ ...blob.attrs },
		// @ts-expect-error the same
		{ ...getForm(upload, page, { multipart: undefined }).attrs },
	];
	// @ts-expect-error no field is a file
	getForm(profile, page, { multipart: true });
	// @ts-expect-error it is only ever true
	getForm(upload, page, { multipart: false });
	// @ts-expect-error a field of another variant
	getForm(order, page, { initial: { method: "shipping", storeId: "1" } });
	// @ts-expect-error a field of a variant without the discriminator
	getForm(order, page, { initial: { storeId: "1", note: "n" } });
	// @ts-expect-error a date is given as its control has it, which a Date does not say
	getForm(event, page, { initial: { on: new Date() } });
	return [file, attrs];
}

/** A file may be of a field that the schema does not name, as `photo-1`, or does not tell of. */
export function untoldFiles(page: AstroGlobal) {
	const a = z.string();
	const multipart = true;
	const loose = defineFormAction({ input: z.looseObject({ a }), handler });
	const keyed = defineFormAction({
		input: z.object({ a }).catchall(a.or(z.array(z.instanceof(File)))),
		handler,
	});
	const record = defineFormAction({
		input: z.record(z.string(), z.any()),
		handler,
	});
	const any = defineFormAction({
		input: z.object({
			photo: z.preprocess((v) => v || null, z.file().nullable()),
		}),
		handler,
	});
	const variant = defineFormAction({
		input: z.union([z.object({ a }), z.looseObject({ b: a })]),
		handler,
	});
	const byValibot = defineFormAction({
		input: toStandardJsonSchema(v.looseObject({ a: v.string() })),
		handler,
	});
	const byArkType = defineFormAction({
		input: type({ a: "string", "[string]": "unknown" }),
		handler,
	});
	const texts = defineFormAction({
		input: z.object({ a }).catchall(a.nullable()),
		handler,
	});
	// @ts-expect-error the rest are strings
	getForm(texts, page, { multipart });
	const named = defineFormAction({ input: z.object({ a }), handler });
	// @ts-expect-error the handler would not have a file that the schema does not take
	getForm(named, page, { multipart });
	const attrs: HTMLAttributes<"form">[] = [
		{ ...getForm(loose, page, { multipart }).attrs },
		{ ...getForm(keyed, page, { multipart }).attrs },
		{ ...getForm(record, page, { multipart }).attrs },
		{ ...getForm(any, page, { multipart }).attrs },
		{ ...getForm(variant, page, { multipart }).attrs },
		{ ...getForm(byValibot, page, { multipart }).attrs },
		{ ...getForm(byArkType, page, { multipart }).attrs },
		// @ts-expect-error the rest may be files, by the schema
		{ ...getForm(keyed, page).attrs },
		// The schema does not tell of a file.
		{ ...getForm(texts, page).attrs },
		{ ...getForm(loose, page).attrs },
		{ ...getForm(any, page).attrs },
	];
	return attrs;
}

/** By a pattern, the names of such fields are checked as others are. */
export function patterns(page: AstroGlobal) {
	const multipart = true;
	const photos = z.record(z.templateLiteral(["photo-", z.number()]), z.file());
	const album = defineFormAction({
		input: z.object({ title: z.string() }).and(photos),
		handler,
	});
	const f = getForm(album, page, { multipart });
	const id: number = 1;
	f.input({ name: "title" });
	f.input({ name: `photo-${id}`, type: "file" });
	// @ts-expect-error no such pattern
	f.input({ name: `phto-${id}`, type: "file" });
	const message: string | undefined = f.error[`photo-${id}`];
	// @ts-expect-error no such pattern
	return [message, f.error[`phto-${id}`]];
}

/** Each validator may tell that the fields it does not name are files. */
export function filesOfTheRest(page: AstroGlobal) {
	const multipart = true;
	const title = z.string();
	const photos = z.record(z.templateLiteral(["photo-", z.number()]), z.file());
	const byPattern = defineFormAction({
		input: z.object({ title }).and(photos),
		handler,
	});
	const byZod = defineFormAction({
		input: z.object({ title }).catchall(z.file().optional()),
		handler,
	});
	const byValibot = defineFormAction({
		input: toStandardJsonSchema(
			v.objectWithRest({ title: v.string() }, v.file()),
		),
		handler,
	});
	const byArkType = defineFormAction({
		input: type({ title: "string", "[string]": "string | File" }),
		handler,
	});
	const attrs: HTMLAttributes<"form">[] = [
		{ ...getForm(byPattern, page, { multipart }).attrs },
		{ ...getForm(byZod, page, { multipart }).attrs },
		{ ...getForm(byValibot, page, { multipart }).attrs },
		{ ...getForm(byArkType, page, { multipart }).attrs },
		// @ts-expect-error needs multipart
		{ ...getForm(byPattern, page).attrs },
		// @ts-expect-error the same
		{ ...getForm(byZod, page).attrs },
		// @ts-expect-error the same
		{ ...getForm(byValibot, page).attrs },
		// @ts-expect-error the same
		{ ...getForm(byArkType, page).attrs },
	];
	return attrs;
}

export function actions(page: AstroGlobal) {
	// @ts-expect-error Astro's own, which reads some forms in another way than their types tell
	getForm(defineAction({ accept: "form", input: shipping, handler }), page);
	// @ts-expect-error the same, without a schema
	getForm(defineAction({ accept: "form", handler }), page);
}

export function schemas(page: AstroGlobal) {
	const a = z.object({ kind: z.literal("a") });
	// @ts-expect-error it takes anything
	defineFormAction({ input: z.preprocess((v) => v, a), handler });
	// @ts-expect-error it takes nothing too
	defineFormAction({ input: a.optional(), handler });
	// @ts-expect-error a field is an object
	defineFormAction({ input: z.object({ card: a }), handler });
	// @ts-expect-error the values of a field are objects
	defineFormAction({ input: z.object({ cards: z.array(a) }), handler });
	const pair = z.tuple([z.string(), z.number()]);
	// @ts-expect-error a field has items of several types, each in its place
	defineFormAction({ input: z.object({ pair }), handler });
	// @ts-expect-error a form sends no Date
	defineFormAction({ input: z.object({ on: z.date() }), handler });
	// @ts-expect-error Valibot needs toStandardJsonSchema()
	defineFormAction({ input: v.object({ email: v.string() }), handler });

	const loose = defineFormAction({
		input: z.looseObject({ email: z.string() }),
		handler,
	});
	getForm(loose, page).name.email;
	// @ts-expect-error it lets others in, but does not have them
	getForm(loose, page).name.mail;
	defineFormAction({
		input: z.object({
			kind: z.literal("a").or(z.literal("")).nullish(),
			floor: z.literal([1, 2]),
			count: z.number().nullable().default(1),
			ids: z.array(z.number()).readonly().optional(),
			tags: z.array(z.string()).catch([]),
			json: z.preprocess((v) => JSON.parse(String(v)), a),
			none: z.undefined(),
		}),
		handler,
	});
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
	const action = defineFormAction({ input, handler });
	getForm(action, page, {
		initial: { day: "2026-12-30", price: 12 },
	}).selected("size", "s");
	// @ts-expect-error a control has no Date
	getForm(action, page, { initial: { day: new Date() } });
}

export function validators(page: AstroGlobal) {
	const byValibot = defineFormAction({
		input: toStandardJsonSchema(
			v.variant("method", [
				v.object({ method: v.literal("shipping"), zip: v.string() }),
				v.object({
					method: v.picklist(["pickup", "locker"]),
					storeId: v.pipe(v.string(), v.transform(Number)),
					gift: v.optional(v.boolean(), true),
				}),
			]),
		),
		handler: (input) => (input.method === "shipping" ? 0 : input.storeId),
	});
	const byArkType = defineFormAction({
		input: type({ method: "'shipping'", zip: "string" }).or({
			method: "'pickup' | 'locker'",
			storeId: "string",
			gift: "boolean",
		}),
		handler: (input) => (input.method === "shipping" ? "" : input.storeId),
	});
	const f = getForm(byValibot, page, {
		initial: { method: "pickup", gift: true, storeId: "1" },
	});
	const g = getForm(byArkType, page, {
		initial: { method: "locker", storeId: "1" },
	});
	return [
		f.when("method", ["pickup", "locker"]).checked("gift"),
		g.when("method", "pickup").checked("gift"),
		// @ts-expect-error of the other variant
		f.when("method", "shipping").name.storeId,
		// @ts-expect-error no such variant
		g.when("method", "drone"),
	];
}
