export const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** Whose plan a line is about. A person of another family (Person.from) is on that family's plan, which mine cannot change. */
export const planOf = (from?: string | null) => (from ? `The plan of ${from}` : "Your plan");
