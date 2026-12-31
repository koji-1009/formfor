// What an action's schema says of its form's fields.

import type { ActionClient, ActionInputSchema } from "astro:actions";
import type { HTMLAttributes, HTMLTag } from "astro/types";

// biome-ignore lint/suspicious/noExplicitAny: ActionClient's parameters are invariant.
export type FormAction = ActionClient<any, "form", any>;

/** The types of a schema by https://standardschema.dev, which Zod, Valibot and ArkType have. */
export interface Schema {
	readonly "~standard": {
		readonly types?:
			| { readonly input: unknown; readonly output: unknown }
			| undefined;
	};
}
type TypesOf<S> = S extends Schema
	? NonNullable<S["~standard"]["types"]>
	: never;

/** The schema of an action's `input`, or never: Astro then has one that gives the FormData. */
export type InputSchema<A> = A extends FormAction
	? [TypesOf<ActionInputSchema<A>>["output"]] extends [FormData]
		? never
		: ActionInputSchema<A>
	: never;

/** A value that a form gives as a string, whatever a field that takes anything makes of it. */
type Value<F> = unknown extends F ? string : NonNullable<F>;
type Item<T> = T extends readonly (infer I)[] ? I : T;
type ItemOf<Shape, K extends keyof Shape> = Item<Value<Shape[K]>>;

type PropertyOf<T, K> = T extends unknown
	? K extends keyof T
		? T[K]
		: never
	: never;
/** Whether a field that may be missing is a boolean when it is. */
type HasDefault<F, Out> = [F] extends [boolean | null | undefined]
	? undefined extends F
		? undefined extends Out
			? false
			: true
		: false
	: false;
/**
 * The fields of each variant, as a union, without the names that a loose object lets in. A boolean
 * with a default is no checkbox's, as what is not sent is then not `false`: it is told by a value.
 */
type ShapesOfTypes<In, Out> = In extends object
	? {
			[K in keyof In as string extends K ? never : K]: HasDefault<
				In[K],
				PropertyOf<Out, K>
			> extends true
				? In[K] | "true" | "false"
				: In[K];
		}
	: never;
export type ShapesOf<S> = ShapesOfTypes<
	TypesOf<S>["input"],
	TypesOf<S>["output"]
>;

/** Whether a value may be one that a form sends, or that is made of one: a number or a boolean. */
type IsSent<V> = [V] extends [never]
	? true
	: [Extract<V, string | Blob>] extends [never]
		? number extends Extract<V, number>
			? true
			: boolean extends Extract<V, boolean>
				? true
				: false
		: true;
/** The fields that refuse whatever a form sends: an object, a Date, `true` alone. */
type UnreadKeys<Shape> = Shape extends unknown
	? {
			[K in keyof Shape]-?: IsSent<ItemOf<Shape, K>> extends true ? never : K;
		}[keyof Shape]
	: never;
/** What keeps a schema from having a form; never for nothing. */
type Problem<S> = [TypesOf<S>["input"]] extends [object]
	? // Never where there are none, as a template of never is.
		`the field "${UnreadKeys<ShapesOf<S>> & string}" takes nothing that a form sends`
	: "the schema must take an object, or a union of them";
interface Rejected<Message> {
	"formfor error": Message;
}
/** `unknown` for a schema that can have a form. */
export type CheckedSchema<S> = [Problem<S>] extends [never]
	? unknown
	: Rejected<Problem<S>>;
/** An action for JSON takes what its schema does, or without one `any`. */
type ForForm<A, Checked> = A extends (input: infer In) => unknown
	? unknown extends In
		? Rejected<'the action must have accept: "form"'>
		: [In] extends [FormData]
			? Checked
			: Rejected<'the action must have accept: "form"'>
	: never;
/** `unknown` for an action whose `input` can have a form. */
export type CheckedAction<A> = ForForm<
	A,
	[InputSchema<A>] extends [never]
		? Rejected<"the action has no input: give the schema it validates with">
		: CheckedSchema<InputSchema<A>>
>;
/** `unknown` for an action whose schema is to be given. */
export type WithoutInput<A> = ForForm<
	A,
	[InputSchema<A>] extends [never]
		? unknown
		: Rejected<"the action has an input, from which a schema given here may differ">
>;

/** The fields every variant has. */
type Names<Shape> = keyof Shape & string;
type TextNames<Shape> = {
	[K in Names<Shape>]: ItemOf<Shape, K> extends string ? K : never;
}[Names<Shape>];
type CheckboxNames<Shape> = {
	[K in Names<Shape>]: boolean extends Shape[K]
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
	readonly errors: EachName<Shape, readonly string[]>;
	/** A value of a field, which the schema has. */
	option<K extends TextNames<Shape>, const V extends ItemOf<Shape, K> & string>(
		name: K,
		value: V,
	): V;
	checked<K extends CheckboxNames<Shape>>(name: K): boolean;
	checked<K extends TextNames<Shape>>(
		name: K,
		value: ItemOf<Shape, K>,
	): boolean;
	selected<K extends TextNames<Shape>>(
		name: K,
		value: ItemOf<Shape, K>,
	): boolean;
	/** Tags that take the name of a field alone, as `<f.input name="email" />`. */
	readonly input: Tag<"input", Shape>;
	readonly select: Tag<"select", Shape>;
	readonly textarea: Tag<"textarea", Shape>;
	readonly button: Tag<"button", Shape>;
	/** The fields there are while a checkbox is checked, or a field has a value, or one of several. */
	when<K extends CheckboxNames<Shape>>(name: K): Branch<Shape, K>;
	when<K extends TextNames<Shape>, const V extends ItemOf<Shape, K> & string>(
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

export interface Form<Shape> extends Fields<Shape>, FormAttrs {
	readonly action: string;
	/**
	 * For the `<form>`, beside `action`. That is not here, as a form for another page changes it:
	 * Astro renders an attribute twice that a tag has in a spread and after it, and the browser
	 * takes the first.
	 */
	readonly attrs: FormAttrs;
	/**
	 * What is wrong with no one field: an issue without a path, or the message of the action's own
	 * error. It is the error's code if that has none, or is `INTERNAL_SERVER_ERROR`.
	 */
	readonly formError: string | undefined;
}

type AnyName<Shape> = Shape extends unknown ? keyof Shape : never;
/** The messages of the fields of an input, or of any of its variants. */
export type FieldErrors<Input> = {
	readonly [K in AnyName<Input>]?: string | readonly string[] | undefined;
};
/** What a validator says is wrong, by https://standardschema.dev, or by Valibot, whose key is any. */
export interface Issue {
	readonly message: string;
	readonly path?:
		| readonly (PropertyKey | { readonly key: unknown })[]
		| undefined;
}

/** The fields whose values tell the variants apart: some variant has not all of them. */
type Discriminators<Shape> = {
	[K in Names<Shape>]: ItemOf<Shape, K> extends string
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

interface Options<S> {
	/** The values before the form is sent. */
	initial?: Initial<ShapesOf<S>>;
}
export type OptionsOf<S> = Options<S> &
	(HasFile<ShapesOf<S>> extends true
		? { multipart: true }
		: { multipart?: never });
export type Args<S> =
	HasFile<ShapesOf<S>> extends true
		? [options: OptionsOf<S>]
		: [options?: OptionsOf<S>];
