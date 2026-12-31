import * as settings from "@/server/settings/settings.ts";
import { samples } from "../every.ts";

export default samples(settings, {
  frame: { inputs: () => [{}] },
  change: { inputs: () => [{ palette: "foil", accentHue: null, currency: "USD", "notice.magic.released": false }] },
  reset: { inputs: () => [{}] },
});
