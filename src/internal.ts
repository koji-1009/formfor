// What prg() tells the rest: what it keeps of a submission, for getForm() to read as the page
// renders, and what it does not, for the action's messages.

export type IsOmitted = (name: string, value: string) => boolean;

/** A checkbox, as "changePassword", holds no password, and may open the branch of one. */
export const isPassword: IsOmitted = (name, value) =>
	/password/i.test(name) && !["on", "true", "false"].includes(value);

/** By the request's `locals`, which values are not kept, where that is not `isPassword`. */
export const omitted = new WeakMap<object, IsOmitted>();

/** What a form sent, of the action it names. */
export interface Submission {
	name: string;
	/** Not an object: the names are the sender's, and `toString` may be one. */
	values: Map<string, string[]>;
}

/** By the request's `locals`, which a rewrite keeps, and its `Request` it does not. */
export const submissions = new WeakMap<object, Submission>();
