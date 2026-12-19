export type Pose = { x: number; y: number; z: number; yaw: number };
export const INTERP_DELAY = 100;

/** Buffers timestamped poses and renders them 100 ms in the past. */
export class Interp {
  private s: { t: number; p: Pose }[] = [];
  push(t: number, p: Pose) { this.s.push({ t, p }); if (this.s.length > 20) this.s.shift(); }
  at(now: number): Pose | null {
    if (!this.s.length) return null;
    const rt = now - INTERP_DELAY;
    if (rt <= this.s[0].t) return this.s[0].p;
    for (let i = this.s.length - 1; i > 0; i--) {
      const a = this.s[i - 1], b = this.s[i];
      if (rt >= a.t && rt <= b.t) {
        const k = (rt - a.t) / Math.max(1, b.t - a.t);
        let dy = b.p.yaw - a.p.yaw;
        if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
        return { x: a.p.x + (b.p.x - a.p.x) * k, y: a.p.y + (b.p.y - a.p.y) * k, z: a.p.z + (b.p.z - a.p.z) * k, yaw: a.p.yaw + dy * k };
      }
    }
    return this.s[this.s.length - 1].p;
  }
}
