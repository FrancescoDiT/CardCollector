import * as overview from "@/server/overview/overview.ts";
import { samples } from "../every.ts";

const SCOPES = () => [{}, { game: "yugioh" as const }, { game: "pokemon" as const }, { game: "magic" as const }];
const ONE_GAME = () => [{ game: "yugioh" as const }, { game: "pokemon" as const }, { game: "magic" as const }];

export default samples(overview, {
  binder: { inputs: SCOPES },
  value: { inputs: () => [{ days: 30 }, { game: "magic", days: 7 }, { game: "pokemon", days: 365 }] },
  games: { inputs: () => [{}] },
  topCards: { inputs: SCOPES },
  lookAt: { inputs: SCOPES },
  lastAdded: { inputs: SCOPES },
  collections: { inputs: SCOPES },
  releases: { inputs: SCOPES },
  completion: { inputs: ONE_GAME },
  rarities: { inputs: ONE_GAME },
});
