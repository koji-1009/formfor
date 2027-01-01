# AGENTS.md

The contract is `README.md`, the overview, and `docs/`: `docs/guide.md`, the action and its form; `docs/schemas.md`, what a schema takes of a form; `docs/prg.md`, the middleware.

## Commands

```sh
pnpm install  # Node from .node-version; pnpm from packageManager
pnpm exec playwright install --only-shell chromium
pnpm test     # typecheck, Biome, build, tests at 100% coverage
pnpm format   # Biome format and safe fixes
```

`pnpm test` must pass before a change is done.

## Layout

| Path                                 | Role                                                                 |
| ------------------------------------ | -------------------------------------------------------------------- |
| `src/index.ts`                       | `getForm`, and what `formfor` exports                                |
| `src/action.ts`                      | `defineFormAction` and `fieldErrors`                                 |
| `src/input.ts`                       | what a form sends, made into what a schema takes                     |
| `src/types.ts`                       | what a schema says of its form's fields                              |
| `src/prg.ts`                         | the middleware                                                       |
| `src/client.ts`                      | `syncBranches`; it imports nothing                                   |
| `src/internal.ts`                    | what `prg()` hands `getForm` and `defineFormAction`                  |
| `tests/{action,form,prg}.test.ts`    | `src/` on its own, with `tests/astro-actions.ts` for `astro:actions` |
| `tests/client.browser.test.ts`       | `syncBranches` in Chromium                                           |
| `tests/astro.test.ts`                | the built package in `tests/fixtures/app`, with Astro and Chromium   |
| `tests/fixtures/app/src/contract.ts` | what the types take and refuse, compiled by `tests/astro.test.ts`    |
| `tests/fixtures/app/src/wrapper.ts`  | the same, of a function around `defineFormAction`                    |

## Rules

1. **Test first**, by behaviour, at 100% coverage. Remove a branch no input reaches.
2. **No dependencies**, and no `.astro` files. `astro` stays in `peerDependencies`: by it Astro bundles the package, which `astro:actions` needs.
3. **A limit has a reason**, in `README.md`, in `docs/` or in a comment at its code. One for a bug of Astro goes when Astro fixes it.
4. **The README and `docs/` are the contract.** A change a user can see updates, in the same commit, the page of `docs/` that states it, and the README where its summary changes.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
