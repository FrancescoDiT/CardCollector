import "server-only";
import { cookies } from "next/headers";
import type { Settings } from "@/contracts/settings.ts";
import { LOOK, lookFrom } from "@/lib/look.ts";
import { viewerNow } from "./session.ts";

/** The settings of who is signed in. Without a session the look and the language of the last person of this browser, from a cookie, and the starting values for the rest. */
export const settingsNow = async (): Promise<Settings> => (await viewerNow())?.settings ?? lookFrom((await cookies()).get(LOOK)?.value);
