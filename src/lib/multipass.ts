/** Count explicit pass markers written by the generators. */
export function countPasses(gcode: string): number {
  const matches = gcode.match(/^; PASS \d+\/\d+/gm);
  if (matches?.length) return matches.length;
  return 1;
}

export function passLabel(pass: number, total: number): string {
  return `; PASS ${pass}/${total}`;
}
