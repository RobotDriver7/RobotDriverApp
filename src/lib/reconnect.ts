const USB_KEY = "huenit-usb";

export interface UsbMemory {
  baud: number;
  savedAt: number;
}

export function rememberUsb(baud: number): void {
  localStorage.setItem(USB_KEY, JSON.stringify({ baud, savedAt: Date.now() } satisfies UsbMemory));
}

export function rememberedUsb(): UsbMemory | null {
  try {
    const raw = localStorage.getItem(USB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UsbMemory;
    if (!Number.isFinite(parsed.baud)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function forgetUsb(): void {
  localStorage.removeItem(USB_KEY);
}
