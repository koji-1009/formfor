# formfor

Typed HTML forms for [Astro Actions](https://docs.astro.build/en/guides/actions/), from the schema an action validates with.

`defineFormAction` defines the action, and `getForm` gives the names, values and errors of its form's fields. The form stays plain HTML. The schema is of any validator with [Standard Schema](https://standardschema.dev/schema) and [Standard JSON Schema](https://standardschema.dev/json-schema), as Zod, Valibot and ArkType are.

```sh
npm install formfor
```

```ts
// src/actions/index.ts
import { z } from "astro/zod";
import { defineFormAction } from "formfor";

export const server = {
	order: defineFormAction({
		input: z.discriminatedUnion("method", [
			z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
			z.object({
				method: z.literal("pickup"),
				storeId: z.string("Choose a store"),
			}),
		]),
		handler: async (input, context) => {
			// input is what the schema gives.
		},
	}),
};
```

```astro
---
import { actions } from "astro:actions";
import { getForm } from "formfor";

const f = getForm(actions.order, Astro, { initial: { method: "shipping" } });
const shipping = f.when("method", "shipping");
const pickup = f.when("method", "pickup");
---
<form id="order-form" action={f.action} {...f.attrs}>
	{f.formError && <p>{f.formError}</p>}
	<label>
		<f.input type="radio" name="method" value={f.option("method", "shipping")}
			checked={f.checked("method", "shipping")} /> Shipping
	</label>
	<label>
		<f.input type="radio" name="method" value={f.option("method", "pickup")}
			checked={f.checked("method", "pickup")} /> Pickup
	</label>

	<fieldset {...shipping.attrs}>
		<label>Zip <shipping.input name="zip" value={shipping.value.zip} required /></label>
		{shipping.error.zip && <p>{shipping.error.zip}</p>}
	</fieldset>
	<fieldset {...pickup.attrs}>
		<label>Store <pickup.input name="storeId" value={pickup.value.storeId} required /></label>
		{pickup.error.storeId && <p>{pickup.error.storeId}</p>}
	</fieldset>
	<button>Order</button>
</form>

<script>
	import { syncBranches } from "formfor/client";

	const form = document.querySelector<HTMLFormElement>("#order-form");
	if (form) syncBranches(form);
</script>
```

```ts
// src/middleware.ts
import { prg } from "formfor/prg";

export const onRequest = prg();
```

A name the schema does not have, a value it does not allow, or a field of another variant fails to compile.

`getForm` takes the actions of `defineFormAction` alone. Astro's `defineAction` takes only Zod for a form, reads some schemas in another way than their types tell, and is [planned](https://github.com/withastro/roadmap/pull/1438) to lose the `input` of form actions in Astro 8. `defineFormAction` does not use that `input`.

`<f.input>`, `<f.select>`, `<f.textarea>` and `<f.button>` are the plain tags, whose `name` must be that of a field. Astro's own `<input>` takes any string there, which no types of a package can narrow: give it `name={f.name.method}`.

## Entry points

- `formfor`: `defineFormAction({ input, handler })`, Astro's `defineAction` with `accept: "form"`. The handler runs with what the schema gives and Astro's context, once the schema takes what was sent.
- `formfor`: `getForm(action, Astro, options?)`. Nothing of it runs in the browser. `f.action` posts to the page the form is on, and `` `/login${f.action}` `` to another. `f.attrs` is the form's `method` and `enctype`. An action with a `File` needs `multipart: true`. `f.error.email` is the first message of a field, and `f.errors.email` has them all. `Object.entries(f.errors)` lists the fields that have any, for a summary of them. The names and values are not listed so. `f.formError` is the first of `f.formErrors`: the messages of the issues of no field, or that of an `ActionError`. It is the code of one without a message, and `"INTERNAL_SERVER_ERROR"` for whatever else the action throws, as that message is not for visitors. What the handler returns, the page has by `Astro.getActionResult(action)`, after the redirect of `prg()` too, and it may then answer with a redirect of its own.
- `formfor`: `fieldErrors({ email: "Email is taken" })`, for a handler to throw messages of its own, one for a field or an array of them: `f.error` and `f.errors` have them, as they have the schema's. The names are any, or with `fieldErrors<typeof input>({ … })` those of `input`. Its code is `BAD_REQUEST`. It throws a `TypeError` where it is given no message, as the form would show nothing. For an error of no field, throw an `ActionError`. One of a field named as what every object has, as `constructor`, is in `f.formErrors`, as Astro cannot keep it by that name.
- `formfor/prg`: `prg(options?)`, a middleware. It runs the action, redirects to the page, and shows there what was sent, but files and passwords, and what is wrong.
- `formfor/client`: `syncBranches(form)`, for a page's `<script>`. It opens and closes the `[data-branch]` elements as the form's controls change, and returns what stops it. It reads the form by `FormData`, so the form's `formdata` listeners run at each change too. With `<ClientRouter />`, call it on each `astro:page-load`.

`f.when("news")` is the branch of a checkbox, `f.when("method", "pickup")` of a value, and `f.when("method", ["pickup", "locker"])` of any of several, with the fields that all their variants have. A branch is a `<fieldset>` with its `attrs`: `data-branch`, `data-when`, `hidden` and `disabled`. It is `disabled` that closes it, as a `required` control that is only hidden stops the form from being sent. A `<div>` cannot be disabled: in development, `syncBranches` reports one with controls in the browser's console. A form with branches needs `prg()`, without which the page does not open the branch that was sent.

`prg()` goes last in `sequence()`. A middleware after it cannot stop the action:

```ts
// src/middleware.ts
import { sequence } from "astro:middleware";
import { prg } from "formfor/prg";

export const onRequest = sequence(auth, prg());
```

It keeps what was sent in `Astro.session`, and in a cookie, `formfor`, that there is something to show. It can be shown for 60 seconds, and stays in the session's store until Astro next writes that session. Without a session, or with `prg({ redirect: false })`, the page renders in answer to the POST instead. So it does with a provider for Astro's [route cache](https://docs.astro.build/en/guides/caching/), which would answer the redirect with the page it holds, and where the errors take more than 1 MiB, which the session is not to hold. Behind a cache that Astro does not know of, use `redirect: false`. Either way, what shows it is sent with `cache-control: no-store`, and without what the page says to a CDN. Its status is that of the action's error, but 400 for a `NOT_FOUND`, as Astro's `i18n.fallback` would take a 404 for a page that is not there.

The values of files, and of fields with "password" in their names, are not kept. A checkbox's is, as of `changePassword`: `on`, `true` or `false`. `prg({ omit: ["card"] })` adds names to those, and `prg({ omit: (name) => boolean })` says which instead. The messages of Valibot and ArkType quote what was sent: of these fields, they have `...` in its place. A body over Astro's size limit is not read, and the form then has its `initial` values.

In development, it warns in the server's console of a field that the schema or `fieldErrors` refuses and the form did not send, as when the template lacks its control. Radio buttons with none checked are not sent either.

On Cloudflare, `Astro.session` is in Workers KV, which takes [one write a second](https://developers.cloudflare.com/kv/api/write-key-value-pairs/) to a session: of two POSTs within a second, the second is answered with a 500. KV also does not promise that what was just written is read, and the page then shows nothing of what was sent. `prg({ redirect: false })` has neither.

## Schemas

What a schema takes is an object, or a union of them told apart by a field with strings or numbers, or by a checkbox. A field takes a string, a number, a boolean or a file, or an array of these. One that takes nothing a form sends fails to compile: an object or a date. Two forms of one action on a page show the same values and errors, as Astro has one result for each action. A form in a server island shows none, as Astro gives the island no result.

A form sends strings and files. `defineFormAction` makes them what the schema takes, by its JSON Schema:

- An empty field, a number of spaces alone, or a file input with no file, is a missing one: `undefined`, or `null` for a field that takes it. Its message goes in `z.string("Enter a name")`, not in `.min(1, …)`. An empty string stays one where the schema has it as a value, as `z.enum(["", "s"])`. Take a string by `z.string()`, not by `z.coerce.string()`, which makes `"undefined"` of a missing one.
- A number is made of its string. One that is no number stays a string, which the schema refuses.
- A boolean is a checkbox, as `f.checked("news")` and `f.when("news")` take. One that is not checked is `false`, even with a default: check it at first with `initial: { news: true }`. It needs no hidden `false` before it, which would be taken in its place. One that must be checked is `z.literal(true, "Agree")`.
- An array has all that is sent, with an empty field as a missing one in its place. With none it is `[]`, even with a default, or a missing one where it may be missing and takes no empty array, as `z.array(z.string()).min(1).optional()`. A field whose type JSON Schema does not tell, as a `z.set()` in a `z.preprocess()`, has an array where several are sent, and one value alone.
- A date is a string, for `z.coerce.date()` or `z.string().pipe(z.coerce.date())`. `initial` takes it as its control has it: `"2026-12-30"` for `type="date"`.
- With a field of one variant, `initial` needs the discriminator too.

A schema of Valibot's has a JSON Schema by [`@valibot/to-json-schema`](https://www.npmjs.com/package/@valibot/to-json-schema): `input: toStandardJsonSchema(v.object({ … }))`. Without it, the action fails to compile. In a union with a variant of several values, as `"'pickup' | 'locker'"`, ArkType tells what is wrong with no one field, and `f.formError` has it. With a variant for each value, it is told for the field.

## Requirements

- Astro 7. Node 24 or later. ES modules only.
- `formfor` in the app's own `package.json`, where Astro looks for the packages it gives `astro:actions` to.
- TypeScript 7.1 or later. Check `.astro` files with `astro sync && tsc --noEmit --runExternalCode`, with [`@astrojs/ts-content-mapper`](https://www.npmjs.com/package/@astrojs/ts-content-mapper) in `contentMappers`.

## License

MIT
