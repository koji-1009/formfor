// What a form sends, made into what a schema takes: strings are numbers and booleans where the
// JSON Schema of that says so, which the validators give by https://standardschema.dev/json-schema.

import type { Schema } from "./types.ts";

/** Of JSON Schema, what tells the fields of a form and their types. */
interface Node {
	$defs?: Record<string, Node>;
	$ref?: string;
	type?: string | string[];
	const?: unknown;
	enum?: unknown[];
	anyOf?: Node[];
	oneOf?: Node[];
	allOf?: Node[];
	items?: Node;
	minItems?: number;
	properties?: Record<string, Node>;
	required?: string[];
	additionalProperties?: Node | false;
}

/** One of the types a field takes. */
interface Part {
	/** Their names in JSON Schema, or none for one that it does not tell. */
	types: string[];
	/** The only values it takes. */
	only: unknown[] | undefined;
	/** Of an array, what is in it. */
	items: Part[];
	takesNone: boolean;
}

/** An object, or one of a union of them. */
interface Variant {
	fields: Map<string, Part[]>;
	required: Set<string>;
	/** The type of the fields it does not name, if it takes any. */
	others: Part[] | undefined;
}

/**
 * JSON Schema has no word for a file or a date. By the first three, Zod, Valibot and ArkType, in
 * this order, then say nothing of a field, instead of throwing. By the others, Zod and Valibot tell
 * that an object is loose where they would not. Each leaves alone what is for the others.
 */
const OPTIONS = {
	target: "draft-2020-12",
	libraryOptions: {
		unrepresentable: "any",
		errorMode: "ignore",
		fallback: ({ base }: { base: unknown }) => base,
		// Zod makes one object of those of an intersection, without that one is loose, unless the
		// intersection has a keyword of an object already.
		override: ({ jsonSchema }: { jsonSchema: Node }) => {
			if (jsonSchema.allOf) jsonSchema.required ??= [];
		},
		// Valibot tells nothing of it. By `undefined`, it keeps its own.
		overrideSchema: ({
			valibotSchema,
			jsonSchema,
		}: {
			valibotSchema: { type: string };
			jsonSchema: Node;
		}) =>
			valibotSchema.type === "loose_object"
				? { ...jsonSchema, additionalProperties: {} }
				: undefined,
	},
} as const;

const typeOf = (value: unknown) => (value === null ? "null" : typeof value);

/** Of a file input with none chosen, a browser sends a file without a name. */
const isNoFile = (value: FormDataEntryValue) =>
	typeof value !== "string" && value.name === "" && value.size === 0;

const takes = (parts: Part[], type: string) =>
	parts.some(({ types }) => types.includes(type));
const literalsOf = (parts: Part[]) => parts.flatMap(({ only = [] }) => only);
/** Whether a field takes only some values, which may tell its variant from others. */
const isChoice = (parts: Part[]) => parts.every(({ only }) => only);
/** Whether a field is of a type that is not told, as of a set. */
const isAny = (parts: Part[]) =>
	parts.every(({ types }) => types.every((type) => type === "null"));

/** Looks at a field's types once, as very many values may be sent of a list. */
function converterOf(parts: Part[]) {
	const literals = new Set(literalsOf(parts));
	const isText = parts.some(
		({ types, only }) => !only && types.includes("string"),
	);
	const isNumber = !isText && takes(parts, "number");
	const isBoolean = !isText && takes(parts, "boolean");
	const takesFalse = parts.some(
		({ types, only = [false] }) =>
			types.includes("boolean") && only.includes(false),
	);
	return (value: FormDataEntryValue | undefined) => {
		if (literals.has(value)) return value;
		// A box that is not checked. One that must be takes no `false`, and is missing.
		if (value === undefined && isBoolean && takesFalse) return false;
		if (!value || (isNumber && !String(value).trim()))
			return takes(parts, "null") ? null : undefined;
		const number = Number(value);
		if (isNumber && !Number.isNaN(number)) return number;
		return isBoolean ? value !== "false" : value;
	};
}

/** What a field is given of what was sent by its name. */
function readField(
	parts: Part[],
	sent: FormDataEntryValue[],
	isRequired: boolean,
) {
	const all = sent.filter((one) => !isNoFile(one));
	const lists = parts.filter(({ types }) => types.includes("array"));
	if (lists.length > 0) {
		// One that must not be empty, but may be missing, is.
		if (all.length > 0 || lists.some(({ takesNone }) => takesNone))
			return all.map(converterOf(lists.flatMap(({ items }) => items)));
		if (takes(parts, "null")) return null;
		return isRequired ? [] : undefined;
	}
	return isAny(parts) && all.length > 1 ? all : converterOf(parts)(all[0]);
}

/** One variant with the fields of two, each of the types it has in either. */
const merge = (a: Variant, b: Variant, required: string[]): Variant => ({
	fields: new Map(
		[...a.fields, ...b.fields].map(([name]) => [
			name,
			[...(a.fields.get(name) ?? []), ...(b.fields.get(name) ?? [])],
		]),
	),
	required: new Set(required),
	others:
		a.others && b.others ? [...a.others, ...b.others] : (a.others ?? b.others),
});

/** A variant beside another in an intersection, whose type for the others tells that of its own. */
const beside = (own: Variant, { fields, others = [] }: Variant): Variant => ({
	...own,
	fields: new Map(
		[...own.fields].map(([name, parts]) => [
			name,
			isAny(parts) && !fields.has(name) ? [...parts, ...others] : parts,
		]),
	),
});

/** The objects that a schema takes, by its JSON Schema. */
function variantsOfRoot(root: Node): Variant[] {
	function resolve(node: Node): Node {
		if (node.$ref === undefined) return node;
		if (node.$ref === "#") return root;
		// By a JSON Pointer, in which "/" and "~" are escaped.
		const id = node.$ref
			.replace("#/$defs/", "")
			.replaceAll("~1", "/")
			.replaceAll("~0", "~");
		return resolve(root.$defs?.[id] as Node);
	}
	/** Beside a type, a union or an intersection is only of its limits. */
	const unionOf = ({ type, anyOf, oneOf }: Node) =>
		type ? undefined : (anyOf ?? oneOf);
	const intersectionOf = ({ type, allOf }: Node) => (type ? undefined : allOf);

	function partsOf(node: Node, isItem = false): Part[] {
		const found = resolve(node);
		const several = unionOf(found) ?? intersectionOf(found);
		if (several) return several.flatMap((one) => partsOf(one, isItem));
		const { type, items = {}, minItems = 0 } = found;
		const named = found.const === undefined ? found.enum : [found.const];
		const only = type === "null" ? [null] : named;
		const types = [type ?? only?.map(typeOf) ?? []].flat();
		return [
			{
				types: types.map((one) => (one === "integer" ? "number" : one)),
				only,
				// A form has no lists of lists, which may be without an end.
				items: isItem ? [] : partsOf(items, true),
				takesNone: minItems === 0,
			},
		];
	}

	function variantsOf(node: Node): Variant[] {
		const found = resolve(node);
		const union = unionOf(found);
		if (union) return union.flatMap(variantsOf);
		const intersection = intersectionOf(found);
		if (intersection)
			return intersection
				.map(variantsOf)
				.reduce((some, others) =>
					some.flatMap((a) =>
						others.map((b) =>
							merge(beside(a, b), beside(b, a), [...a.required, ...b.required]),
						),
					),
				);
		const { properties = {}, required = [], additionalProperties } = found;
		const others = additionalProperties
			? partsOf(additionalProperties)
			: undefined;
		// A record names its fields only as required.
		const named = others ? required.map((name) => [name, others] as const) : [];
		const own = Object.entries(properties).map(
			([name, one]) => [name, partsOf(one)] as const,
		);
		return [
			{
				fields: new Map([...named, ...own]),
				required: new Set(required),
				others,
			},
		];
	}
	return variantsOf(root);
}

/** The variants that take what was sent, by first the fields that tell those left apart. */
function narrow(
	variants: Variant[],
	sentOf: (name: string) => FormDataEntryValue[],
) {
	let left = variants;
	const names = new Set(variants.flatMap(({ fields }) => [...fields.keys()]));
	while (left.length > 1 && names.size > 0) {
		const isTold = (name: string) =>
			left.every(({ fields }) => {
				const parts = fields.get(name);
				return parts !== undefined && isChoice(parts);
			});
		const all = [...names];
		const name = all.find(isTold) ?? (all[0] as string);
		names.delete(name);
		const fitting = left.filter(({ fields, required }) => {
			const parts = fields.get(name);
			if (!parts) return true;
			const value = readField(parts, sentOf(name), required.has(name));
			if (value === undefined) return !required.has(name);
			return !isChoice(parts) || literalsOf(parts).includes(value);
		});
		// A field that no variant takes as it was sent is wrong in each, and tells none.
		if (fitting.length > 0) left = fitting;
	}
	return left;
}

/** Makes the input of a schema from what a form sends. What that lacks is for the schema to tell. */
export function readerOf(
	schema: Schema,
): (form: FormData) => Record<string, unknown> {
	const variants = variantsOfRoot(
		schema["~standard"].jsonSchema.input(OPTIONS),
	);
	return (form) => {
		// Once, as `getAll` goes through all that was sent for each name.
		const sent = Map.groupBy(form, ([name]) => name);
		const sentOf = (name: string) =>
			(sent.get(name) ?? []).map(([, value]) => value);
		const { fields, required, others } = narrow(variants, sentOf).reduce(
			(a, b) =>
				merge(
					a,
					b,
					[...a.required].filter((name) => b.required.has(name)),
				),
		);
		const unnamed = others
			? [...sent.keys()].map((name) => [name, others] as const)
			: [];
		// By `undefined`, one that is missing has the message of its own type. ArkType refuses it for
		// one that may be missing.
		return Object.fromEntries(
			[...new Map([...unnamed, ...fields])]
				.map(([name, parts]) => {
					const value = readField(parts, sentOf(name), required.has(name));
					return [name, value] as const;
				})
				.filter(([name, value]) => value !== undefined || required.has(name)),
		);
	};
}
