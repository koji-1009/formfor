# formfor

Typed HTML forms for [Astro Actions](https://docs.astro.build/en/guides/actions/), from the schema an action validates with.

`getForm` gives the names, values and errors of a form's fields. The form stays plain HTML. The schema is of any validator with [Standard Schema](https://standardschema.dev), as Zod, Valibot and ArkType are.

```sh
npm install formfor
```

```ts
// src/schemas.ts
import { z } from "astro/zod";

export const order = z.discriminatedUnion("method", [
	z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
	z.object({
		method: z.literal("pickup"),
		storeId: z.string("Choose a store"),
	}),
]);
```

```ts
// src/actions/index.ts
import { defineAction } from "astro:actions";
import { parseFormData } from "@standard-community/standard-form";
import { fieldErrors } from "formfor";
import { order } from "../schemas";

export const server = {
	order: defineAction({
		accept: "form",
		handler: async (formData) => {
			const result = await parseFormData(order, formData);
			if (result.issues) throw fieldErrors(result.issues);
			// result.value is what the schema gives.
		},
	}),
};
```

```astro
---
import { actions } from "astro:actions";
import { getForm } from "formfor";
import { order } from "../schemas";

const f = getForm(actions.order, Astro, {
	schema: order,
	initial: { method: "shipping" },
});
const pickup = f.when("method", "pickup");
---
<form id="order-form" action={f.action} {...f.attrs}>
	<f.input type="radio" name="method" value={f.option("method", "shipping")}
		checked={f.checked("method", "shipping")} />
	<f.input type="radio" name="method" value={f.option("method", "pickup")}
		checked={f.checked("method", "pickup")} />

	<fieldset {...pickup.attrs}>
		<pickup.input name="storeId" value={pickup.value.storeId} required />
		{pickup.error.storeId && <p>{pickup.error.storeId}</p>}
	</fieldset>
	<button>Order</button>
</form>
```

A name the schema does not have, a value it does not allow, or a field of another variant fails to compile.

For an action with an `input`, leave `schema` out: `getForm(actions.order, Astro)` has it from the action. Astro takes only Zod there, and [plans](https://github.com/withastro/roadmap/pull/1438) to remove the `input` of form actions in Astro 8. The form above does without it. [`parseFormData`](https://github.com/standard-community/standard-form) is the parser that this plan names; formfor does not need it, and any other will do.

`<f.input>`, `<f.select>`, `<f.textarea>` and `<f.button>` are the plain tags, whose `name` must be that of a field. Astro's own `<input>` takes any string there, which no types of a package can narrow: give it `name={f.name.method}`.

## Entry points

- `formfor`: `getForm(action, Astro, options?)`. Nothing of it runs in the browser. `schema` is read by the types alone, which cannot tell whether the action validates with the same one: import both from one module. `f.action` posts to the page the form is on, and `` `/login${f.action}` `` to another. `f.attrs` is the form's `method` and `enctype`. An action with a `File` needs `multipart: true`. `f.formError` is the message of an issue of no field, or of an `ActionError`. It is the code of one without a message, and `"INTERNAL_SERVER_ERROR"` for whatever else the action throws, as that message is not for visitors.
- `formfor`: `fieldErrors(issues)`, for an action to throw what a validator finds: `f.error` and `f.errors` have the messages. `fieldErrors({ email: "Email is taken" })` is for the action's own, one for a field or an array of them. The names are any, or with `fieldErrors<typeof input>({ … })` those of `input`. Its code is `BAD_REQUEST`. For an error of no field, throw an `ActionError`.
- `formfor/prg`: `prg(options?)`, a middleware. It runs the action, redirects to the page, and shows there what was sent, but files and passwords, and what is wrong.
- `formfor/client`: `syncBranches(form)`, for a page's `<script>`. It opens and closes the `[data-branch]` elements as the form's controls change, and returns what stops it. With `<ClientRouter />`, call it on each `astro:page-load`.

`f.when("news")` is the branch of a checkbox, `f.when("method", "pickup")` of a value, and `f.when("method", ["pickup", "locker"])` of any of several, with the fields that all their variants have. A branch is a `<fieldset>` with its `attrs`: `data-branch`, `data-when`, `hidden` and `disabled`. It is `disabled` that closes it, as a `required` control that is only hidden stops the form from being sent. A `<div>` cannot be disabled: in development, `syncBranches` reports one with controls in the browser's console. A form with branches needs `prg()`, without which the page does not open the branch that was sent.

`prg()` goes last in `sequence()`. A middleware after it cannot stop the action:

```ts
// src/middleware.ts
import { sequence } from "astro:middleware";
import { prg } from "formfor/prg";

export const onRequest = sequence(auth, prg());
```

It keeps what was sent in `Astro.session`, and in a cookie, `formfor`, that there is something to show. It can be shown for 60 seconds, and stays in the session's store until Astro next writes that session. Without a session, or with `prg({ redirect: false })`, the page renders in answer to the POST instead. So it does with a provider for Astro's [route cache](https://docs.astro.build/en/guides/caching/), which would answer the redirect with the page it holds. Behind a cache that Astro does not know of, use `redirect: false`. Either way, what shows it is sent with `cache-control: no-store`, and without what the page says to a CDN. Its status is that of the action's error, but 400 for a `NOT_FOUND`, as Astro's `i18n.fallback` would take a 404 for a page that is not there.

The values of files, and of fields with "password" in their names, are not kept. A checkbox's is, as of `changePassword`: `on`, `true` or `false`. `prg({ omit: ["card"] })` adds names to those, and `prg({ omit: (name) => boolean })` says which instead. A body over Astro's size limit is not read, and the form then has its `initial` values.

In development, it warns in the server's console of a field that the schema or `fieldErrors` refuses and the form did not send, as when the template lacks its control. Radio buttons with none checked are not sent either.

On Cloudflare, `Astro.session` is in Workers KV, which takes [one write a second](https://developers.cloudflare.com/kv/api/write-key-value-pairs/) to a session: of two POSTs within a second, the second is answered with a 500. KV also does not promise that what was just written is read, and the page then shows nothing of what was sent. `prg({ redirect: false })` has neither.

## Schemas

What a schema takes is an object, or a union of them told apart by a field with strings. A field takes a string, a number, a boolean or a file, or an array of these. One that takes nothing a form sends fails to compile: an object, a date, or `true` alone. Two forms of one action on a page show the same values and errors, as Astro has one result for each action. A form in a server island shows none, as Astro gives the island no result.

- A checkbox, as `f.checked("news")` and `f.when("news")` take, is a boolean without a default, which would be the value of a box that is not checked. Check it at first with `initial: { news: true }`.
- `initial` takes a date as its control has it: `"2026-12-30"` for `type="date"`. With a field of one variant, it needs the discriminator too.

A form sends strings and files. What becomes of them before the schema has them is up to Astro's `input` or your parser, and formfor's types do not tell where that fails. Version 0.1 of `parseFormData` converts a union of whole forms for Zod only, and not for Valibot or ArkType. For Zod, it and `input` do the same:

- They make an empty field `null`, so its message goes in `z.string("Enter a name")`, not in `.min(1, …)`.
- `z.coerce` takes that `null`, and makes it 1970-01-01, `0` or `"null"`. A date that must be given is `z.string("Enter a date").pipe(z.coerce.date())`, and a number `z.number("Enter a number")`, as they convert it. `z.coerce.date().optional()` is right for one that may be empty: that is then `undefined`.
- They find the variant by a `z.literal`, not by a `z.enum`, and read all the values of a plain `z.array()` only, not of one with `.readonly()`.
- An optional boolean with a transform is `z.boolean().transform(…).optional()`, in this order. A box that must be checked is `z.boolean().refine((v) => v)`.

## Requirements

- Astro 7. Node 24 or later. ES modules only.
- `formfor` in the app's own `package.json`, where Astro looks for the packages it gives `astro:actions` to.
- TypeScript 7.1 or later. Check `.astro` files with `astro sync && tsc --noEmit --runExternalCode`, with [`@astrojs/ts-content-mapper`](https://www.npmjs.com/package/@astrojs/ts-content-mapper) in `contentMappers`.

## License

MIT
