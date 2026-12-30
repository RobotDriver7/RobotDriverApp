export interface BytePort {
  write(data: Uint8Array): Promise<void>;
  /** Begin delivering inbound bytes. Resolves when reading has started. */
  start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
}

export function encodeAscii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0x7f;
  }
  return bytes;
}

export function decodeAscii(chunk: Uint8Array): string {
  let text = "";
  for (const byte of chunk) text += String.fromCharCode(byte);
  return text;
}
