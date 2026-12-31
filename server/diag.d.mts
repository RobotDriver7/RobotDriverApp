export function sanitizeText(value: unknown): string;
export function sanitizeEvent(event: unknown): {
  t: number;
  kind: string;
  text: string;
  data?: Record<string, string | number>;
};
export function handleDiagRequest(input: { method: string; url: string; body: string }): Promise<{
  status: number;
  headers: Record<string, string>;
  body: string;
}>;
export function readNodeBody(req: AsyncIterable<Uint8Array>): Promise<string | null>;
