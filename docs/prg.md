# The middleware

`prg()` runs a form's action, and has the page show what was sent and what is wrong, by the POST / Redirect / GET pattern.

```ts
// src/middleware.ts
import { prg } from "formfor/prg";

export const onRequest = prg();
```

## Options

| Option     | Default | Meaning                                                                                                         |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `omit`     | `[]`    | names of fields whose values are [not kept](#what-is-not-kept), beside passwords; or a function that says which |
| `redirect` | `true`  | `false` [renders the page in answer to the POST](#without-the-redirect), and uses no session                    |

## With other middleware

`prg()` goes last in `sequence()`. It runs the action, so a middleware after it cannot stop it:

```ts
// src/middleware.ts
import { sequence } from "astro:middleware";
import { prg } from "formfor/prg";

export const onRequest = sequence(auth, prg());
```

## What happens to a form

1. The browser posts the form, and `prg()` runs its action.
2. It keeps the action's result in `Astro.session`, with what was sent if the action failed. A cookie, `formfor`, tells that there is something to show.
3. It redirects the browser to the page, with a 303.
4. The page renders with what was kept, once. A reload shows the form anew, and sends nothing.

What was kept can be shown for 60 seconds. It stays in the session's store until Astro next writes that session.

An action that a script calls is left to Astro, and so is a prerendered page.

## What is not kept

- Files.
- Fields with "password" in their names. A checkbox's value is kept, as of `changePassword`: `on`, `true` or `false`.
- The fields of `omit`. `prg({ omit: ["card"] })` adds names to the passwords. `prg({ omit: (name) => name === "card" })` says which instead of them, so passwords are then up to the function.
- Any field of a body over Astro's size limit, which is not read. The form then has its `initial` values.

The messages of Valibot and ArkType quote what was sent. For the fields above, they have `...` in its place.

## Without the redirect

The page renders in answer to the POST, and a reload asks to send the form again:

- with `prg({ redirect: false })`;
- without a session. Astro's Node, Cloudflare and Netlify adapters [set one up](https://docs.astro.build/en/guides/sessions/); others need a driver in `astro.config`;
- with a provider for Astro's [route cache](https://docs.astro.build/en/guides/caching/), which would answer the redirect with the page it holds;
- where the errors take more than 1 MiB, which the session is not to hold.

## Caches

A page that shows what was sent is one person's. It is sent with `cache-control: no-store`, and without the headers by which the page tells a CDN to keep it.

Behind a cache that Astro does not know of, use `prg({ redirect: false })`, as the cache may answer the redirect with a page it holds.

## Status

The page that shows an error has the status of the action's error. A `NOT_FOUND` is a 400 instead, as Astro's `i18n.fallback` would take a 404 for a page that is not there.

## On Cloudflare

There, `Astro.session` is in Workers KV, which has two limits that a form can meet:

- It takes [one write a second](https://developers.cloudflare.com/kv/api/write-key-value-pairs/) to a session. Of two POSTs within a second, the second is answered with a 500.
- It does not promise that what was just written is read. The page then shows nothing of what was sent.

`prg({ redirect: false })` has neither.

## In development

`prg()` warns in the server's console of a field that was refused and that the form did not send, as when the template lacks its control. Radio buttons with none checked are not sent either.
