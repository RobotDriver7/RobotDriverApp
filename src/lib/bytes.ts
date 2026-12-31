export interface BytePort {
  write(data: Uint8Array): Promise<void>;
  /** Begin delivering inbound bytes. Resolves when reading has started. */
  start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  setBaud?(baudRate: number): Promise<void>;
}

export function encodeAscii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0x7f;
  }
  return bytes;
}

export function decodeAscii(chunk: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(chunk);
}

export function createByteDecoder(): { push(chunk: Uint8Array): string } {
  const decoder = new TextDecoder("utf-8", { fatal: false });
  return {
    push(chunk: Uint8Array): string {
      return decoder.decode(chunk, { stream: true });
    },
  };
}
