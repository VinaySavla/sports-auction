"use client";
import { fetchWithTimeout } from "@/lib/client-http";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { imageUrl } from "@/lib/player-fields";

const fullPhoto = { scale: 1, x: 0, y: 0 };

export function RecordImage({
  src,
  alt,
  fallback,
  className = "",
  contain = false,
  thumbnail = false,
  zoomPreview = false,
}: {
  src?: string;
  alt: string;
  fallback: ReactNode;
  className?: string;
  contain?: boolean;
  thumbnail?: boolean;
  zoomPreview?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLButtonElement>(null);
  const [zoom, setZoom] = useState(fullPhoto);
  useEffect(() => {
    const frame = preview.current;
    if (!zoomPreview || !previewOpen || !frame) return;

    const zoomAtCursor = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault();
      const { left, top, width, height } = frame.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
      const multiplier = Math.exp(-event.deltaY * unit * 0.002);
      const cursorX = event.clientX - left;
      const cursorY = event.clientY - top;
      setZoom(current => {
        const scale = Math.max(1, Math.min(6, current.scale * multiplier));
        if (scale === current.scale) return current;
        const ratio = scale / current.scale;
        return {
          scale,
          x: Math.min(0, Math.max(width * (1 - scale), cursorX * (1 - ratio) + current.x * ratio)),
          y: Math.min(0, Math.max(height * (1 - scale), cursorY * (1 - ratio) + current.y * ratio)),
        };
      });
    };

    frame.addEventListener("wheel", zoomAtCursor, { passive: false });
    const resize = new ResizeObserver(() => setZoom(fullPhoto));
    resize.observe(frame);
    return () => {
      frame.removeEventListener("wheel", zoomAtCursor);
      resize.disconnect();
    };
  }, [previewOpen, zoomPreview]);
  let url = "";
  try {
    url = imageUrl(src || "");
  } catch {
    /* Invalid legacy links use the placeholder. */
  }
  if (!url || failed === url) {
    return thumbnail ? <span className="record-thumbnail">{fallback}</span> : <>{fallback}</>;
  }
  const image = (
    <Image
      unoptimized
      src={url}
      alt={alt}
      width={600}
      height={600}
      className="record-image"
      style={{ objectFit: contain ? "contain" : "cover" }}
      onError={() => setFailed(url)}
    />
  );
  return (
    <>
      <button
        type="button"
        className={`record-photo-trigger ${thumbnail ? "record-thumbnail" : ""} ${className}`}
        aria-label={`Enlarge photo of ${alt}`}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          setPreviewOpen(true);
        }}
      >
        {image}
      </button>
      <dialog
        ref={dialog}
        className="record-image-dialog"
        aria-label={alt}
        onClose={() => {
          setPreviewOpen(false);
          setZoom(fullPhoto);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <button
            type="button"
            ref={preview}
            className={`record-image-dialog-photo${zoomPreview ? " zoomable" : ""}`}
            aria-label="Close enlarged photo"
            title={zoomPreview ? "Scroll over the photo to zoom. Click to close." : undefined}
            onClick={() => dialog.current?.close()}
        >
          {previewOpen && (
            <Image
              unoptimized src={url} alt={alt} width={600} height={600}
              style={zoomPreview && zoom.scale !== 1 ? {
                transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
              } : undefined}
            />
          )}
        </button>
      </dialog>
    </>
  );
}

export function ImageField({
  name,
  label,
  initial,
  disabled,
  uploading,
}: {
  name: string;
  label: string;
  initial?: string;
  disabled?: boolean;
  uploading: (value: boolean) => void;
}) {
  const [url, setUrl] = useState(initial || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="image-editor-field">
      <label>
        {label}
        <input
          name={name}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          maxLength={2048}
          placeholder="HTTPS / Google Drive link, or upload below"
          disabled={disabled || busy}
        />
      </label>
      <label className="image-upload-label">
        Upload {label.toLowerCase()}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled || busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setError("");
            if (file.size > 5 * 1024 * 1024) {
              setError("Choose an image up to 5 MB.");
              return;
            }
            setBusy(true);
            uploading(true);
            try {
              const form = new FormData();
              form.set("file", file);
              const response = await fetchWithTimeout(
                "/api/media",
                {
                  method: "POST",
                  body: form,
                },
                30000,
              );
              const result = await response.json();
              if (!response.ok)
                throw new Error(result.error || "Upload failed.");
              setUrl(result.url);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
              uploading(false);
            }
          }}
        />
      </label>
      {busy && <p role="status">Uploading…</p>}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {url && (
        <RecordImage
          src={url}
          alt={`${label} preview`}
          className="image-field-preview"
          contain
          fallback={
            <p>Preview unavailable. Drive images must be shared for viewing.</p>
          }
        />
      )}
      <small>PNG, JPEG or WebP, up to 5 MB. Photos and logos are public.</small>
    </div>
  );
}
