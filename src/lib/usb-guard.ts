export const USB_ALLOW = "Allow USB access for RobotDriver";
export const USB_NONE = "No camera found, check the cable carries data";

export interface UsbAccessRow {
  serialNumber?: string;
  permitted?: boolean;
}

/** Plain-language USB result. Never throws. */
export function usbAccessMessage(rows: readonly UsbAccessRow[], denied: boolean): string {
  if (!rows.length) return USB_NONE;
  if (denied || rows.some((row) => row.permitted === false)) return USB_ALLOW;
  return "";
}

export function usbFailureMessage(error: unknown, denied = false): string {
  const name = error instanceof DOMException ? error.name : "";
  const text = error instanceof Error ? error.message : String(error || "");
  if (denied || name === "NotAllowedError" || name === "SecurityError" || /permission|denied|not allowed|security/i.test(text)) return USB_ALLOW;
  if (name === "NotFoundError" || /no camera|no usb|not found|no device|cable/i.test(text)) return USB_NONE;
  return text.trim() || USB_NONE;
}
