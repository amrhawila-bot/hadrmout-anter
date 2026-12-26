import { QueryClient } from "@tanstack/react-query";

// Minimal stand-ins for the Muse SDK client helpers used by the shared UI.
// The standalone Vercel build has no Muse shell, safe-area scrim, failure
// notice host, or server action endpoint.
export const spaceQueryClient = new QueryClient();

export function SafeAreaTopScrim(_props: { backgroundColor?: string }) {
  return null;
}

export function setFailureNoticeText(
  _fn: (error: unknown, message: string) => string,
) {
  // Errors are shown beside the control that started them in the UI.
}

export type ApiRequest<TApi, TName extends keyof TApi> =
  TApi[TName] extends (args: infer TArgs) => unknown ? TArgs : never;
export type ApiResponse<TApi, TName extends keyof TApi> =
  TApi[TName] extends (...args: never[]) => Promise<infer TResult>
    ? TResult
    : never;

export function createActionClient<TApi>(): TApi {
  throw new Error("Server actions are not available in the standalone build");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function originalFileToBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { dataBase64: bytesToBase64(bytes), mimeType: file.type };
}

// Admin photos are kept in this browser's localStorage in the standalone
// build, so resize/compress uploads before saving them. A 1400px JPEG is
// plenty for a menu card and keeps several edited items within quota.
export async function fileToBase64(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("الصورة لازم تكون JPG أو PNG أو WebP");
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return originalFileToBase64(file);
    ctx.fillStyle = "#fff6e6";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) return originalFileToBase64(file);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { dataBase64: bytesToBase64(bytes), mimeType: "image/jpeg" };
  } catch {
    return originalFileToBase64(file);
  }
}
