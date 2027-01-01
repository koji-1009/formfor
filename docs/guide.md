# Guide

How to define a form's action, and write its form. For setup, see the [README](../README.md); for what a schema may take, [Schemas](schemas.md); for what happens once a form is sent, [The middleware](prg.md).

## The action

```ts
defineFormAction({ input, handler });
```

`defineFormAction` is Astro's `defineAction` with `accept: "form"`. It makes the strings of the form into [what the schema takes](schemas.md), and validates them. If the schema accepts them, the handler runs with what the schema gives and with Astro's context.

### Errors of your own

What only the handler can tell, such as an email that is taken, it throws. For an error of a field, throw `fieldErrors`; the form shows its messages as it does the schema's:

```ts
import { ActionError } from "astro:actions";
import { fieldErrors } from "formfor";

handler: async (input) => {
	if (await isTaken(input.email))
		throw fieldErrors<typeof input>({ email: "Email is taken" });
	if (await isClosed())
		throw new ActionError({ code: "FORBIDDEN", message: "Sign-up is closed" });
},
```

- A field takes one message or an array of them. Its error has the code `BAD_REQUEST`.
- With `fieldErrors<typeof input>`, the names must be those of `input`. Without it, any name compiles.
- `fieldErrors` throws a `TypeError` if it is given no message, as the form would show nothing.
- For an error of no field, throw an `ActionError`: its message is in `f.formError`.
- An error of a field named as what every object has, such as `constructor`, is in `f.formErrors`, as Astro cannot keep it by that name.

### The result

What the handler returns, the page has by `Astro.getActionResult(action)`, also after the redirect of `prg()`. The page may answer with a redirect of its own:

```astro
---
const result = Astro.getActionResult(actions.signup);
if (result?.data) return Astro.redirect("/welcome");
---
```

### A function of your own around it

What several actions do alike, such as asking for a login, can be in a function that calls `defineFormAction`. With these types it infers as that does, and `getForm` takes its actions:

```ts
import { ActionError } from "astro:actions";
import {
	type CheckedSchema,
	defineFormAction,
	type FormAction,
	type OutputOf,
	type Schema,
} from "formfor";

export function defineUserAction<S extends Schema, Output>({
	input,
	handler,
}: {
	input: S & CheckedSchema<S>;
	handler: (input: OutputOf<S>, user: User) => Output | Promise<Output>;
}): FormAction<S, Output> {
	return defineFormAction<S, Output>({
		input,
		handler: (input, { locals: { user } }) => {
			if (!user) throw new ActionError({ code: "UNAUTHORIZED" });
			return handler(input, user);
		},
	});
}
```

| Type                    | What it is                                                                       |
| ----------------------- | -------------------------------------------------------------------------------- |
| `Schema`                | a schema of any validator                                                        |
| `CheckedSchema<S>`      | what has a schema that no form can send [fail to compile](#messages), beside `S` |
| `OutputOf<S>`           | what the schema gives, which the handler takes                                   |
| `FormAction<S, Output>` | the action, which `getForm` takes                                                |

The handler runs only once the schema accepts the input, so until then a visitor sees the errors of the fields, logged in or not.

## The form

```ts
const f = getForm(action, Astro, options);
```

`getForm` takes an action that `defineFormAction` defines, and runs only on the server.

| Option      | Meaning                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `initial`   | the values before the form is sent; a field of one variant of a union needs the field that tells the variants apart beside it |
| `multipart` | `true` for a `<form>` [with a file](#files); not allowed where the schema takes none                                          |
| `to`        | the [page the form posts to](#a-form-that-posts-to-another-page), if that is not the one it is on                             |

Of the form itself, it gives:

| Property                      | What it is                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `f.action`                    | the `action` of the `<form>`, which posts to the page the form is on, or to that of `to` |
| `f.attrs`                     | its `method` and `enctype`                                                               |
| `f.formError`, `f.formErrors` | the first, and all, of the messages of [no field](#errors)                               |

And of its fields, also in a [branch](#branches):

| Property                                        | What it is                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `f.name.email`                                  | the field's name, `"email"`                                                       |
| `f.value.email`                                 | its value: what was sent, or else the initial one, or `undefined`                 |
| `f.values.tags`                                 | all its values, for a field that is an array                                      |
| `f.error.email`, `f.errors.email`               | the first, and all, of its messages                                               |
| `f.option("plan", "paid")`                      | a value the schema allows for the field, for the `value` of a control             |
| `f.checked("news")`                             | whether a checkbox is checked                                                     |
| `f.checked("plan", "paid")`, `f.selected(…)`    | whether the field has that value, for a radio button, a checkbox or an `<option>` |
| `f.when("plan", "paid")`                        | a [branch](#branches)                                                             |
| `f.input`, `f.select`, `f.textarea`, `f.button` | the plain tags, whose `name` must be that of a field                              |

Once the form is refused, what was sent replaces all the initial values. This needs [`prg()`](prg.md): without it, the form shows the errors, but not what was sent.

### Names

`<f.input name="email" />` renders `<input name="email">`. Astro's own `<input>` takes any string as its `name`, which the types of a package cannot narrow. With it, write `name={f.name.email}`, which is checked too.

### Controls

```astro
<!-- Text -->
<f.input name="email" type="email" value={f.value.email} />
<f.textarea name="bio">{f.value.bio}</f.textarea>

<!-- One of several: z.enum(["free", "paid"]) -->
<f.input name="plan" type="radio" value={f.option("plan", "free")} checked={f.checked("plan", "free")} />
<f.input name="plan" type="radio" value={f.option("plan", "paid")} checked={f.checked("plan", "paid")} />

<!-- The same by a <select> -->
<f.select name="plan">
	<option value={f.option("plan", "free")} selected={f.selected("plan", "free")}>Free</option>
	<option value={f.option("plan", "paid")} selected={f.selected("plan", "paid")}>Paid</option>
</f.select>

<!-- Yes or no: z.boolean() -->
<f.input name="news" type="checkbox" checked={f.checked("news")} />

<!-- Any of several: z.array(z.enum(["a", "b"])) -->
<f.input name="tags" type="checkbox" value={f.option("tags", "a")} checked={f.checked("tags", "a")} />
<f.input name="tags" type="checkbox" value={f.option("tags", "b")} checked={f.checked("tags", "b")} />

<!-- A file: z.instanceof(File), with multipart: true -->
<f.input name="photo" type="file" />

<!-- Which button was pressed: z.enum(["draft", "publish"]) -->
<f.button name="intent" value={f.option("intent", "publish")}>Publish</f.button>
```

A file and a password are never shown again: the user chooses or enters them anew.

### Files

Without `multipart: true`, the browser would send only the name of a file. So for a schema with a file, `<form {...f.attrs}>` fails to compile without it:

```astro
---
const f = getForm(actions.upload, Astro, { multipart: true });
---
<form action={f.action} {...f.attrs}>
	<f.input name="photo" type="file" />
</form>
```

A component that has only some fields of the form, and not the `<form>`, may leave it out.

For files with a key in their names, as `photo-1`, `photo-2` and so on, give the schema the pattern of the names:

```ts
input: z
	.object({ title: z.string() })
	.and(z.record(z.templateLiteral(["photo-", z.number()]), z.file())),
```

```astro
---
const f = getForm(actions.album, Astro, { multipart: true });
---
<form action={f.action} {...f.attrs}>
	<f.input name="title" />
	{photos.map(({ id }) => (
		<>
			<f.input name={`photo-${id}`} type="file" />
			{f.error[`photo-${id}`] && <p>{f.error[`photo-${id}`]}</p>}
		</>
	))}
</form>
```

The names are checked, each has its error, and the `<form>` asks for `multipart: true`. The less a schema tells, the less the types can check:

| The files are taken by                   | `f.input` and `f.error` have them | `multipart: true`                      |
| ---------------------------------------- | --------------------------------- | -------------------------------------- |
| a field, or a pattern as above           | yes                               | needed                                 |
| `.catchall(z.file())`                    | no                                | needed                                 |
| `z.looseObject()`                        | no                                | allowed, but not asked for             |
| a field of `z.any()` or `z.preprocess()` | yes                               | allowed, but not asked for             |
| nothing in the schema                    | no                                | not allowed, as the files are left out |

### A form that posts to another page

Name the page by `to`:

```ts
const f = getForm(actions.login, Astro, { to: "/login" });
```

- What was sent and is wrong is shown by the page it posts to, which needs a form of the same action.
- It is written as in a link: with the `base` of your app, and with a query or a `#fragment` if the page is to have one.
- The query of the page the form is on is not sent along. To send it, use ``to: `/login${Astro.url.search}` ``.

## Errors

A message of the schema's, or of `fieldErrors`, is at its field. `f.formErrors` has the others:

- the messages of the schema that are of no field, as of a `.refine()` of the whole object;
- the message of an `ActionError`, or its code if it has no message;
- `"INTERNAL_SERVER_ERROR"` for whatever else the action throws. The message of such an error may tell of your server, and is not for visitors.

`Object.entries(f.errors)` lists the fields that have errors, for a summary of them:

```astro
<ul>
	{Object.entries(f.errors).map(([name, messages]) => (
		<li><a href={`#${name}`}>{messages[0]}</a></li>
	))}
</ul>
```

`f.name`, `f.value` and `f.values` cannot be listed so.

## Branches

A branch is the part of a form that is there only while another field has a value. `f.when` gives its fields:

| Call                                     | Open while                | Its fields                                 |
| ---------------------------------------- | ------------------------- | ------------------------------------------ |
| `f.when("method", "pickup")`             | the field has that value  | those of the variants with that value      |
| `f.when("method", ["pickup", "locker"])` | the field has any of them | those that all the variants with them have |
| `f.when("news")`                         | the checkbox is checked   | those of the variants with it checked      |

A branch has what `f` has of its fields, and `active`, whether it is open. It has a `when` of its own, for a branch inside it, which is open only while both are.

Write it as a `<fieldset>` with its `attrs`:

```astro
<fieldset {...pickup.attrs}>
	<pickup.input name="storeId" value={pickup.value.storeId} required />
</fieldset>
```

`attrs` has `hidden` and `disabled`, which close the branch, and `data-branch` and `data-when`, by which `syncBranches` finds its condition. It has to be an element that can be disabled: a `required` control that is only hidden stops the form from being sent. A `<div>` cannot be.

A form with branches needs [`prg()`](prg.md). Without it, the page does not open the branch that was sent.

### In the browser

```ts
import { syncBranches } from "formfor/client";

const stop = syncBranches(form);
```

`syncBranches` opens and closes the branches of a form as its controls change, when it is reset, and when the browser restores it. It returns a function that stops it.

- Without JavaScript, the page opens the branch of the value that was sent, or of the initial one.
- It reads the form by `FormData`, so the form's own `formdata` listeners run at each change too.
- With `<ClientRouter />`, call it on each `astro:page-load`.

## Checking the types

`astro check` does not run on TypeScript 7, which formfor needs. Use `tsc`, with Astro's content mapper for `.astro` files:

```sh
npm install -D typescript@^7.1 @astrojs/ts-content-mapper
```

```json
{
	"extends": "astro/tsconfigs/strict",
	"include": [".astro/types.d.ts", "src"],
	"contentMappers": [
		{ "package": "@astrojs/ts-content-mapper", "extensions": [".astro"] }
	]
}
```

```sh
astro sync && tsc --noEmit --runExternalCode
```

## Messages

What formfor itself writes, and why.

In the types, at `defineFormAction`:

- `the field "card" takes nothing that a form sends`: it is an object, a date or a tuple ([What a schema may take](schemas.md#what-a-schema-may-take)).
- `the schema must take an object, or a union of them`: it takes something else too, as with `.optional()` or `z.preprocess()` around the whole of it.

In the types, at a `<form>`:

- `a form with a file needs multipart: true`: the option is missing at `getForm` ([Files](#files)).

In development, in the server's console:

- `The form of "signup" sent no "email", which is refused.` The template lacks a control for the field, or it is a group of radio buttons with none checked, which the browser does not send.

In development, in the browser's console:

- `A <div> cannot be disabled, so the controls in it are sent and checked while its branch is closed.` Write the branch as a `<fieldset>`.

As a `TypeError`, in the handler:

- `fieldErrors() was given no message.` Each message it was given is `undefined`, or an empty array.
