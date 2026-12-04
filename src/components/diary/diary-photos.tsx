"use client";

import * as React from "react";
import { X } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { PhotoSourceButtons } from "@/components/common/photo-source";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { deleteDiaryPhoto, signedPhotoUrls, useDiary, type DiaryPhoto } from "@/data/diary";
import type { Result } from "@/data/store";

/** Thumbnails for a diary entry (private bucket → signed URLs). While editing: add (camera/upload) and remove photos. */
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
  const [removing, setRemoving] = React.useState<DiaryPhoto | null>(null);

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

  async function onFiles(files: File[]) {
    if (!files.length || !upload || !ensureSaved) return;
    setBusy(true);
    setError(null);
    const id = await ensureSaved();
    if (!id) {
      setBusy(false);
      setError("Save the entry first (check the highlighted fields).");
      return;
    }
    for (const f of files) {
      const r = await upload(id, f);
      if (!r.ok) {
        setError(r.error);
        break;
      }
    }
    setBusy(false);
  }

  const size = compact ? "size-14" : "size-20";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <div key={p.id} className={`group relative ${size}`}>
            <button
              type="button"
              onClick={() => setViewing(p)}
              className="bg-muted size-full overflow-hidden rounded-md"
              aria-label={`Open photo ${p.fileName ?? ""}`}
            >
              {urls[p.storagePath] ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed private URLs
                <img src={urls[p.storagePath]} alt="" className="size-full object-cover" loading="lazy" />
              ) : null}
            </button>
            {canUpload ? (
              <button
                type="button"
                onClick={() => setRemoving(p)}
                className="bg-background/90 text-foreground hover:bg-destructive absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full border shadow-sm hover:text-white"
                aria-label={`Remove photo ${p.fileName ?? ""}`}
                title="Remove photo"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        ))}
        {canUpload ? (
          <PhotoSourceButtons onFiles={onFiles} busy={busy} variant="tiles" tileClassName={size} />
        ) : null}
      </div>
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this photo?"
        description="It will be deleted from this diary entry for everyone. This can't be undone."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!removing) return { ok: true };
          const r = await deleteDiaryPhoto(removing.id);
          if (r.ok) setRemoving(null);
          return r;
        }}
      />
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
