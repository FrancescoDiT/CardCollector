import type * as changes from "../../../src/contracts/changes.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof changes> = {
  undo: {
    input: { changeId: "5f0c7a52-6a3e-4a55-9d0f-0b9f2f4b8f11" },
    output: {
      notes: [
        { kind: "copiesSentBack", copies: 1, takes: { kind: "game", game: "pokemon" } },
        { kind: "copiesLeftOut", copies: 2, because: "notAccepted", takes: { kind: "game", game: "magic" } },
      ],
    },
    refusals: {
      alreadyUndone: { notes: [{ kind: "copiesLeftOut", copies: 2, because: "used", takes: null }] },
      undoRefused: { reason: "copiesAssigned", copies: 1, collections: [{ collectionId: "7", name: "Trade binder" }] },
    },
  },
};
