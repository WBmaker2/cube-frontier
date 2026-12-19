import { Block, BLOCKS } from '@shared/blocks';
import type { Game, GameBackend } from './game';
import type { LocalDb } from '../save/localDb';
import type { Action } from '../player/input';

const HOTBAR_BLOCKS: Block[] = [Block.Dirt, Block.Greystone, Block.SilverBirchPlank, Block.RedMaplePlank, Block.Glass, Block.Glowstone, Block.Cobble, Block.Wool];

/** Single-player creative-style backend: edits the local store and saves changed subs to IndexedDB. */
export class SingleBackend implements GameBackend {
  selected = 0;
  private dirtySubs = new Set<string>();
  private saveTimer = 0;
  private start = Date.now();
  game!: Game;
  constructor(private worldId: string, private db: LocalDb | null) {}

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

  timeOfDay() {
    const DAY = 20 * 60_000, LIGHT = 13 * 60_000;
    const m = (Date.now() - this.start + 60_000) % DAY;
    return m < LIGHT ? { phase: 'day' as const, t: m / LIGHT } : { phase: 'night' as const, t: (m - LIGHT) / (DAY - LIGHT) };
  }

  tick(game: Game, dt: number) {
    this.game = game;
    this.saveTimer += dt;
    if (this.saveTimer > 5 && this.dirtySubs.size) { this.saveTimer = 0; void this.flush(); }
  }

  async flush() {
    if (!this.db) { this.dirtySubs.clear(); return; }
    const subs = [...this.dirtySubs]; this.dirtySubs.clear();
    for (const k of subs) {
      const [cx, cy, cz] = k.split(',').map(Number);
      const d = this.game.world.store.getSub(cx, cy, cz);
      if (d) await this.db.saveSub(this.worldId, cx, cy, cz, d);
    }
    const [x, y, z] = this.game.player.body.pos;
    const meta = (await this.db.loadMeta(this.worldId)) ?? {};
    await this.db.saveMeta(this.worldId, { ...meta, pos: [x, y, z], savedAt: Date.now() });
  }

  /** Overlay saved subs on freshly generated terrain. */
  async transform(cx: number, cy: number, cz: number, data: Uint8Array) {
    const saved = this.db ? await this.db.loadSub(this.worldId, cx, cy, cz) : null;
    return saved ?? data;
  }

  dispose() { void this.flush(); }
}
