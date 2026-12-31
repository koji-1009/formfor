// What an action's schema says of its form's fields.

import type { ActionClient, ActionInputSchema } from "astro:actions";
import type { HTMLAttributes, HTMLTag } from "astro/types";
import type { z } from "astro/zod";

// biome-ignore lint/suspicious/noExplicitAny: ActionClient's parameters are invariant.
type AnyAction = ActionClient<any, any, any>;
// biome-ignore lint/suspicious/noExplicitAny: as above.
export type FormAction = ActionClient<any, "form", any>;

type Schema = z.core.$ZodType;
type Union<
	Options extends readonly z.core.SomeType[],
	D extends string,
> = z.core.$ZodDiscriminatedUnion<Options, D>;

/** A schema without what `.transform()` and `.pipe()` put around it, as Astro reads it. */
type Input<S> = S extends z.core.$ZodPipe<infer In, infer _> ? Input<In> : S;
type WithoutOptional<S> = S extends
	| z.core.$ZodOptional<infer Inner>
	| z.core.$ZodNullable<infer Inner>
	? WithoutOptional<Inner>
	: S;
/** What Astro reads a field by: the schema in what is optional, and then in what has a transform. */
type Read<S> = S extends
	| z.core.$ZodOptional<infer Inner>
	| z.core.$ZodNullable<infer Inner>
	| z.core.$ZodDefault<infer Inner>
	? Read<Inner>
	: Input<S>;

type ShapeOf<S> = S extends z.core.$ZodObject<infer Shape> ? Shape : never;
/** The shape of each variant, as a union. */
type Shapes<S> =
	Input<S> extends Union<infer Options, infer _>
		? ShapeOf<Options[number]>
		: ShapeOf<Input<S>>;
export type ShapesOf<A extends AnyAction> = Shapes<ActionInputSchema<A>>;

/** An option that Astro finds by what the form sends: it reads `values`, a literal's. */
type Found<D extends string> = z.core.$ZodObject<
	Record<D, z.core.$ZodLiteral<string>>
>;
/** Whether a value may be one that a form sends, or that Astro gives for none. */
type IsSent<V> = unknown extends V
	? true
	: [NonNullable<V>] extends [never]
		? true
		: [Extract<V, string | Blob>] extends [never]
			? false
			: true;
/** Astro makes a number or a boolean of what is sent, of these schemas alone. */
type IsItemRead<S> = S extends z.core.$ZodNumber | z.core.$ZodBoolean
	? true
	: IsSent<z.input<S>>;
type IsRead<F> =
	Read<F> extends z.core.$ZodArray<infer Inner>
		? IsItemRead<Inner>
		: IsItemRead<Read<F>>;
/** The fields that refuse whatever a form sends: an object, a `z.date()`, a `z.literal(true)`. */
type UnreadKeys<Shape> = Shape extends unknown
	? {
			[K in keyof Shape]: IsRead<Shape[K]> extends true ? never : K;
		}[keyof Shape]
	: never;
/** Never where there are none, as a template of never is. */
type FieldProblem<S> =
	`the field "${UnreadKeys<Shapes<S>> & string}" takes nothing that a form sends`;
/** What keeps a schema from having a form; never for nothing. */
type Problem<S> =
	Input<S> extends infer In
		? In extends Union<infer Options, infer D>
			? Options[number] extends Found<D>
				? FieldProblem<In>
				: "each option must be a z.object whose discriminator is a z.literal of strings"
			: In extends z.core.$ZodObject
				? FieldProblem<In>
				: "the input must be a z.object or a z.discriminatedUnion"
		: never;
interface Rejected<Message> {
	"formfor error": Message;
}
/** `unknown` for an action that can have a form. */
export type Checked<A extends AnyAction> = A extends (
	input: infer In,
) => unknown
	? [In] extends [FormData]
		? [Problem<ActionInputSchema<A>>] extends [never]
			? unknown
			: Rejected<Problem<ActionInputSchema<A>>>
		: Rejected<'the action must have accept: "form"'>
	: never;

/** What a schema gives before its transforms, but that of `z.preprocess()`. */
type Untransformed<S> =
	S extends z.core.$ZodPipe<infer In, infer Out>
		? Untransformed<In extends z.core.$ZodTransform ? Out : In>
		: S extends
					| z.core.$ZodOptional<infer Inner>
					| z.core.$ZodDefault<infer Inner>
			? Untransformed<Inner> | undefined
			: S extends z.core.$ZodNullable<infer Inner>
				? Untransformed<Inner> | null
				: z.output<S>;
/** What a field takes: of `z.coerce`, whose input is `unknown`, what it gives. */
type Value<F> = F extends Schema
	? unknown extends z.input<F>
		? Untransformed<F>
		: z.input<F>
	: never;
type Item<T> = NonNullable<T> extends readonly (infer I)[] ? I : NonNullable<T>;
type ItemOf<Shape, K extends keyof Shape> = Item<Value<Shape[K]>>;

/** The fields every variant has. */
type Names<Shape> = keyof Shape & string;
type TextNames<Shape> = {
	[K in Names<Shape>]: ItemOf<Shape, K> extends string ? K : never;
}[Names<Shape>];
/**
 * A checkbox's: not with `.default()`, whose value Astro gives where the form sends none, as of a
 * box that is not checked. Astro looks for the boolean in this order: in what is optional, then in
 * what has a transform.
 */
type CheckboxNames<Shape> = {
	[K in Names<Shape>]: Input<
		WithoutOptional<Shape[K]>
	> extends z.core.$ZodBoolean
		? K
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

type Discriminator<S> = Input<S> extends Union<infer _, infer D> ? D : never;
/** Of a date, what its control has: that is by the control's type, which the schema does not say. */
type InitialValue<F> =
	Value<F> extends infer V ? (V extends Date ? string : V) : never;
type Given<Shape, D> = Shape extends unknown
	? {
			[K in keyof Shape & D]: InitialValue<Shape[K]>;
		} & {
			[K in Exclude<keyof Shape, D>]?: InitialValue<Shape[K]>;
		}
	: never;
type AnyName<Shape> = Shape extends unknown ? keyof Shape : never;
/** The messages of the fields of an input, or of any of its variants. */
export type FieldErrors<Input> = {
	readonly [K in AnyName<Input>]?: string | readonly string[] | undefined;
};
/** The fields of one variant, with its discriminator, or without it only those that all have. */
type Initial<Shape, D extends string> =
	| Given<Shape, D>
	| ({ [K in Exclude<Names<Shape>, D>]?: InitialValue<Shape[K]> } & {
			[K in D | Exclude<AnyName<Shape>, Names<Shape>>]?: never;
	  });

type HasFile<Shape> = true extends (
	Shape extends unknown
		? {
				[K in keyof Shape]: Extract<ItemOf<Shape, K>, Blob> extends never
					? false
					: true;
			}[keyof Shape]
		: never
)
	? true
	: false;

interface Options<A extends AnyAction> {
	/** The values before the form is sent. */
	initial?: Initial<ShapesOf<A>, Discriminator<ActionInputSchema<A>>>;
}
export type Args<A extends AnyAction> =
	HasFile<ShapesOf<A>> extends true
		? [options: Options<A> & { multipart: true }]
		: [options?: Options<A> & { multipart?: never }];
