import { describe, it, expect } from 'vitest';
import { RECIPES } from '@shared/recipes';
import { foodGuide, recipeGuide } from './recipeGuide';

const rows = (s: ReturnType<typeof recipeGuide>) => s.flatMap((x) => x.rows.map(([a, b]) => `${a}: ${b}`));

describe('recipe guide', () => {
  it('lists the workshop anvil with its real recipe', () => {
    expect(rows(recipeGuide())).toContain('공방 모루: 깨진 회암 3 + 막대 2 (어디서나)');
  });
  it('folds the two woods into one row', () => {
    const plank = rows(recipeGuide()).filter((r) => r.startsWith('막대 4개'));
    expect(plank).toEqual(['막대 4개: 은빛자작 판자/붉은단풍 판자 2 (어디서나)']);
  });
  it('leaves no recipe out', () => {
    const shown = rows(recipeGuide()).join('\n');
    for (const r of RECIPES) expect(shown).toContain(r.station === 'hand' ? '어디서나' : '옆');
    const groupedIds = RECIPES.filter((r) => /^(silverbirch_plank|redmaple_plank|stick_|workshop_anvil|smelter_pot|crystal_altar|hammer|axe|shovel|dagger|copper_ingot|iron_ingot|glass|brick|chest_|ladder|door_|sign_|lantern_shroom|wool|slab_|stair_)/.test(r.id) || r.id.startsWith('roast_') || r.id === 'skewer');
    expect(groupedIds.length).toBe(RECIPES.length);
  });
  it('tells where food comes from and how to cook it', () => {
    const t = foodGuide('오른쪽 클릭해서').flatMap((x) => x.rows.map(([a, b]) => `${a}: ${b}`)).join('\n');
    expect(t).toContain('토끼 고기: 기력 +2 · 껑충토끼에게서 얻어요');
    expect(t).toContain('구운 고기: 기력 +6');
    expect(t).toContain('용광항아리');
  });
  it('food guide lists the skewer with health and how to make it by hand', () => {
    const rows = foodGuide('E').flatMap((x) => x.rows);
    const skewer = rows.find(([n]) => n === '모둠 꼬치')!;
    expect(skewer[1]).toContain('기력 +8 · 체력 +2');
    expect(skewer[1]).toContain('어디서나');
  });
  it('tells where berries, marsh caps and frost eggs come from', () => {
    const t = foodGuide('E').flatMap((x) => x.rows.map(([a, b]) => `${a}: ${b}`)).join('\n');
    expect(t).toContain('들딸기: 기력 +2 · 들딸기 덤불에서 따요');
    expect(t).toContain('구운 서리알: 기력 +4 · 체력 +1 · 서리알을 용광항아리 옆에서 구워요');
    expect(t).toContain('늪버섯 갓: 기력 +1 · 버섯 늪의 늪버섯을 캐요');
  });
});
