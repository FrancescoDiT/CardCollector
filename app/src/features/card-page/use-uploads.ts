import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { add, type Photo } from "@/contracts/photos.ts";
import type { sentenceOf } from "@/i18n/errors.ts";
import { sendLargeFile, UNSURE } from "@/lib/calls.ts";
import { newId } from "@/lib/new-id.ts";
import { reread } from "@/lib/reread.ts";

const MAX_BYTES = add.sends!.maxBytes;
type SavedPhoto = z.output<typeof Photo>;
export type Upload = {
  /** The same when the file is sent again after a lost answer, so the photo is saved once. */
  uploadId: string;
  file: File;
  /** The file itself, for the small picture that is seen while it goes. */
  address: string;
  /** How much of it has gone, from 0 to 1. */
  part: number;
  photo: SavedPhoto | null;
  refused: Parameters<typeof sentenceOf>[0] | null;
};
/** The server would say the same, after the time that the file needs to arrive. */
const tooLarge = ({ size }: File): Upload["refused"] => (size > MAX_BYTES ? { code: "fileTooLarge", details: { maxBytes: MAX_BYTES } } : null);
export const canRetry = ({ refused }: Upload) => refused !== null && [...UNSURE, "signedOut"].includes(refused.code);

/** The photos of one kind of copy that are on their way. They go one after the other, in the order they were chosen, and each has its own answer. After the last one the page is read again. */
export function useUploads(holdingId: string, photos: readonly SavedPhoto[]) {
  const router = useRouter();
  const [uploads, setUploads] = useState<readonly Upload[]>([]);
  const line = useRef({ last: Promise.resolve(), waiting: 0 });
  const arrived = uploads.filter(({ photo }) => photos.some(({ photoId }) => photoId === photo?.photoId));
  if (arrived.length > 0) setUploads(uploads.filter((one) => !arrived.includes(one)));
  const addresses = useRef<string[]>([]);
  useEffect(() => () => { for (const address of addresses.current) URL.revokeObjectURL(address); }, []);

  const change = (uploadId: string, some: Partial<Upload>) => setUploads((all) => all.map((one) => (one.uploadId === uploadId ? { ...one, ...some } : one)));
  const send = ({ uploadId, file }: Upload) => {
    line.current.waiting++;
    line.current.last = line.current.last.then(async () => {
      const answer = await sendLargeFile(add, { holdingId, uploadId }, file, (part) => change(uploadId, { part }));
      change(uploadId, answer.ok ? { part: 1, photo: answer.data.photo } : { refused: answer.error });
      line.current.waiting--;
      if (line.current.waiting === 0) void reread(router);
    });
  };
  return {
    uploads: uploads.filter((one) => !arrived.includes(one)),
    start: (files: readonly File[]) => {
      const added = files.map((file): Upload => ({ uploadId: newId(), file, address: URL.createObjectURL(file), part: 0, photo: null, refused: tooLarge(file) }));
      addresses.current.push(...added.map(({ address }) => address));
      setUploads((all) => [...all, ...added]);
      added.filter(({ refused }) => refused === null).forEach(send);
    },
    retry: (upload: Upload) => {
      change(upload.uploadId, { part: 0, refused: null });
      send(upload);
    },
    leaveOut: ({ uploadId }: Upload) => setUploads((all) => all.filter((one) => one.uploadId !== uploadId)),
  };
}
