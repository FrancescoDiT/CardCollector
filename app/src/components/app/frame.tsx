"use client";
// Who is signed in, the settings and the day, for every screen. One provider, in the layout of the signed in pages.
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Call, OutputOf, Result } from "@/contracts/core.ts";
import { SETTINGS, type change as saving, type frame as contract, type SettingName, type Settings } from "@/contracts/settings.ts";
import { UNSURE, useSender, type Answer } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import { useSteadyState } from "@/lib/steady-state.ts";

type Frame = OutputOf<typeof contract>;
type Change = (settings: Partial<Settings>) => Promise<Answer<typeof saving>>;
const Now = createContext<(Frame & { change: Change }) | null>(null);

export function useFrame() {
  const frame = useContext(Now);
  if (!frame) throw new Error("useFrame is only for the signed in pages");
  return frame;
}

const FIVE_MINUTES = 300_000;
/** The day of now in the time zone of the server (WU-20), also for who is travelling, written like the one of the frame. */
const dayNow = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });

/** `save` is the Server Action of `settings.change`: `<FrameProvider frame={await pageData(…)} save={changeSettings}>`. */
export function FrameProvider({ frame, save, children }: { frame: Frame; save: (call: Call<typeof saving>, drawnFor: string | null) => Promise<Result<typeof saving>>; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [seen, setSeen] = useState(frame);
  const [patches, setPatches] = useSteadyState<{ n: number; settings: Partial<Settings>; saved: boolean; missed?: boolean }[]>([]);
  if (seen !== frame) {
    setSeen(frame);
    // A frame that was read before a save can arrive after it. One without what was saved leaves it on top, and the page is read once more.
    const saved = Object.assign({}, ...patches.map((one) => (one.saved && !one.missed ? one.settings : {}))) as Partial<Settings>;
    const has = (Object.keys(saved) as SettingName[]).every((name) => frame.settings[name] === saved[name]);
    setPatches(patches.flatMap((one) => (!one.saved ? [one] : has || one.missed ? [] : [{ ...one, missed: true }])));
  }
  const missed = patches.findLast((one) => one.missed)?.n;
  useEffect(() => { if (missed) void reread(router); }, [missed, router]);
  // A window stays open over the night, and a link does not draw the layout again. The day that is shown is always the one of the server. The two clocks
  // are never the same. So it asks again after a while, until the server has the new day too.
  const asked = useRef({ day: "", at: 0 });
  useEffect(() => {
    const look = () => {
      const { day, at } = asked.current;
      if (document.visibilityState !== "visible" || dayNow() <= frame.today || (day === frame.today && performance.now() - at < FIVE_MINUTES)) return;
      asked.current = { day: frame.today, at: performance.now() };
      void reread(router);
    };
    look();
    const timer = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [router, path, frame.today]);

  /**
   * Saves settings, and shows them at once. They stay on top of the frame until one that was read after they were saved. When they are refused the control
   * goes back, and the screen says why from the answer. After an answer that says nothing sure the page is read again, so it shows what is really saved.
   */
  const send = useSender(save);
  const count = useRef(0);
  const change: Change = async (settings) => {
    const n = ++count.current;
    setPatches((all) => [...all, { n, settings, saved: false }]);
    const answer = await send(settings);
    setPatches((all) => (answer.ok ? all.map((one) => (one.n === n ? { ...one, saved: true } : one)) : all.filter((one) => one.n !== n)));
    const rereads = (Object.keys(settings) as SettingName[]).some((name) => "rereads" in SETTINGS[name].rest);
    if (answer.ok ? rereads : UNSURE.includes(answer.error.code)) void reread(router);
    return answer;
  };
  const settings = patches.reduce<Settings>((all, { settings: some }) => ({ ...all, ...some }), frame.settings);
  return <Now value={{ ...frame, settings, change }}>{children}</Now>;
}
