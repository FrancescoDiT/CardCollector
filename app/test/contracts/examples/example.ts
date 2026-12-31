import type { z } from "zod";
import type { Operation } from "../../../src/contracts/core.ts";

type Details<Errors> = { [Code in keyof Errors]?: Errors[Code] extends z.ZodType ? z.input<Errors[Code]> : never };

/** One real call for each operation: what goes in, what comes out, and the refusals that say more than their code. */
export type Example<Op extends Operation> = {
  input: z.input<Op["input"]>;
  output: Op["output"] extends z.ZodType ? z.input<Op["output"]> : null;
  refusals?: Details<Op["errors"]>;
};

type OperationKeys<Domain> = { [Key in keyof Domain]: Domain[Key] extends Operation ? Key : never }[keyof Domain];

/** An example for each operation of a file. A missing one does not compile. */
export type Examples<Domain> = { [Key in OperationKeys<Domain>]: Domain[Key] extends Operation ? Example<Domain[Key]> : never };
