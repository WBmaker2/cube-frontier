import * as THREE from 'three';

const DAY = new THREE.Color(0x9fd3d8), DUSK = new THREE.Color(0xe8a46a), NIGHT = new THREE.Color(0x0b1830);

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
