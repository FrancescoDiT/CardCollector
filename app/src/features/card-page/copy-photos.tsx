"use client";
import { CameraIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { useRef, type ChangeEvent, type ReactNode } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { MAX_PHOTOS } from "@/contracts/photos.ts";
import type { LocalName } from "@/contracts/values.ts";
import { useFormat, useSentence, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import type { Doors } from "./doors.ts";
import { PhotoList, THUMBNAIL } from "./photo-list.tsx";
import type { Holding } from "./row-parts.tsx";
import { canRetry, useUploads, type Upload } from "./use-uploads.ts";

/** Without the format of the iPhone, which the server can read: so the telephone sends a JPEG of its own, much smaller than what it would become. */
const TYPES = "image/jpeg,image/png,image/webp";

/** The photos of one kind of copy, and the buttons that add others. */
export function CopyPhotos({ of, name, onRemove }: { of: Holding; name: z.output<typeof LocalName>; onRemove: Doors["onRemovePhoto"] }) {
  const t = useT("cardPage.photos");
  const { integer } = useFormat();
  const { holdingId, photos } = of;
  const { uploads, start, retry, leaveOut } = useUploads(holdingId, photos);
  const going = uploads.filter(({ refused }) => refused === null);
  const refused = uploads.filter((one) => one.refused !== null);
  const full = photos.length + going.length >= MAX_PHOTOS;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <PhotoList photos={photos} of={of} name={name} onRemove={onRemove} />
        {going.map((one) => <Going key={one.uploadId} upload={one} />)}
        <FileButton label={t("add")} icon={<ImagePlusIcon />} off={full} multiple onFiles={start} />
        {/* It opens the camera at once. */}
        <FileButton label={t("take")} icon={<CameraIcon />} off={full} capture="environment" onFiles={start} className="hidden pointer-coarse:inline-flex" />
        {full && <span className="text-xs text-muted-foreground">{t("full", { n: integer(MAX_PHOTOS) })}</span>}
      </div>
      {refused.length > 0 && <ul className="mt-2 flex flex-col gap-2">{refused.map((one) => <Refused key={one.uploadId} upload={one} onRetry={() => retry(one)} onLeave={() => leaveOut(one)} />)}</ul>}
    </>
  );
}

function FileButton({ label, icon, off, onFiles, className, ...input }: { label: string; icon: ReactNode; off: boolean; onFiles: (files: File[]) => void; className?: string; multiple?: boolean; capture?: "environment" }) {
  const field = useRef<HTMLInputElement>(null);
  const choose = ({ target }: ChangeEvent<HTMLInputElement>) => {
    onFiles([...(target.files ?? [])]);
    target.value = ""; // so the same file can be chosen again
  };
  return (
    <>
      <Button variant="outline" size="sm" className={className} aria-disabled={off || undefined} onClick={() => { if (!off) field.current?.click(); }}>{icon}{label}</Button>
      <input ref={field} type="file" accept={TYPES} hidden aria-label={label} onChange={choose} {...input} />
    </>
  );
}

/** A photo on its way. The browser shows the file itself, already upright. */
function Going({ upload: { file, address, part } }: { upload: Upload }) {
  const t = useT("cardPage.photos");
  const percent = Math.round(part * 100);
  return (
    <span role="progressbar" aria-label={t("sending", { name: file.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} title={file.name} className={cn(THUMBNAIL, "bone inline-block")}>
      <img src={address} alt="" onError={({ currentTarget }) => { currentTarget.hidden = true; }} className="size-full object-cover opacity-50" />
      <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-background/80"><span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} /></span>
    </span>
  );
}

/** A file that has not become a photo, and why. */
function Refused({ upload, onRetry, onLeave }: { upload: Upload; onRetry: () => void; onLeave: () => void }) {
  const t = useT("cardPage.photos");
  const words = useT("common.action");
  const sentence = useSentence();
  const { file: { name }, refused } = upload;
  return (
    <li className="flex items-start gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-3 text-sm">
      <p role="alert" className="min-w-0 flex-1 py-0.5 wrap-anywhere">{t("refused", { name, why: sentence(refused!) })}</p>
      {canRetry(upload) && <Button variant="outline" size="sm" onClick={onRetry}>{words("tryAgain")}</Button>}
      <Button variant="ghost" size="icon-sm" aria-label={t("leave", { name })} title={t("leave", { name })} onClick={onLeave}><XIcon /></Button>
    </li>
  );
}
