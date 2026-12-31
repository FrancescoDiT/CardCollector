import type { Settings } from "@/contracts/settings.ts";

/** The four numbers of each palette, as in globals.css: hue and strength of the greys and of the accent. For what a style sheet cannot colour: a canvas, the slider, a drawing of every palette. */
export const PALETTES: Readonly<Record<Settings["palette"], { nh: number; nc: number; ah: number; ac: number }>> = {
  playmat: { nh: 212, nc: 0.024, ah: 188, ac: 0.105 },
  graphite: { nh: 262, nc: 0.006, ah: 252, ac: 0.13 },
  foil: { nh: 305, nc: 0.026, ah: 335, ac: 0.12 },
  felt: { nh: 158, nc: 0.024, ah: 128, ac: 0.12 },
};
