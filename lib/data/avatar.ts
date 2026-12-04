// Profile photo: shrink on the device, keep a local copy for instant/offline display,
// store it server-side so it follows the profile to any device.
import { apiJson, apiUrl } from "./api";

const LOCAL_KEY = "zyphcalc:avatar"; // { id: string | null, dataUrl, pending }
export const AVATAR_PX = 512;

type Local = { id: string | null; dataUrl: string; pending: boolean };

export function readLocalAvatar(): Local | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as Local) : null;
  } catch {
    return null;
  }
}
export function writeLocalAvatar(v: Local | null) {
  try {
    if (v) localStorage.setItem(LOCAL_KEY, JSON.stringify(v));
    else localStorage.removeItem(LOCAL_KEY);
  } catch {
    /* storage full — the server copy still works */
  }
}

/** Center-crop to a square, resize to 512 px, JPEG. Works with iPhone camera / library photos. */
export async function processImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn't read that image"));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error("Couldn't read that image");
    const out = Math.min(AVATAR_PX, side);
    const c = document.createElement("canvas");
    c.width = out;
    c.height = out;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
    return c.toDataURL("image/jpeg", 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadAvatar(code: string, dataUrl: string): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  try {
    const r = await apiJson<{ id?: string; error?: string }>("/api/avatar", { method: "POST", body: JSON.stringify({ code, image: dataUrl }) });
    if (!r.ok || !r.data.id) return { ok: false, error: r.data.error || `Upload failed (${r.status})`, status: r.status };
    return { ok: true, id: r.data.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error", status: 0 };
  }
}

export async function removeAvatarRemote(code: string) {
  try {
    await apiJson("/api/avatar", { method: "POST", body: JSON.stringify({ code, remove: true }) });
  } catch {
    /* best effort */
  }
}

export const avatarUrl = (id: string) => apiUrl(`/api/avatar/${id}`);
