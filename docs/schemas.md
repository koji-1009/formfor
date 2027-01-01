# Schemas

What a schema may take, and how what a form sends becomes that. The examples use Zod; [Valibot and ArkType](#validators) work the same way.

## What a schema may take

A schema takes an object, or a union of objects. The variants of a union are told apart by a field with strings or numbers, or by a checkbox.

A field takes a string, a number, a boolean or a file, or an array of these. One that takes nothing a form sends, such as an object, a `Date` or a tuple, fails to compile.

## From a form to the input

A form sends only strings and files. By the schema's JSON Schema, `defineFormAction` makes them what the schema takes, before it validates:

| Field                 | Sent                        | What the schema is given                         |
| --------------------- | --------------------------- | ------------------------------------------------ |
| any                   | an empty field              | `undefined`, or `null` if the field takes `null` |
| `z.number()`          | `"2"`                       | `2`                                              |
| `z.number()`          | `"two"`                     | `"two"`, which it refuses                        |
| `z.boolean()`         | a checkbox that is checked  | `true`                                           |
| `z.boolean()`         | one that is not             | `false`                                          |
| `z.array(z.number())` | `"1"` and `"2"`             | `[1, 2]`                                         |
| `z.array(z.string())` | nothing                     | `[]`                                             |
| `z.instanceof(File)`  | a file input without a file | `undefined`                                      |

### Empty fields

An empty field is a missing one. So the message for it is that of the type, not of a minimum length:

```ts
z.string("Enter a name"); // shown for an empty field
z.string().min(1, "Enter a name"); // not shown for one
```

- A number field with only spaces is empty too. A string of spaces is a string.
- An optional field may be left empty: `z.string().optional()`.
- An empty string is kept where the schema has it as a value, as in `z.enum(["", "s"])`.
- Take a string by `z.string()`, not `z.coerce.string()`, which makes `"undefined"` of a missing one.

### Empty, or not sent

To tell a field that was left empty from one that the form did not send, as of a control that is disabled or not there, give the empty one a value of its own:

| Field                                     | Sent empty    | Not sent    |
| ----------------------------------------- | ------------- | ----------- |
| `z.string().or(z.literal("")).optional()` | `""`          | `undefined` |
| `z.array(z.string().optional())`          | `[undefined]` | `[]`        |
| `z.string().nullish()`                    | `null`        | `null`      |

Of the fields [the schema does not name](#fields-the-schema-does-not-name), `z.looseObject()` leaves out an empty one as one that was not sent. An object with a type for the rest can have it:

| The rest                                    | Sent empty    | Not sent |
| ------------------------------------------- | ------------- | -------- |
| `.catchall(z.string().nullable())`          | `null`        | no key   |
| `.catchall(z.string().or(z.literal("")))`   | `""`          | no key   |
| `.catchall(z.array(z.string().optional()))` | `[undefined]` | no key   |

An array has to take a missing value: `z.array(z.string())` refuses an empty field.

### Checkboxes

A boolean is a checkbox, which `f.checked("news")` and `f.when("news")` take.

- One that is not checked is `false`, even if the schema has a default. To have it checked at first, use `initial: { news: true }`.
- One that must be checked is `z.literal(true, "Agree to the terms")`.
- Do not put a hidden `false` before it: that would be taken in its place.

### Arrays

An array has every value sent by its name.

- With none sent, it is `[]`, even if the schema has a default. Where it may be missing and must not be empty, as in `z.array(z.string()).min(1).optional()`, it is missing.
- An empty field among others keeps its place, as a missing value.
- A field whose type JSON Schema cannot tell, such as a `z.set()` in a `z.preprocess()`, has an array where several values are sent, and the value alone where one is.

### Fields the schema does not name

A field that the schema does not name is left out, even for `z.strictObject()`, which so does not refuse it. A schema that takes others has them: `z.looseObject()`, `v.looseObject()`, a record, or an object with a type for the rest, as by `.catchall()`.

Where such names follow a pattern, as `photo-1`, a record can have it by `z.templateLiteral()`, and the form is then checked against it ([Files](guide.md#files)).

An object of ArkType would keep them, but its JSON Schema does not tell of them, so they are left out for it too. To have them, say so: `type({ name: "string", "[string]": "unknown" })`.

### Dates

A control has a date as a string, so take a string and make the date of it:

```ts
z.coerce.date("Enter a date"); // one message, for an empty field and for what is no date
z.string("Enter a date").pipe(z.coerce.date("No such date")); // one for each
```

`initial` takes it as its control has it: `"2026-12-30"` for `type="date"`.

## Validators

A schema needs [Standard Schema](https://standardschema.dev/schema) and [Standard JSON Schema](https://standardschema.dev/json-schema).

### Zod

Zod has both. Use the one Astro has, `astro/zod`.

### Valibot

Valibot has its JSON Schema by [`@valibot/to-json-schema`](https://www.npmjs.com/package/@valibot/to-json-schema). Without it, the action fails to compile:

```ts
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";

defineFormAction({
	input: toStandardJsonSchema(
		v.object({
			email: v.pipe(v.string("Enter an email"), v.email("No such email")),
			news: v.boolean(),
		}),
	),
	handler: async (input) => {},
});
```

### ArkType

ArkType has both:

```ts
import { type } from "arktype";

defineFormAction({
	input: type({ email: "string.email", news: "boolean" }),
	handler: async (input) => {},
});
```

In a union with a variant of several values, such as `method: "'pickup' | 'locker'"`, ArkType tells what is wrong of no one field, and the message is in `f.formError`. To have it at its field, write a variant for each value.
