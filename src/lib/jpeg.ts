const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];

function indexOfMarker(buf: Uint8Array, marker: number[], from = 0): number {
  for (let i = from; i < buf.length - 1; i++) {
    if (buf[i] === marker[0] && buf[i + 1] === marker[1]) return i;
  }
  return -1;
}

/** Pull complete JPEG frames (FF D8 … FF D9) out of a serial byte stream. */
export class JpegAssembler {
  private buf = new Uint8Array(0);

  push(chunk: Uint8Array): Uint8Array[] {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;
    const frames: Uint8Array[] = [];
    while (true) {
      const start = indexOfMarker(this.buf, SOI);
      if (start < 0) {
        this.buf = this.buf.length > 1 ? this.buf.slice(-1) : this.buf;
        break;
      }
      const end = indexOfMarker(this.buf, EOI, start + 2);
      if (end < 0) {
        this.buf = this.buf.slice(start);
        if (this.buf.length > 2_000_000) this.buf = new Uint8Array(0);
        break;
      }
      frames.push(this.buf.slice(start, end + 2));
      this.buf = this.buf.slice(end + 2);
    }
    return frames;
  }
}
