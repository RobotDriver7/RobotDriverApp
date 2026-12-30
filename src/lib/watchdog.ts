/** Turns the laser off if it stays on with no acknowledged motion for too long. */
export class LaserWatchdog {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private laserOn = false;

  constructor(
    private readonly timeoutMs: number,
    private readonly onTrip: () => void,
  ) {}

  setLaser(on: boolean): void {
    this.laserOn = on;
    this.kick();
  }

  kick(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.laserOn) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.laserOn) this.onTrip();
    }, this.timeoutMs);
  }

  stop(): void {
    this.laserOn = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
