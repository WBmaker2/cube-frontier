import * as THREE from 'three';

// muted, slightly grey-blue sky (eye comfort): less cyan glare by day, a soft peach dusk, a deep blue night that is not pitch black
const DAY = new THREE.Color(0xa3c1d4), DUSK = new THREE.Color(0xd6a588), NIGHT = new THREE.Color(0x14203a);

/** phase t in 0..1 of the day part / night part (design §3.5). Returns sky colour and daylight factor. */
export function skyFor(phase: 'day' | 'night', t: number): { color: THREE.Color; daylight: number } {
  if (phase === 'day') {
    const edge = Math.min(t, 1 - t); // 0 at dawn/dusk
    const k = Math.min(1, edge / 0.08);
    return { color: DUSK.clone().lerp(DAY, k), daylight: 0.35 + 0.65 * k };
  }
  const edge = Math.min(t, 1 - t);
  const k = Math.min(1, edge / 0.1);
  return { color: DUSK.clone().lerp(NIGHT, k), daylight: 0.35 - 0.23 * k };
}

/** Where the sun (by day) or moon (by night) is on its arc: 0 = east horizon, π/2 = overhead, π = west; the night adds π. */
export function celestialAngle(phase: 'day' | 'night', t: number): number {
  return (phase === 'day' ? 0 : Math.PI) + t * Math.PI;
}
