/** Turn **bold** and *italic* markers into safe HTML. Other text is escaped. */
export function richTextHtml(source: string): string {
  const escaped = source
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

export function fillRichText(node: HTMLElement, source: string): void {
  node.innerHTML = richTextHtml(source);
}
