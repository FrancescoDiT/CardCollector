import "server-only";
import { cache, type ComponentProps } from "react";
import * as cardPage from "@/server/card-page/card-page.ts";
import { settingsNow } from "@/server/look.ts";
import { pageData } from "@/server/next.ts";
import { CardHead } from "./card-head.tsx";
import { CardPicture } from "./card-picture.tsx";
import { CopiesPanel } from "./copies-panel.tsx";
import { MovementsPanel } from "./movements-panel.tsx";
import { OthersPanel } from "./others-panel.tsx";
import { PricePanel } from "./price-panel.tsx";

type Of = { printingId: string };

/** More than one block needs these two, and each is read once for each request. */
const headOf = cache((printingId: string) => pageData((viewer) => cardPage.head(viewer, { printingId })));
const copiesOf = cache((printingId: string) => pageData((viewer) => cardPage.copies(viewer, { printingId })));

export async function Picture({ printingId }: Of) {
  const [card, { holdings }] = await Promise.all([headOf(printingId), copiesOf(printingId)]);
  return <CardPicture card={card} photos={holdings.flatMap(({ photos, lang, condition }) => photos.map(({ photoId }) => ({ photoId, lang, condition })))} />;
}

export const Head = async ({ printingId, ...doors }: Of & Omit<ComponentProps<typeof CardHead>, "card">) => <CardHead card={await headOf(printingId)} {...doors} />;

export async function Prices({ printingId }: Of) {
  const input = { printingId, days: (await settingsNow()).defaultRange }; // the layout has read them already
  const [card, data] = await Promise.all([headOf(printingId), pageData((viewer) => cardPage.prices(viewer, input))]);
  return <PricePanel card={card} drawn={{ input, data }} />;
}

export async function Copies({ printingId, doors }: Of & Pick<ComponentProps<typeof CopiesPanel>, "doors">) {
  const [{ printing }, data] = await Promise.all([headOf(printingId), copiesOf(printingId)]);
  return <CopiesPanel printing={printing} data={data} doors={doors} />;
}

export async function Movements({ printingId, onCancel }: Of & Pick<ComponentProps<typeof MovementsPanel>, "onCancel">) {
  const input = { printingId, page: 1 };
  const [{ printing }, data] = await Promise.all([headOf(printingId), pageData((viewer) => cardPage.movements(viewer, input))]);
  return <MovementsPanel name={printing.name.text} drawn={{ input, data }} onCancel={onCancel} />;
}

export async function Others({ printingId }: Of) {
  const input = { printingId, page: 1 };
  return <OthersPanel drawn={{ input, data: await pageData((viewer) => cardPage.otherPrintings(viewer, input)) }} />;
}
