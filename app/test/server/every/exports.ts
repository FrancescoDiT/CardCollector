import * as files from "@/server/exports/exports.ts";
import { samples } from "../every.ts";

export default samples(files, { summary: { inputs: () => [{}] }, everything: { inputs: () => [{}] }, cards: { inputs: () => [{}] } });
