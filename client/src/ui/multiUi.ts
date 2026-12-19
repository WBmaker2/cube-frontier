import type { Game } from '../game/game';
import type { MultiBackend } from '../game/multiBackend';
import type { Hud } from './hud';

/** In-game multiplayer UI (hotbar, stats, status). Inventory/crafting/chat panels are added in later tasks. */
export function installMultiUi(_ui: HTMLElement, game: Game, b: MultiBackend, hud: Hud, _leave: () => void) {
  const refresh = () => hud.setHotbar(b.inventory.slice(0, 8), b.selected);
  b.listeners.inv = refresh;
  b.listeners.stats = () => hud.setStats(b.stats.hp, b.stats.stamina);
  b.listeners.status = (s) => { if (s) hud.toast(s, 4000); };
  refresh();
  game.onFrame = () => hud.setInfo([`${Math.round(game.fps)} fps · 시야 ${game.world.manager.viewDist}`, `접속 ${b.remotes.names().length + 1}명`]);
}
