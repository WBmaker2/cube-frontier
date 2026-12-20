import { h, clear } from '../ui/dom';
import { DIAG_HELP } from '../ui/diagnostics';
import { openLocalDb, type LocalDb, type LocalWorldRecord } from '../save/localDb';
import { LocalPersist } from '../local/localPersist';
import { LocalServer } from '../local/localServer';
import { NetClient } from '../net/netClient';
import { startWorld } from './startMulti';
import { saveOnHide } from './saveOnHide';
import type { WorldBackup } from '../../../server/src/world/backup';

/** Plays one single-player world: the world rules run in this tab and the world is saved to IndexedDB (or not at all). */
export async function playLocal(db: LocalDb | null, rec: LocalWorldRecord, back: () => void) {
  let lost = false;
  let pending: Promise<void> = Promise.resolve();
  const save = (b: WorldBackup) => {
    if (!db || lost) return;
    rec = { ...rec, backup: b, lastPlayed: Date.now() };
    const snapshot = rec;
    // saves run one after another so an older snapshot never lands after a newer one
    pending = pending.then(() => db.saveWorld(snapshot)).catch(() => { lost = true; warn(); });
  };
  const persist = LocalPersist.fromBackup(rec.backup, save);
  if (!persist) { back(); return; }
  const server = new LocalServer(persist, { worldId: rec.id, seed: Number(rec.backup.meta.seed), mode: rec.mode, template: rec.template });
  const net = new NetClient({ url: 'local', socket: () => server.socket() });
  const offHide = saveOnHide(() => server.saveNow());
  const warn = () => {
    const t = h('div', { class: 'toast', role: 'status' }, '저장 공간을 더 이상 쓸 수 없어서 지금부터는 저장되지 않아요. ' + DIAG_HELP.indexedDb);
    document.getElementById('ui')?.append(t); setTimeout(() => t.remove(), 8000);
  };
  if (!db) setTimeout(warn, 1500);
  await startWorld(net, { worldId: rec.id, token: '', local: true }, back, () => { offHide(); server.saveNow(); server.stop(); });
}

