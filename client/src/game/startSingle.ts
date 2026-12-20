import { h, clear } from '../ui/dom';
import { DIAG_HELP } from '../ui/diagnostics';
import { loadAtlas } from '../render/atlas';
import { openLocalDb } from '../save/localDb';
import { spawnPoint } from '@shared/worldgen';
import { Game } from './game';
import { SingleBackend } from './singleBackend';
import { Hud } from '../ui/hud';
import { loadSettings, infoLines } from '../ui/settings';
import { installIngameUi } from '../ui/ingame';

/** Single-player creative world (three.js and the game code load only from here, not with the menu). */
export async function startSingle(ui: HTMLElement, canvas: HTMLCanvasElement, base: string, back: () => void) {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, h('p', {}, '월드를 불러오는 중…'))));
  const db = await openLocalDb();
  const worldId = 'local-1';
  let meta = (await db?.loadMeta(worldId)) as { seed?: number; pos?: [number, number, number] } | null;
  if (!meta?.seed) { meta = { seed: (Math.random() * 2 ** 31) | 0 }; await db?.saveMeta(worldId, meta); }
  const s = loadSettings();
  const atlas = await loadAtlas(base);
  let hud: Hud | null = null;
  const backend = new SingleBackend(worldId, db, () => hud?.toast('저장 공간을 더 이상 쓸 수 없어서 지금부터는 저장되지 않아요. ' + DIAG_HELP.indexedDb, 8000));
  const game = new Game(canvas, backend, {
    seed: meta.seed!, spawn: meta.pos ?? spawnPoint(meta.seed!), viewDist: s.viewDist, renderScale: s.renderScale,
    inputMode: s.inputMode, sensitivity: s.sensitivity, atlas,
  });
  backend.game = game;
  game.world.transform = (cx, cy, cz, d) => backend.transform(cx, cy, cz, d);
  clear(ui);
  hud = new Hud(ui, atlas);
  hud.setBarsWanted(false); // creative: nothing hurts
  if (!db) hud.toast(DIAG_HELP.indexedDb, 6000);
  let lastSel = -1;
  game.onFrame = () => {
    if (backend.selected !== lastSel) { lastSel = backend.selected; hud!.setHotbar(backend.hotbar(), backend.selected); }
    hud!.setInfo(infoLines(game.infoMode, { fps: game.fps, viewDist: game.world.manager.viewDist, pos: game.player.body.pos }));
  };
  installIngameUi(ui, game, { leave: () => { game.stop(); (window as any).__game = null; back(); }, hud, creative: true });
  (window as any).__game = game;
  game.start();
}
