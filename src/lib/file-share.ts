/** Share a file through the system sheet, or save it when sharing is unavailable. */
export async function shareOrSaveFile(blob: Blob, filename: string, mime: string, title: string): Promise<"shared" | "saved"> {
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return "saved";
}

export function shareCanceled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
