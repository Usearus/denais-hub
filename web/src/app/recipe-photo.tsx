"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { getLauncher } from "@/lib/launcher";
import { openPhotoLink, shrinkPhoto } from "@/lib/photos";
import { Sheet } from "./dialogs";

/** Uploaded when the recipe is saved. `url` is the link it came from. */
export type NewPhoto = { data: Blob; src: string; url: string | null };

async function prepare(image: Blob, url: string | null): Promise<NewPhoto> {
  const data = await shrinkPhoto(image);
  return { data, src: URL.createObjectURL(data), url };
}

type AddPhotoProps = { kind: "tablet" | "phone"; onUse: (photo: NewPhoto) => void; onClose: () => void };

export function AddPhoto({ kind, onUse, onClose }: AddPhotoProps) {
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<NewPhoto | null>(null);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const launcher = getLauncher();
  const canPick = !launcher || !!launcher.keepAwake; // older launchers have no photo picker

  useEffect(() => {
    setFound(null);
    setError("");
    const link = url.trim();
    if (!link) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const photo = await prepare(await openPhotoLink(link, stop.signal), link);
        if (!stop.signal.aborted) setFound(photo);
      } catch {
        if (stop.signal.aborted) return;
        setError(`That link doesn’t open an image.${canPick ? ` Check it, or choose a photo from this ${kind}.` : ""}`);
      }
    }, 600);
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [url, kind, canPick]);

  async function pick(chosen: File | undefined) {
    if (!chosen) return;
    try {
      onUse(await prepare(chosen, null));
    } catch {
      setError("That photo can’t be opened. Try another one.");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (found) onUse(found);
  }

  return (
    <Sheet title="Add photo" form full typing={false} onClose={onClose}>
      <form onSubmit={submit}>
        {canPick && (
          <button type="button" className="button pick" onClick={() => file.current?.click()}>
            Choose from this {kind}
          </button>
        )}
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <label htmlFor="photo-link">{canPick ? "Or paste an image link" : "Paste an image link"}</label>
        <input
          id="photo-link"
          className="input"
          inputMode="url"
          placeholder="https://"
          autoComplete="off"
          maxLength={2000}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        {found && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="photo-preview" src={found.src} alt="" />
        )}
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!found}>
            Use photo
          </button>
        </div>
      </form>
    </Sheet>
  );
}
