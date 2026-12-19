import type { Game } from '../game/game';
import type { MultiBackend } from '../game/multiBackend';
import type { Hud } from './hud';
import { InventoryPanel } from './inventoryPanel';
import { stationsNear } from '@shared/recipes';

/** In-game multiplayer UI: hotbar, stats, status, inventory + crafting (E). Chat is added in a later task. */
export function installMultiUi(ui: HTMLElement, game: Game, b: MultiBackend, hud: Hud, _leave: () => void) {
  const near = () => {
    const [x, y, z] = game.player.body.pos;
    return stationsNear((bx, by, bz) => game.world.store.get(bx, by, bz), Math.floor(x), Math.floor(y), Math.floor(z));
  };
  const panel = new InventoryPanel(ui, {
    icon: (item) => hud.icon(item),
    onMove: (f, t) => b.moveSlot(f, t),
    onCraft: (id) => b.craft(id),
    onClose: () => toggle(false),
  });
  const toggle = (open = !panel.open) => {
    if (open) { panel.update(b.inventory, near()); panel.show(); game.input.enabled = false; document.exitPointerLock?.(); }
    else { panel.hide(); game.input.enabled = true; }
  };
  const refresh = () => { hud.setHotbar(b.inventory.slice(0, 8), b.selected); panel.update(b.inventory, near()); };
  b.listeners.inv = refresh;
  b.listeners.stats = () => hud.setStats(b.stats.hp, b.stats.stamina);
  b.listeners.status = (s) => { if (s) hud.toast(s, 4000); };
  b.actionHook = (a) => { if (a === 'inventory') toggle(); else if (a === 'menu' && panel.open) toggle(false); };
  refresh();
  game.onFrame = () => hud.setInfo([`${Math.round(game.fps)} fps · 시야 ${game.world.manager.viewDist}`, `접속 ${b.remotes.names().length + 1}명`]);
}
