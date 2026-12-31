# formfor

Typed HTML forms for [Astro Actions](https://docs.astro.build/en/guides/actions/), from the schema an action validates with.

An action's schema says which fields it takes, but nothing holds the form to it:

```astro
<form method="post" action={actions.signup}>
	<input name="emial" />
	<select name="plan"><option value="gold">Gold</option></select>
</form>
```

The misspelled name and the plan that does not exist are found only when someone sends the form. When the action then refuses it, the page comes back with empty fields, and putting the values and messages back is left to you.

formfor reads the schema instead:

- **The form is checked against the schema.** A field the schema does not have, or a value it does not allow, fails to compile.
- **The form comes back as it was sent**, with a message at each field that is wrong.
- **The form stays plain HTML.** There are no components to style, and it works without JavaScript.
- **Any validator works** that has [Standard Schema](https://standardschema.dev/schema) and [Standard JSON Schema](https://standardschema.dev/json-schema), such as Zod, Valibot and ArkType.

## Quick start

```sh
npm install formfor
```

Define the action with `defineFormAction`. It is Astro's `defineAction` for a form:

```ts
// src/actions/index.ts
import { z } from "astro/zod";
import { defineFormAction } from "formfor";

export const server = {
	signup: defineFormAction({
		input: z.object({
			email: z.email("Enter an email address"),
			plan: z.enum(["free", "paid"]),
			news: z.boolean(),
		}),
		handler: async (input) => {
			// input: { email: string; plan: "free" | "paid"; news: boolean }
			return { email: input.email };
		},
	}),
};
```

Add the middleware, which shows a form again as it was sent:

```ts
// src/middleware.ts
import { prg } from "formfor/prg";

export const onRequest = prg();
```

Write the form with what `getForm` gives of the action's fields:

```astro
---
// src/pages/signup.astro
import { actions } from "astro:actions";
import { getForm } from "formfor";

export const prerender = false; // Astro runs a form's action only on a page rendered on demand.

const f = getForm(actions.signup, Astro, { initial: { plan: "free" } });
const result = Astro.getActionResult(actions.signup);
---
{result?.data && <p>Welcome, {result.data.email}!</p>}

<form action={f.action} {...f.attrs}>
	{f.formError && <p>{f.formError}</p>}

	<label>Email <f.input name="email" type="email" value={f.value.email} /></label>
	{f.error.email && <p>{f.error.email}</p>}

	<label>
		Plan
		<f.select name="plan">
			<option value={f.option("plan", "free")} selected={f.selected("plan", "free")}>Free</option>
			<option value={f.option("plan", "paid")} selected={f.selected("plan", "paid")}>Paid</option>
		</f.select>
	</label>

	<label><f.input name="news" type="checkbox" checked={f.checked("news")} /> Send me news</label>

	<button>Sign up</button>
</form>
```

`<f.input>` and `<f.select>` render the plain `<input>` and `<select>`. To the types, their `name` must be that of a field.

## What fails to compile

With the form above:

```astro
<f.input name="emial" />                    <!-- no such field -->
<option value={f.option("plan", "gold")} /> <!-- no such value -->
<p>{f.error.phone}</p>                      <!-- no such field -->
<input checked={f.checked("email")} />      <!-- not a checkbox -->
```

When the schema changes, so does what compiles. `astro check` does not run on TypeScript 7, so check with `tsc` ([Checking the types](docs/guide.md#checking-the-types)).

## Fields that depend on another

Where the schema is a union, a field exists only for some values of another. `f.when` gives those fields, as a branch of the form:

```ts
input: z.discriminatedUnion("method", [
	z.object({ method: z.literal("shipping"), zip: z.string("Enter a zip") }),
	z.object({ method: z.literal("pickup"), storeId: z.string("Choose a store") }),
]),
```

```astro
---
const f = getForm(actions.order, Astro, { initial: { method: "shipping" } });
const shipping = f.when("method", "shipping");
const pickup = f.when("method", "pickup");
---
<form id="order-form" action={f.action} {...f.attrs}>
	<label>
		<f.input type="radio" name="method" value={f.option("method", "shipping")}
			checked={f.checked("method", "shipping")} /> Shipping
	</label>
	<label>
		<f.input type="radio" name="method" value={f.option("method", "pickup")}
			checked={f.checked("method", "pickup")} /> Pickup
	</label>

	<fieldset {...shipping.attrs}>
		<label>Zip <shipping.input name="zip" value={shipping.value.zip} /></label>
		{shipping.error.zip && <p>{shipping.error.zip}</p>}
	</fieldset>
	<fieldset {...pickup.attrs}>
		<label>Store <pickup.input name="storeId" value={pickup.value.storeId} /></label>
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

`f.name.zip` fails to compile, and `shipping.name.zip` does not. The server renders the branch that is open, and `syncBranches` switches it in the browser as the controls change ([Branches](docs/guide.md#branches)).

## After the form is sent

`prg()` is the POST / Redirect / GET pattern: it runs the action, redirects to the page, and shows there, once, what was sent and what is wrong. A reload does not send the form again.

Files and passwords are not kept, nor quoted in a validator's messages. The rest goes through `Astro.session`; without a session, the page renders in answer to the POST instead. What else it does, with other middleware, caches and Cloudflare, is in [The middleware](docs/prg.md).

## Documentation

- [Guide](docs/guide.md): the action and its errors, all that `getForm` gives, a form's controls, branches, and the messages formfor writes.
- [Schemas](docs/schemas.md): what a schema may take, how the strings of a form become its input, and Zod, Valibot and ArkType.
- [The middleware](docs/prg.md): the options of `prg()`, what it keeps and where, and where it does not redirect.

## Not supported

- **Actions of Astro's `defineAction`.** It takes only Zod for a form, reads some schemas in another way than their types tell, and is [planned](https://github.com/withastro/roadmap/pull/1438) to lose the `input` of form actions in Astro 8, which `defineFormAction` does not use.
- **Fields that are objects, dates or tuples.** A form sends strings and files, so a schema with such a field fails to compile. For a date, take a string and convert it ([Dates](docs/schemas.md#dates)).
- **Two forms of one action on a page, each with its own values and errors.** Astro has one result for each action, so both show the same.
- **A form in a server island.** It shows no values or errors, as Astro gives the island no result.
- **Sending a form by script, or validating it in the browser.** A script's call of an action is Astro's alone.
- **Labels, messages and styles.** They are your markup.

## What ships to the browser

Only `syncBranches`, on a page whose script imports it, and it imports nothing. All else runs on the server. formfor has no dependencies of its own.

## Requirements

- Astro 7. Node 24 or later. ES modules only.
- TypeScript 7.1 or later.
- `formfor` in the app's own `package.json`, where Astro looks for the packages it gives `astro:actions` to.

## Development

```sh
pnpm install
pnpm exec playwright install --only-shell chromium
pnpm test
```

[AGENTS.md](AGENTS.md) has the layout and the rules for a change.

## License

[MIT](LICENSE)
