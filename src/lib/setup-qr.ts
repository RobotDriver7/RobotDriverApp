import jsQR from "jsqr";
import QRCode from "qrcode";

export function drawSetupQr(canvas: HTMLCanvasElement, text: string): void {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const modules = qr.modules;
  const quiet = 4;
  const cells = modules.size + quiet * 2;
  const scale = Math.max(5, Math.floor(320 / cells));
  const size = cells * scale;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#111111";
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
}

export function decodeQrImage(image: ImageData): string | null {
  const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
  return found?.data ?? null;
}
