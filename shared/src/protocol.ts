// Binary wire protocol (design §5.2). Decoders never throw: bad input → null.
export enum C { Move = 1, BlockReq = 2, Craft = 3, InvMove = 4, Chat = 5, Hello = 6, Attack = 7, Owner = 8, Use = 9, Eat = 10, Respawn = 11, SignText = 12 }
export enum S { Welcome = 101, SubDelta = 102, Players = 103, BlockSet = 104, Mobs = 105, Time = 106, Inv = 107, Chat = 108, Error = 109, Stats = 110, PlayerInfo = 111, Correct = 112, Container = 113, Mode = 114, Journal = 115, Goal = 116, Notice = 117, Signs = 118 }

export type ErrorCode = 'WORLD_FULL' | 'BAD_INVITE' | 'BANNED' | 'MAINTENANCE' | 'QUOTA' | 'ARCHIVED' | 'BAD_TOKEN' | 'KICKED' | 'LOCKED' | 'OUTDATED';
/**
 * Bump whenever a message is added or its layout changes. The client sends it as `v=` when joining;
 * a tab still running an older build is refused with OUTDATED and asked to reload.
 */
export const PROTOCOL_VERSION = 4;
/** Longest sign text, in characters. */
export const SIGN_MAX = 40;
/** Query string that joins a world: token plus protocol version. */
export const wsQuery = (token: string) => `token=${encodeURIComponent(token)}&v=${PROTOCOL_VERSION}`;
export const MAX_CLIENT_MSG = 1024;
export const MAX_CHAT = 200;

export type Stack = { item: number; count: number; durability?: number };
export type ClientMsg =
  | { t: C.Hello; token: string; nickname: string }
  | { t: C.Move; x: number; y: number; z: number; yaw: number; pitch: number; flags: number }
  | { t: C.BlockReq; op: 0 | 1; x: number; y: number; z: number; block: number; slot: number }
  | { t: C.Craft; recipe: string }
  | { t: C.InvMove; from: number; to: number }
  | { t: C.Chat; text: string }
  | { t: C.Attack; target: number; kind: number; slot: number } // kind 0 = player, 1 = mob; slot = held hotbar slot
  | { t: C.Owner; cmd: string; arg: string }
  | { t: C.Use; x: number; y: number; z: number; slot: number } // open chest / take soul chest
  | { t: C.Eat; slot: number }
  | { t: C.Respawn }
  /** Writes (or clears, with '') the words on a sign block. */
  | { t: C.SignText; x: number; y: number; z: number; text: string };

export type PlayerPose = { id: number; x: number; y: number; z: number; yaw: number };
export type MobPose = { id: number; kind: number; x: number; y: number; z: number; yaw: number; hp: number };
export type ServerMsg =
  | { t: S.Welcome; seed: number; playerId: number; spawn: [number, number, number]; epoch: number; now: number; pvp: boolean; mode: number; isOwner: boolean }
  | { t: S.SubDelta; cx: number; cy: number; cz: number; data: Uint8Array }
  | { t: S.Players; list: PlayerPose[] }
  | { t: S.BlockSet; x: number; y: number; z: number; block: number }
  | { t: S.Mobs; list: MobPose[] }
  | { t: S.Time; now: number; epoch: number }
  | { t: S.Inv; slots: (Stack | null)[] }
  | { t: S.Chat; from: string; text: string; system: boolean }
  | { t: S.Error; code: ErrorCode | string }
  | { t: S.Stats; hp: number; stamina: number; air: number }
  | { t: S.PlayerInfo; id: number; name: string; left: boolean }
  | { t: S.Correct; x: number; y: number; z: number }
  | { t: S.Container; x: number; y: number; z: number; slots: (Stack | null)[] }
  /** Spectating (owner only) and teacher pause, sent to each player when either changes. */
  | { t: S.Mode; spectator: boolean; paused: boolean }
  /** Unlocked explorer-journal entries; fresh = unlocked just now (toast). */
  | { t: S.Journal; ids: string[]; fresh: string[] }
  /** Class goal; need 0 = no goal. */
  | { t: S.Goal; text: string; have: number; need: number }
  /** Teacher announcement shown as a banner. */
  | { t: S.Notice; text: string }
  /** Sign words (on join: all of them; later: changes). Empty text = the sign is gone. */
  | { t: S.Signs; list: SignInfo[] };
export type SignInfo = { x: number; y: number; z: number; text: string };

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const ANG = 10000; // radians → int16
const YAW8 = 40; // radians → int8

class W {
  buf = new ArrayBuffer(256); v = new DataView(this.buf); o = 0;
  need(n: number) {
    if (this.o + n <= this.buf.byteLength) return;
    const nb = new ArrayBuffer(Math.max(this.buf.byteLength * 2, this.o + n));
    new Uint8Array(nb).set(new Uint8Array(this.buf)); this.buf = nb; this.v = new DataView(nb);
  }
  u8(x: number) { this.need(1); this.v.setUint8(this.o, x); this.o += 1; return this; }
  i8(x: number) { this.need(1); this.v.setInt8(this.o, x); this.o += 1; return this; }
  u16(x: number) { this.need(2); this.v.setUint16(this.o, x); this.o += 2; return this; }
  i16(x: number) { this.need(2); this.v.setInt16(this.o, x); this.o += 2; return this; }
  u32(x: number) { this.need(4); this.v.setUint32(this.o, x >>> 0); this.o += 4; return this; }
  f32(x: number) { this.need(4); this.v.setFloat32(this.o, x); this.o += 4; return this; }
  f64(x: number) { this.need(8); this.v.setFloat64(this.o, x); this.o += 8; return this; }
  str(s: string) { const b = enc.encode(s); this.u16(b.length); this.bytes(b); return this; }
  bytes(b: Uint8Array) { this.need(b.length); new Uint8Array(this.buf, this.o, b.length).set(b); this.o += b.length; return this; }
  done(): ArrayBuffer { return this.buf.slice(0, this.o); }
}

class R {
  v: DataView; o = 0;
  constructor(public buf: ArrayBuffer) { this.v = new DataView(buf); }
  has(n: number) { if (this.o + n > this.buf.byteLength) throw RangeError('short'); }
  u8() { this.has(1); return this.v.getUint8(this.o++); }
  i8() { this.has(1); return this.v.getInt8(this.o++); }
  u16() { this.has(2); const x = this.v.getUint16(this.o); this.o += 2; return x; }
  i16() { this.has(2); const x = this.v.getInt16(this.o); this.o += 2; return x; }
  u32() { this.has(4); const x = this.v.getUint32(this.o); this.o += 4; return x; }
  f32() { this.has(4); const x = this.v.getFloat32(this.o); this.o += 4; return x; }
  f64() { this.has(8); const x = this.v.getFloat64(this.o); this.o += 8; return x; }
  str() { const n = this.u16(); this.has(n); const s = dec.decode(new Uint8Array(this.buf, this.o, n)); this.o += n; return s; }
  bytes() { const n = this.u16(); this.has(n); const b = new Uint8Array(this.buf.slice(this.o, this.o + n)); this.o += n; return b; }
  end() { if (this.o !== this.buf.byteLength) throw RangeError('trailing'); }
}

function writeSlots(w: W, slots: (Stack | null)[]) {
  w.u8(slots.length);
  for (const s of slots) {
    if (!s) { w.u16(0); continue; }
    w.u16(s.item).u8(s.count).u16(s.durability ?? 0xffff);
  }
}
function readSlots(r: R): (Stack | null)[] {
  const n = r.u8(); const out: (Stack | null)[] = [];
  for (let i = 0; i < n; i++) {
    const item = r.u16(); if (!item) { out.push(null); continue; }
    const count = r.u8(); const d = r.u16();
    out.push(d === 0xffff ? { item, count } : { item, count, durability: d });
  }
  return out;
}

export function encodeClient(m: ClientMsg): ArrayBuffer {
  const w = new W(); w.u8(m.t);
  switch (m.t) {
    case C.Hello: w.str(m.token).str(m.nickname); break;
    case C.Move: w.f32(m.x).f32(m.y).f32(m.z).i16(Math.round(m.yaw * ANG)).i16(Math.round(m.pitch * ANG)).u8(m.flags); break;
    case C.BlockReq: w.u8(m.op).i16(m.x).i16(m.y).i16(m.z).u8(m.block).u8(m.slot); break;
    case C.Craft: w.str(m.recipe); break;
    case C.InvMove: w.u8(m.from).u8(m.to); break;
    case C.Chat: w.str(m.text); break;
    case C.Attack: w.u16(m.target).u8(m.kind).u8(m.slot); break;
    case C.Owner: w.str(m.cmd).str(m.arg); break;
    case C.Use: w.i16(m.x).i16(m.y).i16(m.z).u8(m.slot); break;
    case C.Eat: w.u8(m.slot); break;
    case C.Respawn: break;
    case C.SignText: w.i16(m.x).i16(m.y).i16(m.z).str(m.text); break;
  }
  return w.done();
}

export function decodeClient(buf: ArrayBuffer): ClientMsg | null {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength === 0 || buf.byteLength > MAX_CLIENT_MSG) return null;
  try {
    const r = new R(buf); const t = r.u8();
    let m: ClientMsg;
    switch (t) {
      case C.Hello: m = { t, token: r.str(), nickname: r.str() }; break;
      case C.Move: m = { t, x: r.f32(), y: r.f32(), z: r.f32(), yaw: r.i16() / ANG, pitch: r.i16() / ANG, flags: r.u8() }; break;
      case C.BlockReq: { const op = r.u8(); if (op > 1) return null; m = { t, op: op as 0 | 1, x: r.i16(), y: r.i16(), z: r.i16(), block: r.u8(), slot: r.u8() }; break; }
      case C.Craft: m = { t, recipe: r.str() }; break;
      case C.InvMove: m = { t, from: r.u8(), to: r.u8() }; break;
      case C.Chat: { const text = r.str(); if ([...text].length > MAX_CHAT) return null; m = { t, text }; break; }
      case C.Attack: m = { t, target: r.u16(), kind: r.u8(), slot: r.u8() }; break;
      case C.Owner: m = { t, cmd: r.str(), arg: r.str() }; break;
      case C.Use: m = { t, x: r.i16(), y: r.i16(), z: r.i16(), slot: r.u8() }; break;
      case C.Eat: m = { t, slot: r.u8() }; break;
      case C.Respawn: m = { t }; break;
      case C.SignText: { const x = r.i16(), y = r.i16(), z = r.i16(), text = r.str(); if ([...text].length > SIGN_MAX) return null; m = { t, x, y, z, text }; break; }
      default: return null;
    }
    r.end();
    if (t === C.Move) { const mm = m as any; if (![mm.x, mm.y, mm.z].every(Number.isFinite)) return null; }
    return m;
  } catch { return null; }
}

export function encodeServer(m: ServerMsg): ArrayBuffer {
  const w = new W(); w.u8(m.t);
  switch (m.t) {
    case S.Welcome: w.u32(m.seed).u8(m.playerId).f32(m.spawn[0]).f32(m.spawn[1]).f32(m.spawn[2]).f64(m.epoch).f64(m.now).u8(m.pvp ? 1 : 0).u8(m.mode).u8(m.isOwner ? 1 : 0); break;
    case S.SubDelta: w.u8(m.cx).u8(m.cy).u8(m.cz).u16(m.data.length).bytes(m.data); break;
    case S.Players: w.u8(m.list.length); for (const p of m.list) w.u8(p.id).f32(p.x).f32(p.y).f32(p.z).i8(Math.round(p.yaw * YAW8)); break;
    case S.BlockSet: w.i16(m.x).i16(m.y).i16(m.z).u8(m.block); break;
    case S.Mobs: w.u16(m.list.length); for (const p of m.list) w.u16(p.id).u8(p.kind).f32(p.x).f32(p.y).f32(p.z).i8(Math.round(p.yaw * YAW8)).u8(p.hp); break;
    case S.Time: w.f64(m.now).f64(m.epoch); break;
    case S.Inv: writeSlots(w, m.slots); break;
    case S.Chat: w.str(m.from).str(m.text).u8(m.system ? 1 : 0); break;
    case S.Error: w.str(m.code); break;
    case S.Stats: w.u8(m.hp).u8(m.stamina).u8(m.air); break;
    case S.PlayerInfo: w.u8(m.id).str(m.name).u8(m.left ? 1 : 0); break;
    case S.Correct: w.f32(m.x).f32(m.y).f32(m.z); break;
    case S.Container: w.i16(m.x).i16(m.y).i16(m.z); writeSlots(w, m.slots); break;
    case S.Mode: w.u8((m.spectator ? 1 : 0) | (m.paused ? 2 : 0)); break;
    case S.Journal: w.u8(m.ids.length); for (const id of m.ids) w.str(id); w.u8(m.fresh.length); for (const id of m.fresh) w.str(id); break;
    case S.Goal: w.str(m.text).u16(m.have).u16(m.need); break;
    case S.Notice: w.str(m.text); break;
    case S.Signs: w.u16(m.list.length); for (const s of m.list) w.i16(s.x).i16(s.y).i16(s.z).str(s.text); break;
  }
  return w.done();
}

export function decodeServer(buf: ArrayBuffer): ServerMsg | null {
  try {
    const r = new R(buf); const t = r.u8();
    let m: ServerMsg;
    switch (t) {
      case S.Welcome: m = { t, seed: r.u32(), playerId: r.u8(), spawn: [r.f32(), r.f32(), r.f32()], epoch: r.f64(), now: r.f64(), pvp: !!r.u8(), mode: r.u8(), isOwner: !!r.u8() }; break;
      case S.SubDelta: m = { t, cx: r.u8(), cy: r.u8(), cz: r.u8(), data: r.bytes() }; break;
      case S.Players: { const n = r.u8(); const list: PlayerPose[] = []; for (let i = 0; i < n; i++) list.push({ id: r.u8(), x: r.f32(), y: r.f32(), z: r.f32(), yaw: r.i8() / YAW8 }); m = { t, list }; break; }
      case S.BlockSet: m = { t, x: r.i16(), y: r.i16(), z: r.i16(), block: r.u8() }; break;
      case S.Mobs: { const n = r.u16(); const list: MobPose[] = []; for (let i = 0; i < n; i++) list.push({ id: r.u16(), kind: r.u8(), x: r.f32(), y: r.f32(), z: r.f32(), yaw: r.i8() / YAW8, hp: r.u8() }); m = { t, list }; break; }
      case S.Time: m = { t, now: r.f64(), epoch: r.f64() }; break;
      case S.Inv: m = { t, slots: readSlots(r) }; break;
      case S.Chat: m = { t, from: r.str(), text: r.str(), system: !!r.u8() }; break;
      case S.Error: m = { t, code: r.str() }; break;
      case S.Stats: m = { t, hp: r.u8(), stamina: r.u8(), air: r.u8() }; break;
      case S.PlayerInfo: m = { t, id: r.u8(), name: r.str(), left: !!r.u8() }; break;
      case S.Correct: m = { t, x: r.f32(), y: r.f32(), z: r.f32() }; break;
      case S.Container: m = { t, x: r.i16(), y: r.i16(), z: r.i16(), slots: readSlots(r) }; break;
      case S.Mode: { const f = r.u8(); m = { t, spectator: !!(f & 1), paused: !!(f & 2) }; break; }
      case S.Journal: { const ids: string[] = []; const fresh: string[] = []; for (let n = r.u8(); n > 0; n--) ids.push(r.str()); for (let n = r.u8(); n > 0; n--) fresh.push(r.str()); m = { t, ids, fresh }; break; }
      case S.Goal: m = { t, text: r.str(), have: r.u16(), need: r.u16() }; break;
      case S.Notice: m = { t, text: r.str() }; break;
      case S.Signs: { const list: SignInfo[] = []; for (let n = r.u16(); n > 0; n--) list.push({ x: r.i16(), y: r.i16(), z: r.i16(), text: r.str() }); m = { t, list }; break; }
      default: return null;
    }
    r.end();
    return m;
  } catch { return null; }
}
