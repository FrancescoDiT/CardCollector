import * as health from "@/server/health/health.ts";
import { samples } from "../every.ts";

export default samples(health, {
  sources: { inputs: () => [{}] },
  problems: { inputs: () => [{}] },
});
