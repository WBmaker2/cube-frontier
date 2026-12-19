/** Changed cells of one sub-chunk: local index (0..4095) → block id. */
export type SubDelta = Map<number, number>;

export function encodeDelta(d: SubDelta): Uint8Array {
  const out = new Uint8Array(d.size * 3);
  let o = 0;
  for (const [i, b] of d) { out[o++] = i >> 8; out[o++] = i & 255; out[o++] = b; }
  return out;
}

export function decodeDelta(buf: Uint8Array): SubDelta | null {
  if (buf.length % 3) return null;
  const d: SubDelta = new Map();
  for (let o = 0; o < buf.length; o += 3) {
    const i = (buf[o] << 8) | buf[o + 1];
    if (i > 4095) return null;
    d.set(i, buf[o + 2]);
  }
  return d;
}

export function applyDelta(base: Uint8Array, d: SubDelta): Uint8Array {
  const out = base.slice();
  for (const [i, b] of d) out[i] = b;
  return out;
}

export function mergeDelta(a: SubDelta, b: SubDelta): SubDelta {
  const out = new Map(a);
  for (const [i, v] of b) out.set(i, v);
  return out;
}

export function pruneDelta(base: Uint8Array, d: SubDelta): SubDelta {
  const out: SubDelta = new Map();
  for (const [i, b] of d) if (base[i] !== b) out.set(i, b);
  return out;
}
