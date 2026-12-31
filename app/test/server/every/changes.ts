import * as changes from "@/server/changes/changes.ts";
import { samples } from "../every.ts";

export default samples(changes, {
  undo: { inputs: ({ ChangeId: [changeId] }) => [{ changeId }] },
});
