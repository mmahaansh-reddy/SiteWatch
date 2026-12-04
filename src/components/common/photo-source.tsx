"use client";

import * as React from "react";
import { Camera, ImagePlus, RefreshCw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Two ways to add photos: "Take photo" and "Upload".
 * - Phones/tablets: Take photo opens the native camera app (capture="environment"); Upload opens the gallery.
 * - Computers: browsers ignore `capture`, so Take photo opens a live camera view (getUserMedia).
 */
export function PhotoSourceButtons({
  onFiles,
  busy,
  variant = "buttons",
  tileClassName = "size-20",
}: {
  onFiles: (files: File[]) => void | Promise<void>;
  busy?: boolean;
  /** "buttons": two normal buttons. "tiles": two square tiles (for thumbnail rows). */
  variant?: "buttons" | "tiles";
  tileClassName?: string;
}) {
  const cameraInput = React.useRef<HTMLInputElement>(null);
  const uploadInput = React.useRef<HTMLInputElement>(null);
  const [liveCamera, setLiveCamera] = React.useState(false);

  function pick(list: FileList | null, el: HTMLInputElement | null) {
    const files = list ? Array.from(list) : [];
    if (el) el.value = "";
    if (files.length) void onFiles(files);
  }

  function takePhoto() {
    if (prefersNativeCamera()) cameraInput.current?.click();
    else setLiveCamera(true);
  }

  const tile = variant === "tiles";
  return (
    <>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files, e.target)} />
      <input ref={uploadInput} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files, e.target)} />
      <Button
        type="button"
        variant={tile ? "outline" : "default"}
        className={tile ? `${tileClassName} flex-col gap-1 text-xs` : "w-full sm:w-auto"}
        disabled={busy}
        onClick={takePhoto}
      >
        <Camera aria-hidden /> {busy ? (tile ? "…" : "Uploading…") : "Take photo"}
      </Button>
      <Button
        type="button"
        variant="outline"
        className={tile ? `${tileClassName} flex-col gap-1 text-xs` : "w-full sm:w-auto"}
        disabled={busy}
        onClick={() => uploadInput.current?.click()}
      >
        <ImagePlus aria-hidden /> Upload
      </Button>
      <CameraDialog
        open={liveCamera}
        onClose={() => setLiveCamera(false)}
        onCapture={(file) => {
          setLiveCamera(false);
          void onFiles([file]);
        }}
        onFallback={() => {
          setLiveCamera(false);
          uploadInput.current?.click();
        }}
      />
    </>
  );
}

/** Touch-first devices have a camera app that `capture` opens; computers don't. */
function prefersNativeCamera(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarse || mobileUa;
}

function CameraDialog({
  open,
  onClose,
  onCapture,
  onFallback,
}: {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallback: () => void;
}) {
  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(false);
  const [cameras, setCameras] = React.useState<MediaDeviceInfo[]>([]);
  const [cameraIndex, setCameraIndex] = React.useState(0);

  const stop = React.useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setReady(false);
  }, []);

  React.useEffect(() => {
    if (!open) {
      stop();
      return;
    }
    let cancelled = false;
    async function start() {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't open the camera. Use Upload instead.");
        return;
      }
      try {
        const deviceId = cameras[cameraIndex]?.deviceId;
        const s = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stop();
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        setReady(true);
        if (cameras.length === 0) {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) setCameras(all.filter((d) => d.kind === "videoinput"));
        }
      } catch (e) {
        const name = (e as DOMException)?.name;
        setError(
          name === "NotAllowedError"
            ? "Camera access is blocked. Allow the camera for this site (the camera icon in the address bar), then try again."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No camera was found on this device. Use Upload instead."
              : name === "NotReadableError"
                ? "The camera is being used by another app. Close it and try again."
                : "Couldn't open the camera. Use Upload instead.",
        );
      }
    }
    void start();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when opened or the camera changes
  }, [open, cameraIndex]);

  React.useEffect(() => stop, [stop]);

  function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        stop();
        onCapture(new File([blob], `photo-${stamp}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Take a photo</DialogTitle>
          <DialogDescription>Point the camera and press Capture. Your browser may ask to allow the camera first.</DialogDescription>
        </DialogHeader>
        <div className="relative aspect-video w-full overflow-hidden rounded-md bg-black">
          <video ref={video} playsInline muted className="size-full object-contain" />
          {!ready && !error ? (
            <p className="absolute inset-0 grid place-items-center text-sm text-white/70">Starting camera…</p>
          ) : null}
          {error ? (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">
              <p>{error}</p>
            </div>
          ) : null}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            {cameras.length > 1 ? (
              <Button type="button" variant="outline" onClick={() => setCameraIndex((i) => (i + 1) % cameras.length)}>
                <RefreshCw aria-hidden /> Switch camera
              </Button>
            ) : null}
            {error ? (
              <Button type="button" variant="outline" onClick={onFallback}>
                <ImagePlus aria-hidden /> Upload instead
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              <X aria-hidden /> Cancel
            </Button>
            <Button type="button" onClick={capture} disabled={!ready}>
              <Camera aria-hidden /> Capture
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
