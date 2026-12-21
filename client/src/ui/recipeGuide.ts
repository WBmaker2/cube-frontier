import { RECIPES, type Recipe, type Station } from '@shared/recipes';
import { ITEMS, ItemId } from '@shared/items';
import { MOBS } from '@shared/mobs';
import type { HelpSection } from './helpPanel';

const STATION_AT: Record<Station, string> = { hand: '어디서나', anvil: '공방 모루 옆', smelter: '용광항아리 옆', altar: '수정 제단 옆' };
const name = (item: number) => ITEMS[item]?.name ?? '?';
/** 을/를 after a Korean word, by whether its last syllable has a final consonant. */
export const objParticle = (word: string) => { const c = word.charCodeAt(word.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를'; };
/** Foods that come from plants or creatures without a recipe or a drop table entry. */
const FOUND: Record<number, string> = { [ItemId.Berry]: '들딸기 덤불에서 따요', [ItemId.MarshCap]: '버섯 늪의 늪버섯을 캐요' };

/** Recipes grouped by what they make; ones that differ only in the wood are folded into "은빛자작 판자/붉은단풍 판자". */
function byOutput(list: Recipe[]): Recipe[][] {
  const m = new Map<string, Recipe[]>();
  for (const r of list) {
    const k = `${r.out.item}:${r.out.count}:${r.station}:${r.in.map((i) => i.count).join(',')}`;
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.values()];
}

/** "깨진 회암 3 + 막대 2 → 공방 모루 (어디서나)": one row per thing you can make. Pure, from recipes.json. */
export function recipeRow(alts: Recipe[]): [string, string] {
  const r = alts[0];
  const inputs = r.in.map((inp, i) => {
    const names = [...new Set(alts.map((a) => name(a.in[i].item)))];
    return `${names.join('/')} ${inp.count}`;
  });
  const out = `${name(r.out.item)}${r.out.count > 1 ? ` ${r.out.count}개` : ''}`;
  return [out, `${inputs.join(' + ')} (${STATION_AT[r.station]})`];
}

const GROUPS: { title: string; ids: RegExp }[] = [
  { title: '기본 재료', ids: /^(silverbirch_plank|redmaple_plank|stick_)/ },
  { title: '제작소', ids: /^(workshop_anvil|smelter_pot|crystal_altar)$/ },
  { title: '도구 (캐기·싸우기)', ids: /^(hammer|axe|shovel|dagger)_/ },
  { title: '녹이기 (용광항아리)', ids: /^(copper_ingot|iron_ingot|glass|brick)$/ },
  { title: '생활 물건', ids: /^(chest_|ladder|door_|sign_|lantern_shroom|wool$)/ },
  { title: '꾸미기 블록', ids: /^(slab_|stair_|wool_)/ },
];

/** The "만들기" tab: every recipe, in groups, read straight from the recipe data so it never goes out of date. */
export function recipeGuide(): HelpSection[] {
  const out: HelpSection[] = [{ title: '만드는 법', rows: [
    ['가방', '가방(E)을 열면 지금 만들 수 있는 것만 보여요. 아래 표는 전체 목록이에요'],
    ['제작소', '공방 모루·용광항아리·수정 제단은 4칸 안에 있어야 써요'],
  ] }];
  for (const g of GROUPS) {
    const list = RECIPES.filter((r) => g.ids.test(r.id));
    if (list.length) out.push({ title: g.title, rows: byOutput(list).map(recipeRow) });
  }
  return out;
}

/** The "음식" tab: what fills stamina, where the meat comes from and how to cook it. */
export function foodGuide(eat: string): HelpSection[] {
  const foods = Object.entries(ITEMS).filter(([, d]) => d.food).map(([id, d]) => ({ id: Number(id), ...d }));
  const sources = (item: number) => Object.values(MOBS).filter((m) => m.drops.some(([d]) => d === item)).map((m) => m.name);
  return [
    { title: '먹는 법', rows: [['먹기', `음식을 핫바에 두고 고른 뒤 ${eat} 먹어요. 기력(노란 막대)이 채워지고, 요리 몇 가지는 체력도 채워요`], ['체력', '기력이 6 이상이면 체력이 4초마다 1씩 다시 차요']] },
    { title: '음식과 기력', rows: foods.map((f) => {
      const from = sources(f.id);
      const cooked = RECIPES.filter((r) => r.out.item === f.id);
      const inputs = [...new Set(cooked.map((r) => r.in.map((i) => name(i.item)).join(' + ')))].join(' 또는 ');
      const how = FOUND[f.id] ?? (from.length ? `${from.join('·')}에게서 얻어요`
        : !cooked.length ? ''
        : cooked[0].station === 'smelter' ? `${inputs}${objParticle(inputs)} 용광항아리 옆에서 구워요`
        : `${inputs}${objParticle(inputs)} 모아 만들어요 (${STATION_AT[cooked[0].station]})`);
      return [f.name, `기력 +${f.food}${f.heal ? ` · 체력 +${f.heal}` : ''}${how ? ` · ${how}` : ''}`] as [string, string];
    }) },
    { title: '팁', rows: [
      ['구워 먹기', '날것보다 구운 음식이 훨씬 배불러요. 모둠 꼬치는 기력과 체력을 함께 채워요'],
      ['생물', '껑충토끼와 뭉치양은 낮에 이끼흙 풀밭에 나타나요. 단검이 있으면 쉽게 잡아요'],
      ['서리알', '서리솜털새가 떨어뜨려요. 날로는 못 먹고 구워야 해요'],
    ] },
  ];
}
