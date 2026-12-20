import type { LocalDb, LocalWorldRecord } from '../save/localDb';
import { validBackup, type WorldBackup } from '../../../server/src/world/backup';
import { generateSub } from '@shared/worldgen';
import { LOCAL_KEY } from './localServer';

export const LEGACY_ID = 'local-1';
export const MAX_NAME = 24;

const newId = () => 'L' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
const cleanName = (s: string, fallback: string) => s.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) || fallback;

function emptyBackup(id: string, name: string, seed: number, mode: LocalWorldRecord['mode'], template: LocalWorldRecord['template'], monsters = true): WorldBackup {
  const now = String(Date.now());
  return { meta: { id, name, seed: String(seed), owner: LOCAL_KEY, mode, pvp: '0', createdAt: now, lastActiveAt: now, template, monsters: monsters ? '1' : '0' }, deltas: [], players: [] };
}

export async function createWorld(db: LocalDb, o: { name: string; mode: LocalWorldRecord['mode']; template?: LocalWorldRecord['template']; seed?: number; monsters?: boolean }): Promise<LocalWorldRecord> {
  const id = newId();
  const seed = o.seed ?? ((Math.random() * 2 ** 31) | 0);
  const template = o.template ?? 'natural';
  const name = cleanName(o.name, '새 월드');
  const rec: LocalWorldRecord = { id, name, mode: o.mode, template, createdAt: Date.now(), lastPlayed: 0, backup: emptyBackup(id, name, seed, o.mode, template, o.monsters ?? true) };
  await db.saveWorld(rec);
  return rec;
}

/** Newest first. Moves the old single creative world into the list the first time. */
export async function listWorlds(db: LocalDb): Promise<LocalWorldRecord[]> {
  await migrateLegacy(db);
  return (await db.listLocalWorlds()).sort((a, b) => Math.max(b.lastPlayed, b.createdAt) - Math.max(a.lastPlayed, a.createdAt));
}

/**
 * Before worlds had a list, single player kept one creative world as full 16³ saves. It becomes
 * "내 첫 월드": only the blocks that differ from generated terrain are kept. The old saves are left in place.
 */
export async function migrateLegacy(db: LocalDb): Promise<LocalWorldRecord | null> {
  const meta = (await db.loadMeta(LEGACY_ID)) as { seed?: number; pos?: [number, number, number]; migrated?: boolean } | null;
  if (!meta?.seed || meta.migrated) return null;
  const deltas: WorldBackup['deltas'] = [];
  for (const k of await db.listSubKeys(LEGACY_ID)) {
    const [cx, cy, cz] = k.split(',').map(Number);
    const saved = await db.loadSub(LEGACY_ID, cx, cy, cz);
    if (!saved) continue;
    const base = generateSub(meta.seed, cx, cy, cz);
    const d: [number, number][] = [];
    for (let i = 0; i < 4096; i++) if (saved[i] !== base[i]) d.push([i, saved[i]]);
    if (d.length) deltas.push({ k, d });
  }
  const id = newId();
  const backup = emptyBackup(id, '내 첫 월드', meta.seed, 'creative', 'natural');
  backup.deltas = deltas;
  if (meta.pos) backup.players.push({ key: LOCAL_KEY, name: '나', pos: meta.pos, inventory: [], stats: { hp: 10, stamina: 10 }, lastSeen: Date.now() });
  const rec: LocalWorldRecord = { id, name: '내 첫 월드', mode: 'creative', template: 'natural', createdAt: Date.now(), lastPlayed: Date.now(), backup };
  await db.saveWorld(rec);
  await db.saveMeta(LEGACY_ID, { ...meta, migrated: true });
  return rec;
}

/** File contents for 내보내기 (same JSON as a server backup, plus the list details). */
export function exportWorld(rec: LocalWorldRecord): string {
  return JSON.stringify({ format: 'cube-frontier-world', version: 1, name: rec.name, mode: rec.mode, template: rec.template, backup: rec.backup });
}

/** Adds a world from an exported file (or a server backup) under a new id. Returns null for a file that is not a world. */
export async function importWorld(db: LocalDb, text: string): Promise<LocalWorldRecord | null> {
  let j: any;
  try { j = JSON.parse(text); } catch { return null; }
  const backup: WorldBackup | undefined = j?.format === 'cube-frontier-world' ? j.backup : j?.meta && j?.deltas ? j : undefined;
  if (!backup || !validBackup(backup)) return null;
  const id = newId();
  const mode: LocalWorldRecord['mode'] = (j.mode ?? backup.meta.mode) === 'creative' ? 'creative' : 'survival';
  const template: LocalWorldRecord['template'] = (j.template ?? backup.meta.template) === 'flat' ? 'flat' : 'natural';
  const name = cleanName(String(j.name ?? backup.meta.name ?? ''), '가져온 월드');
  // the file's players keep their items, but in single player there is only "me": the owner's record becomes mine
  const owner = backup.meta.owner;
  const players = backup.players.filter((p) => p.key === owner || p.key === LOCAL_KEY).map((p) => ({ ...p, key: LOCAL_KEY }));
  const b: WorldBackup = { meta: { ...backup.meta, id, name, owner: LOCAL_KEY, mode, template }, deltas: backup.deltas, players: players.slice(0, 1) };
  const rec: LocalWorldRecord = { id, name, mode, template, createdAt: Date.now(), lastPlayed: 0, backup: b };
  await db.saveWorld(rec);
  return rec;
}

export const deleteWorld = (db: LocalDb, id: string) => db.deleteWorld(id);
