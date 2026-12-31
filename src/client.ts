// Which branches of a form are open, kept as its controls change.

/**
 * Tells of the branches that are not closed by being disabled, as a `<div>` is not: their controls
 * are sent and checked while hidden. The types cannot tell, as they allow any attribute in a spread.
 */
function reportUnclosed(form: HTMLFormElement) {
	for (const element of form.querySelectorAll("[data-branch]")) {
		if ("disabled" in element) continue;
		if (![...form.elements].some((control) => element.contains(control)))
			continue;
		console.error(
			`[formfor] A <${element.localName}> cannot be disabled, so the controls in it are sent and checked while its branch is closed. Use a <fieldset>.`,
			element,
		);
	}
}

/**
 * Shows and enables each `[data-branch]` element of a form while its condition holds, and hides
 * and disables the others. Returns what stops it.
 */
export function syncBranches(form: HTMLFormElement): () => void {
	if (import.meta.env.DEV) reportUnclosed(form);
	const sync = () => {
		const branches = form.querySelectorAll<HTMLElement>("[data-branch]");
		// What a branch disables is not in the FormData, by which another may be open. As many times
		// as there are branches settle them all, but those that close each other, which never do.
		for (const _ of branches) {
			const sent = new FormData(form);
			for (const element of branches) {
				const { branch, when } = element.dataset;
				const values = sent.getAll(branch as string);
				const wanted: unknown[] | undefined = when && JSON.parse(when);
				const active = wanted
					? values.some((value) => wanted.includes(value))
					: values.length > 0 && values[0] !== "false";
				element.hidden = !active;
				if ("disabled" in element) element.disabled = !active;
			}
		}
	};
	const controller = new AbortController();
	const { signal } = controller;
	// Of the document, as a control may be outside the form, and its by the `form` attribute.
	form.getRootNode().addEventListener("change", sync, { signal });
	// The browser resets the controls after the event, and after its microtasks.
	form.addEventListener("reset", () => setTimeout(sync), { signal });
	addEventListener("pageshow", sync, { signal });
	sync();
	return () => controller.abort();
}
