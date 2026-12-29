import { ApiError } from '../guess-who/api';

const MAX_SIDE = 900;

const QUALITY = 0.85;

/** Part of a picture, in its own pixels. */
export type Area = { x: number; y: number; width: number; height: number };

/** Opens a picture from a temporary address made with URL.createObjectURL. */
export async function open(url: string, label: string) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(`Couldn't open ${label}. Try saving it as a JPEG first.`);
  }
  return image;
}

/** Cuts out part of a picture and shrinks it. Redrawing it also drops hidden details such as where it was taken. */
export async function cut(image: HTMLImageElement, area: Area): Promise<Blob> {
  const scale = Math.min(1, MAX_SIDE / Math.max(area.width, area.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff'; // see-through images would otherwise turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error("Couldn't save that picture. Try a smaller one.");
  return blob;
}

/** Shrinks a whole picture. */
export async function shrink(picture: Blob, label: string): Promise<Blob> {
  const url = URL.createObjectURL(picture);
  try {
    const image = await open(url, label);
    return await cut(image, { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** "grandma-sue.jpg" becomes "Grandma Sue"; camera names like IMG_2041 are ignored. */
export function nameFromFile(fileName: string) {
  const name = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (/\d{3,}/.test(name) || /^(img|image|photo|picture|dsc|pxl|screenshot|fullsize|unnamed|download)\b/i.test(name)) return '';
  return name.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

/** Has the server fetch a picture from another site. */
export async function fetchLink(url: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch('/api/games/people/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new ApiError("Can't reach the site. Check your connection.", 0);
  }
  if (response.ok) return response.blob();
  const body = await response.json().catch(() => null);
  throw new ApiError(body?.error || "Couldn't open that link.", response.status);
}

export const linksIn = (text: string) => text.split(/\s+/).filter((word) => /^(https?:\/\/|www\.)\S+\.\S+/i.test(word));
