/** The same keys as the English texts, each with a text of another language. A key that is missing, or one too many, fails the type check. */
export type Same<Texts> = { readonly [Key in keyof Texts]: Texts[Key] extends string ? string : Same<Texts[Key]> };
