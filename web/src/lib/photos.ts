import { ApiError } from "./api";

export const photoSrc = (path: string | null, url: string | null) =>
  path ? `/api/photo?path=${encodeURIComponent(path)}` : url;

/** Our server opens the link, because other sites don't share their images with the browser. */
export async function openPhotoLink(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch("/api/photo-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
  if (!response.ok) throw new ApiError("photo-link", response.status);
  return response.blob();
}

/** Any image the browser can read, as a JPEG no bigger than the screen needs. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "white"; // behind see-through images
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/jpeg", 0.85),
  );
}

export async function uploadPhoto(photo: Blob): Promise<string> {
  const response = await fetch("/api/photo", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photo });
  if (!response.ok) throw new ApiError("photo", response.status);
  return ((await response.json()) as { path: string }).path;
}
