// What prg() keeps of a submission, for getForm() to read as the page renders.

/** What a form sent, of the action it names. */
export interface Submission {
	name: string;
	/** Not an object: the names are the sender's, and `toString` may be one. */
	values: Map<string, string[]>;
}

/** By the request's `locals`, which a rewrite keeps, and its `Request` it does not. */
export const submissions = new WeakMap<object, Submission>();
