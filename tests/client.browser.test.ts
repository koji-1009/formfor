import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { syncBranches } from "../src/client.ts";

/** The ids of the branches that are open, each hidden and disabled as one. */
const open = () =>
	[...document.querySelectorAll<HTMLFieldSetElement>("[data-branch]")]
		.filter((element) => {
			if ("disabled" in element) expect(element.disabled).toBe(element.hidden);
			return !element.hidden;
		})
		.map(({ id }) => id);
const click = (id: string) =>
	userEvent.click(document.getElementById(id) as HTMLElement);

function render() {
	document.body.innerHTML = `<form>
		<input type="radio" name="method" value="ship" id="ship" checked>
		<input type="radio" name="method" value="pickup" id="pickup">
		<fieldset id="ship-fields" data-branch="method" data-when='["ship"]'>
			<input type="checkbox" name="fast" id="fast">
			<fieldset id="fast-fields" data-branch="fast"><input required></fieldset>
		</fieldset>
		<fieldset id="pickup-fields" data-branch="method" data-when='["pickup"]'></fieldset>
		<p id="note" data-branch="method" data-when='["locker","pickup"]'></p>
		<input type="hidden" name="off" value="false">
		<fieldset id="off-fields" data-branch="off"></fieldset>
		<button type="reset" id="undo">Reset</button>
	</form>`;
	return document.querySelector("form") as HTMLFormElement;
}

test("the branches follow the controls, those inside others too", async () => {
	const form = render();
	syncBranches(form);
	expect(open()).toEqual(["ship-fields"]);
	expect(form.checkValidity()).toBe(true);
	await click("fast");
	expect(open()).toEqual(["ship-fields", "fast-fields"]);
	expect(form.checkValidity()).toBe(false);
	await click("pickup");
	expect(open()).toEqual(["pickup-fields", "note"]);
	expect(form.checkValidity()).toBe(true);
});

test("the branches follow a control outside the form, which is its by an attribute", async () => {
	const form = render();
	form.insertAdjacentHTML(
		"beforeend",
		'<fieldset id="gift-fields" data-branch="gift"></fieldset>',
	);
	form.id = "order";
	form.insertAdjacentHTML(
		"afterend",
		'<input type="checkbox" name="gift" id="gift" form="order">',
	);
	syncBranches(form);
	expect(open()).toEqual(["ship-fields"]);
	await click("gift");
	expect(open()).toEqual(["ship-fields", "gift-fields"]);
});

test("a branch is open while one of several values is that of its condition", async () => {
	const form = render();
	form.innerHTML = `<input type="checkbox" name="tag" value="a" id="a" checked>
		<input type="checkbox" name="tag" value="b" checked>
		<fieldset id="a-fields" data-branch="tag" data-when='["a"]'></fieldset>`;
	syncBranches(form);
	expect(open()).toEqual(["a-fields"]);
	await click("a");
	expect(open()).toEqual([]);
});

test("a branch follows a control after it, which another branch closes", async () => {
	const form = render();
	form.insertAdjacentHTML(
		"afterbegin",
		'<fieldset id="slot-fields" data-branch="fast"><input required></fieldset>',
	);
	syncBranches(form);
	await click("fast");
	expect(open()).toEqual(["slot-fields", "ship-fields", "fast-fields"]);
	await click("pickup");
	expect(open()).toEqual(["pickup-fields", "note"]);
	await click("ship");
	expect(open()).toEqual(["slot-fields", "ship-fields", "fast-fields"]);
});

test("branches that close each other do not hang the page", () => {
	const form = render();
	form.innerHTML = `<fieldset data-branch="b" data-when='["1"]'>
			<input name="a" value="1">
		</fieldset>
		<fieldset data-branch="a" data-when='["1"]'><input name="b" value="2"></fieldset>
		<fieldset id="last" data-branch="c"></fieldset>
		<input name="c" value="1">`;
	syncBranches(form);
	expect(open()).toContain("last");
});

test("in development, a branch that cannot be disabled but has controls is told of", () => {
	const error = vi.spyOn(console, "error").mockImplementation(() => {});
	// Its <p> is a branch too, with nothing to disable.
	const form = render();
	syncBranches(form);
	expect(error).not.toHaveBeenCalled();
	const div = document.createElement("div");
	div.dataset.branch = "method";
	div.innerHTML = "<input required>";
	form.append(div);
	syncBranches(form);
	expect(error.mock.calls).toEqual([[expect.stringContaining("<div>"), div]]);
	vi.stubEnv("DEV", false);
	syncBranches(form);
	expect(error).toHaveBeenCalledTimes(1);
});

test("they follow a reset, by its button and by a script", async () => {
	const form = render();
	syncBranches(form);
	await click("pickup");
	await click("undo");
	await expect.poll(open).toEqual(["ship-fields"]);
	await click("pickup");
	form.reset();
	await expect.poll(open).toEqual(["ship-fields"]);
});

test("they follow what the browser restores, until stopped", async () => {
	const form = render();
	const stop = syncBranches(form);
	(document.getElementById("pickup") as HTMLInputElement).checked = true;
	dispatchEvent(new PageTransitionEvent("pageshow"));
	expect(open()).toEqual(["pickup-fields", "note"]);
	stop();
	await click("ship");
	expect(open()).toEqual(["pickup-fields", "note"]);
	dispatchEvent(new PageTransitionEvent("pageshow"));
	expect(open()).toEqual(["pickup-fields", "note"]);
	form.reset();
	// After what a reset would have set.
	await new Promise((resolve) => setTimeout(resolve));
	expect(open()).toEqual(["pickup-fields", "note"]);
});
