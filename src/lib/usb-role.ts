/** HUENIT camera and arm can share FTDI 0403:6015. The product string decides the role. */

export interface UsbIdentity {
  vendorId?: number;
  productId?: number;
  productName?: string;
  serialNumber?: string;
  manufacturerName?: string;
}

function text(value: string | undefined): string {
  return (value || "").toUpperCase();
}

/** Product string wins. Serial is only a fallback when the product string is empty. */
export function usbRole(device: UsbIdentity): "camera" | "arm" {
  const product = text(device.productName);
  if (product.includes("HUECAM")) return "camera";
  if (product.includes("HUEARM")) return "arm";
  if (!product && text(device.serialNumber).includes("HUECAM")) return "camera";
  return "arm";
}

export function isHuenitUsb(device: UsbIdentity): boolean {
  return device.vendorId === 0x0403 && device.productId === 0x6015;
}

export function usbRoleLabel(device: UsbIdentity): string {
  const role = usbRole(device);
  const product = device.productName || device.serialNumber || "USB device";
  return role === "camera" ? `Camera ${product}` : `Arm ${product}`;
}
