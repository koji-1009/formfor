// What an action's schema says of its form's fields.

import type { ActionClient } from "astro:actions";
import type { HTMLAttributes, HTMLTag } from "astro/types";
import type { z } from "astro/zod";

/**
 * A schema by https://standardschema.dev, and by its https://standardschema.dev/json-schema. Zod and
 * ArkType have both, and Valibot by `toStandardJsonSchema()`. The type is of any, for all its name.
 */
export interface Schema {
	readonly "~standard": z.core.ZodStandardSchemaWithJSON<unknown>;
}
/** What a validator says is wrong. */
export type Issue = NonNullable<
	Awaited<ReturnType<Schema["~standard"]["validate"]>>["issues"]
>[number];
type TypesOf<S> = S extends Schema
	? NonNullable<S["~standard"]["types"]>
	: never;
type InputOf<S> = TypesOf<S>["input"];
/** What a schema gives, which the handler takes. */
export type OutputOf<S> = TypesOf<S>["output"];

declare const definedByFormfor: unique symbol;
/** To the types, an action has its schema, which `getForm` reads. */
export interface Defined<S> {
	readonly [definedByFormfor]: S;
}
/** As Astro's `defineAction` gives it for a schema of Zod's, the only one its types take. */
export type FormAction<S, Output> = ActionClient<
	Output,
	"form",
	z.core.$ZodType<OutputOf<S>, InputOf<S>>
> &
	string &
	Defined<S>;

/** A value that a form gives as a string, whatever a field that takes anything makes of it. */
type Value<F> = unknown extends F ? string : NonNullable<F>;
/** What an array has, or the field alone. A tuple stays, as its items may differ. */
type Item<T> = T extends readonly (infer I)[]
	? number extends T["length"]
		? I
		: T
	: T;
type ItemOf<Shape, K extends keyof Shape> = Item<Value<Shape[K]>>;

/** The fields of each variant, as a union, without the names that a loose object lets in. */
type Known<In> = In extends object
	? { [K in keyof In as string extends K ? never : K]: In[K] }
	: never;
export type ShapesOf<S> = Known<InputOf<S>>;

/** Whether a value may be one that a form sends, or that `readerOf` makes of one. */
type IsSent<V> = [V] extends [never]
	? true
	: [Extract<V, string | number | boolean | Blob>] extends [never]
		? false
		: true;
/** The fields that refuse whatever a form sends: an object, a Date. */
type UnreadKeys<Shape> = Shape extends unknown
	? {
			[K in keyof Shape]-?: IsSent<ItemOf<Shape, K>> extends true ? never : K;
		}[keyof Shape]
	: never;
/** What keeps a schema from having a form; never for nothing. */
type Problem<S> = [InputOf<S>] extends [object]
	? // Never where there are none, as a template of never is.
		`the field "${UnreadKeys<ShapesOf<S>> & string}" takes nothing that a form sends`
	: "the schema must take an object, or a union of them";
interface Rejected<Message> {
	"formfor error": Message;
}
/** Beside a schema, as `S & CheckedSchema<S>`: `unknown` for one that can have a form. */
export type CheckedSchema<S> = [Problem<S>] extends [never]
	? unknown
	: Rejected<Problem<S>>;

/** The fields every variant has. */
type Names<Shape> = keyof Shape & string;
/** A value of a radio button or an option, which the form sends as a string. */
type Choice = string | number;
type ChoiceNames<Shape> = {
	[K in Names<Shape>]: ItemOf<Shape, K> extends Choice ? K : never;
}[Names<Shape>];
/** A box that must be checked takes `true` alone. */
type CheckboxNames<Shape> = {
	[K in Names<Shape>]: true extends Shape[K]
		? [Shape[K]] extends [boolean | null | undefined]
			? K
			: never
		: never;
}[Names<Shape>];

/** The variants whose field may be a value. */
type Narrowed<Shape, K extends PropertyKey, V> = Shape extends unknown
	? K extends keyof Shape
		? V extends ItemOf<Shape, K>
			? Shape
			: never
		: never
	: never;

type EachName<Shape, V> = { readonly [K in Names<Shape>]: V };

/**
 * To the types a component, as they cannot narrow the `name` of Astro's own `<input>`. It is a
 * string, which Astro renders as the tag of that name.
 */
type Tag<Name extends HTMLTag, Shape> = (
	props: Omit<HTMLAttributes<Name>, "name"> & { name: Names<Shape> },
) => unknown;

export interface Fields<Shape> {
	readonly name: { readonly [K in Names<Shape>]: K };
	readonly value: EachName<Shape, string | undefined>;
	readonly values: EachName<Shape, readonly string[]>;
	/** The first of `errors`. */
	readonly error: EachName<Shape, string | undefined>;
	/** `Object.entries` lists those of the fields that have any, as it does of `error`. */
	readonly errors: EachName<Shape, readonly string[]>;
	/** A value of a field, which the schema has. */
	option<
		K extends ChoiceNames<Shape>,
		const V extends ItemOf<Shape, K> & Choice,
	>(name: K, value: V): V;
	checked<K extends CheckboxNames<Shape>>(name: K): boolean;
	checked<K extends ChoiceNames<Shape>>(
		name: K,
		value: ItemOf<Shape, K>,
	): boolean;
	selected<K extends ChoiceNames<Shape>>(
		name: K,
		value: ItemOf<Shape, K>,
	): boolean;
	/** Tags that take the name of a field alone, as `<f.input name="email" />`. */
	readonly input: Tag<"input", Shape>;
	readonly select: Tag<"select", Shape>;
	readonly textarea: Tag<"textarea", Shape>;
	readonly button: Tag<"button", Shape>;
	/** The fields there are while a checkbox is checked, or a field has a value, or one of several. */
	when<K extends CheckboxNames<Shape>>(
		name: K,
	): Branch<Narrowed<Shape, K, true>, K>;
	when<K extends ChoiceNames<Shape>, const V extends ItemOf<Shape, K> & Choice>(
		name: K,
		value: V | readonly [V, ...V[]],
	): Branch<Narrowed<Shape, K, V>, K>;
}

export interface Branch<Shape, K> extends Fields<Shape> {
	readonly active: boolean;
	/** For the branch's `<fieldset>`: its condition, which `syncBranches` reads, and whether it holds. */
	readonly attrs: {
		readonly "data-branch": K;
		/** The values, as JSON. */
		readonly "data-when": string | undefined;
		readonly hidden: boolean;
		readonly disabled: boolean;
	};
}

interface FormAttrs {
	readonly method: "post";
	readonly enctype: "multipart/form-data" | undefined;
}
/** What no `<form>` takes, as the browser would send only the name of a file. */
interface NoFileAttrs {
	readonly method: "post";
	readonly enctype: Rejected<"a form with a file needs multipart: true">;
}

export interface Form<Shape, Attrs = FormAttrs> extends Fields<Shape> {
	readonly action: string;
	/**
	 * For the `<form>`, beside `action`. That is not here, as a form may have one of its own: Astro
	 * renders an attribute twice that a tag has in a spread and after it, and the browser takes the
	 * first.
	 */
	readonly attrs: Attrs;
	/** The first of `formErrors`. */
	readonly formError: string | undefined;
	/**
	 * What is wrong with no one field: the issues without a path, or the message of the action's own
	 * error. It is the error's code if that has none, or is `INTERNAL_SERVER_ERROR`.
	 */
	readonly formErrors: readonly string[];
}

type AnyName<Shape> = Shape extends unknown ? keyof Shape : never;
/** The messages of the fields of an input, or of any of its variants. */
export type FieldErrors<Input> = {
	readonly [K in AnyName<Input>]?: string | readonly string[] | undefined;
};

/** The fields whose values tell the variants apart: some variant has not all of them. */
type Discriminators<Shape> = {
	[K in Names<Shape>]: ItemOf<Shape, K> extends Plain
		? IsNarrowerIn<Shape, K, ItemOf<Shape, K>> extends false
			? never
			: K
		: never;
}[Names<Shape>];
type IsNarrowerIn<Shape, K, Item> = Shape extends unknown
	? K extends keyof Shape
		? [Item] extends [ItemOf<Shape, K>]
			? false
			: true
		: never
	: never;

type Plain = string | number | boolean;
/** What a field has before the form is sent. A control has a date as a string, and no file. */
type InitialValue<F> = unknown extends F
	? Plain | readonly Plain[] | undefined
	: Exclude<F, Date | Blob>;
type Given<Shape, D extends PropertyKey> = Shape extends unknown
	? {
			[P in D]: {
				[K in keyof Shape & P]: InitialValue<Shape[K]>;
			} & {
				[K in Exclude<keyof Shape, P>]?: InitialValue<Shape[K]>;
			};
		}[D]
	: never;
/** The fields of one variant, with its discriminator, or without it only those that all have. */
type Initial<Shape, D extends PropertyKey = Discriminators<Shape>> =
	| Given<Shape, D>
	| ({ [K in Exclude<Names<Shape>, D>]?: InitialValue<Shape[K]> } & {
			[K in D | Exclude<AnyName<Shape>, Names<Shape>>]?: never;
	  });

/** Whether the schema tells of a file, also by the type it has for the fields it does not name. */
type HasFile<Shape> = true extends (
	Shape extends unknown
		? {
				[K in keyof Shape]-?: Extract<ItemOf<Shape, K>, Blob> extends never
					? false
					: true;
			}[keyof Shape]
		: never
)
	? true
	: false;

/** Whether a value may be a file: one of any type may. */
type MayBeFile<V> = unknown extends V
	? true
	: [Extract<V, Blob>] extends [never]
		? false
		: true;
/** Whether any field takes a file, also of those that the schema does not name or tell the type of. */
type MayHaveFile<In> = true extends (
	In extends object
		? {
				[K in keyof In]-?: MayBeFile<Item<Exclude<In[K], null | undefined>>>;
			}[keyof In]
		: never
)
	? true
	: false;

export interface Options<S, Multipart> {
	/** The values before the form is sent. */
	initial?: Initial<ShapesOf<S>>;
	/** The page the form posts to, as a link has it, if that is not the one it is on. */
	to?: string;
	/** For the `attrs` of a form with a file. Only `true`, and only where the schema may take one. */
	multipart?: Multipart & (MayHaveFile<InputOf<S>> extends true ? true : never);
}
/** The form, whose `attrs` a `<form>` takes only as they can send all its fields. */
export type FormOf<S, Multipart> = Form<
	ShapesOf<S>,
	// Of `multipart: undefined`, it is `boolean`, which does not say `true`.
	[HasFile<InputOf<S>>, Multipart] extends [false, unknown] | [true, true]
		? FormAttrs
		: NoFileAttrs
>;
