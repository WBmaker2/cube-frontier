import { timeOfDay } from '@shared/survival';
import { Block, BLOCKS } from '@shared/blocks';
import type { Game, GameBackend } from './game';
import type { LocalDb } from '../save/localDb';
import type { Action } from '../player/input';
import { saveOnHide } from './saveOnHide';

const HOTBAR_BLOCKS: Block[] = [Block.Dirt, Block.Greystone, Block.SilverBirchPlank, Block.RedMaplePlank, Block.Glass, Block.Glowstone, Block.Cobble, Block.Wool];

/** Single-player creative-style backend: edits the local store and saves changed subs to IndexedDB. */
export class SingleBackend implements GameBackend {
  selected = 0;
  private dirtySubs = new Set<string>();
  private saveTimer = 0;
  private start = Date.now();
  game!: Game;
  private offHide: () => void;
  constructor(private worldId: string, private db: LocalDb | null, private onStorageLost: () => void = () => {}) {
    // edits since the last 5 s save would be lost when a tab closes or a Chromebook lid shuts
    this.offHide = typeof document === 'undefined' ? () => {} : saveOnHide(() => { if (this.game) void this.flush(); });
  }

  /** IndexedDB can be cleared or closed mid-game (another tab, quota, policy): stop saving and warn once. */
  private lose() { if (!this.db) return; this.db = null; this.onStorageLost(); }

  heldItem() { return HOTBAR_BLOCKS[this.selected]; }
  hotbar() { return HOTBAR_BLOCKS.map((b) => ({ item: b, count: 1 })); }

  breakBlock(x: number, y: number, z: number) {
    const s = this.game.world.store;
    if (BLOCKS[s.get(x, y, z)].hardness === Infinity) return;
    if (s.set(x, y, z, Block.Air)) this.dirtySubs.add(`${x >> 4},${y >> 4},${z >> 4}`);
  }
  placeBlock(x: number, y: number, z: number) {
    const s = this.game.world.store;
    const cur = s.get(x, y, z);
    if (cur !== Block.Air && cur !== Block.Water) return;
    if (s.set(x, y, z, HOTBAR_BLOCKS[this.selected])) this.dirtySubs.add(`${x >> 4},${y >> 4},${z >> 4}`);
  }
  onHotbar(i: number) { this.selected = Math.max(0, Math.min(7, i)); }
  onHotbarScroll(d: 1 | -1) { this.selected = (this.selected + d + 8) % 8; }
  onAction(game: Game, a: Action) { if (a === 'fly') game.player.fly = !game.player.fly; }

  timeOfDay() { return timeOfDay(Date.now(), this.start - 60_000); }

  tick(game: Game, dt: number) {
    this.game = game;
    this.saveTimer += dt;
    if (this.saveTimer > 5 && this.dirtySubs.size) { this.saveTimer = 0; void this.flush(); }
  }

  async flush() {
    if (!this.db) { this.dirtySubs.clear(); return; }
    const db = this.db;
    const subs = [...this.dirtySubs]; this.dirtySubs.clear();
    try {
      for (const k of subs) {
        const [cx, cy, cz] = k.split(',').map(Number);
        const d = this.game.world.store.getSub(cx, cy, cz);
        if (d) await db.saveSub(this.worldId, cx, cy, cz, d);
      }
      const [x, y, z] = this.game.player.body.pos;
      const meta = (await db.loadMeta(this.worldId)) ?? {};
      await db.saveMeta(this.worldId, { ...meta, pos: [x, y, z], savedAt: Date.now() });
    } catch { this.lose(); }
  }

  /** Overlay saved subs on freshly generated terrain. */
  async transform(cx: number, cy: number, cz: number, data: Uint8Array) {
    if (!this.db) return data;
    try { return (await this.db.loadSub(this.worldId, cx, cy, cz)) ?? data; } catch { this.lose(); return data; }
  }

  dispose() { this.offHide(); void this.flush(); }
}
