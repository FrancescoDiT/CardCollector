/** The system asks for less motion, for what is moved by a program and not by the style sheet. */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
