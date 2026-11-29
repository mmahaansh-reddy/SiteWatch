"use client";

import * as React from "react";
import { Camera } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { signedPhotoUrls, useDiary, type DiaryPhoto } from "@/data/diary";
import type { Result } from "@/data/store";

/** Thumbnails for a diary entry (private bucket → signed URLs), with optional camera upload. */
export function DiaryPhotos({
  diaryId,
  canUpload,
  ensureSaved,
  upload,
  compact,
}: {
  diaryId: string | null;
  canUpload?: boolean;
  ensureSaved?: () => Promise<string | null>;
  upload?: (diaryId: string, file: File) => Promise<Result>;
  compact?: boolean;
}) {
  const all = useDiary((s) => s.photos);
  const photos = diaryId ? all.filter((p) => p.diaryId === diaryId) : [];
  const [urls, setUrls] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<DiaryPhoto | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  const key = photos
    .filter((p) => !urls[p.storagePath])
    .map((p) => p.storagePath)
    .join("|");
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    void signedPhotoUrls(key.split("|")).then((u) => live && setUrls((prev) => ({ ...prev, ...u })));
    return () => {
      live = false;
    };
  }, [key]);

  async function onFiles(files: FileList | null) {
    if (!files?.length || !upload || !ensureSaved) return;
    setBusy(true);
    setError(null);
    const id = await ensureSaved();
    if (!id) {
      setBusy(false);
      setError("Save the entry first (check the highlighted fields).");
      return;
    }
    for (const f of Array.from(files)) {
      const r = await upload(id, f);
      if (!r.ok) {
        setError(r.error);
        break;
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  const size = compact ? "size-14" : "size-20";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setViewing(p)}
            className={`bg-muted ${size} overflow-hidden rounded-md`}
            aria-label={`Open photo ${p.fileName ?? ""}`}
          >
            {urls[p.storagePath] ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed private URLs
              <img src={urls[p.storagePath]} alt="" className="size-full object-cover" loading="lazy" />
            ) : null}
          </button>
        ))}
        {canUpload ? (
          <>
            <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
            <Button
              type="button"
              variant="outline"
              className={`${size} flex-col gap-1 text-xs`}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Camera aria-hidden /> {busy ? "…" : "Add"}
            </Button>
          </>
        ) : null}
      </div>
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="bottom" className="h-[90dvh] bg-black p-2">
          <SheetHeader className="sr-only">
            <SheetTitle>Diary photo</SheetTitle>
            <SheetDescription>{viewing?.fileName}</SheetDescription>
          </SheetHeader>
          {viewing && urls[viewing.storagePath] ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed private URLs
            <img src={urls[viewing.storagePath]} alt="Diary photo" className="mx-auto h-full max-w-full object-contain" />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
