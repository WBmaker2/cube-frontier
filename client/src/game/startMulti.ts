import { h, clear } from '../ui/dom';
import { ENV, serverWsUrl } from '../config';
import { S, wsQuery } from '@shared/protocol';
import { NetClient } from '../net/netClient';
import { MultiBackend } from './multiBackend';
import { Game } from './game';
import { Hud } from '../ui/hud';
import { loadAtlas } from '../render/atlas';
import { setMobTextures, mobTexturesFromAtlas } from '../render/mobModels';
import { loadSettings } from '../ui/settings';
import { errorText, type Account } from '../net/api';
import * as THREE from 'three';

export async function startMulti(worldId: string, acc: Account, back: () => void) {
  const ui = document.getElementById('ui')!;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  clear(ui);
  const msg = h('p', {}, '월드에 들어가는 중…');
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, msg, h('button', { class: 'btn alt', onclick: () => { net.close(); back(); } }, '취소'))));
  const net = new NetClient({ url: `${serverWsUrl(ENV)}/ws/${worldId}?${wsQuery(acc.token)}` });
  const backend = new MultiBackend(net);
  let game: Game | null = null;
  let hud: Hud | null = null;
  const atlasP = loadAtlas(import.meta.env.BASE_URL);
  net.on('error', (code) => {
    const text = errorText(code);
    if (game) { game.stop(); game = null; }
    clear(ui);
    ui.append(h('div', { class: 'screen' }, h('div', { class: 'card', role: 'alertdialog' }, h('p', {}, text),
      code === 'OUTDATED' ? h('button', { class: 'btn', onclick: () => location.reload() }, '새로고침') : null,
      h('button', { class: code === 'OUTDATED' ? 'btn alt' : 'btn', onclick: back }, '돌아가기'))));
  });
  net.on(S.Welcome, async (w) => {
    backend.setClock(w.now, w.epoch);
    backend.creative = w.mode === 1; backend.pvp = w.pvp; backend.isOwner = w.isOwner;
    if (game) { game.player.body.pos = [...w.spawn]; return; } // reconnect
    const s = loadSettings();
    const atlas = await atlasP;
    game = new Game(canvas, backend, { seed: w.seed, spawn: w.spawn, viewDist: s.viewDist, renderScale: s.renderScale, inputMode: s.inputMode, sensitivity: s.sensitivity, atlas });
    backend.game = game;
    backend.applyMode(); // a pause or spectating may have arrived before the game existed
    setMobTextures(mobTexturesFromAtlas(atlas));
    game.world.transform = (cx, cy, cz, d) => backend.transform(cx, cy, cz, d);
    game.scene.add(new THREE.AmbientLight(0xffffff, 0.7), Object.assign(new THREE.DirectionalLight(0xffffff, 0.6), { position: new THREE.Vector3(0.4, 1, 0.3) }));
    backend.attach(game.scene);
    clear(ui);
    hud = new Hud(ui, atlas);
    const { installMultiUi } = await import('../ui/multiUi');
    installMultiUi(ui, game, backend, hud, () => { game?.stop(); back(); }, { worldId, token: acc.token });
    (window as any).__game = game; (window as any).__backend = backend;
    game.start();
  });
  net.connect();
}
