import { h } from './dom';
import { keyLabel } from './settings';
import type { Action } from '../player/input';

export type HelpContext = { keys: Record<Action, string>; touch: boolean; drag: boolean; creative: boolean };
export type HelpSection = { title: string; rows: [string, string][] };

/** What the help card says, from the player's own keys and controls. Pure, so it can be tested. */
export function helpSections(c: HelpContext): HelpSection[] {
  const k = (a: Action) => keyLabel(c.keys[a]);
  const controls: [string, string][] = c.touch
    ? [['왼쪽 끌기', '이동 (끝까지 밀면 달리기)'], ['오른쪽 끌기', '둘러보기'], ['짧게 톡', '놓기'], ['꾹 누르기 · 부수기 버튼', '캐기'], ['아래 칸 누르기', '물건 고르기']]
    : [
      [[k('forward'), k('left'), k('back'), k('right')].join(' '), '이동'], [k('jump'), '점프'], [k('sprint'), '달리기'],
      [c.drag ? '클릭 여러 번' : '왼쪽 클릭 (꾹 또는 여러 번)', '캐기 · 때리기'], [c.drag ? '길게 클릭' : '오른쪽 클릭', '놓기 · 쓰기'],
      ['1~8 · 휠', '물건 고르기'], [k('inventory'), '가방 · 만들기'], [k('chat'), '채팅'], [k('journal'), '탐험 기록'],
      ...(c.creative ? [[k('fly'), '비행 (창작)']] as [string, string][] : []),
      [k('map'), '미니맵 크게 · 끄기'], [k('screenshot'), '스크린샷'], [k('help'), '이 도움말'], [k('menu'), '멈춤 · 설정'],
    ];
  const sections: HelpSection[] = [{ title: '조작', rows: controls }];
  if (!c.creative) sections.push({ title: '처음 할 일 (생존)', rows: [
    ['1', '나무를 캐서 원목을 모아요 (벌목도끼가 빨라요)'],
    ['2', `${c.touch ? '가방' : k('inventory')}에서 원목으로 판자, 판자로 막대를 만들어요`],
    ['3', '깨진 회암 3개 + 막대 2개로 공방 모루를 만들어요'],
    ['4', '공방 모루를 손에 들고 땅에 놓아요. 근처(4칸)에서 더 좋은 도구를 만들 수 있어요'],
    ['5', '밤에는 몬스터가 나올 수 있어요 (설정에서 끌 수 있음). 등불버섯이나 빛석으로 주변을 밝혀요'],
  ] });
  sections.push({ title: '블록 놓기', rows: [
    ['고르기', '놓을 블록을 아래 핫바(1~8)에 두고 골라요. 가방에만 있으면 그 칸을 누른 뒤 핫바 칸을 눌러 옮겨요'],
    ['놓기', `${c.touch ? '놓을 곳을 짧게 톡' : c.drag ? '놓을 곳을 길게 클릭' : '놓을 곳을 보고 오른쪽 클릭'}해요. 방금 만든 블록은 바로 손에 들려요`],
  ] });
  sections.push({ title: '화면 보기', rows: [
    ['❤ 빨간 막대', '체력. 떨어지거나 맞으면 줄고, 다 닳으면 쓰러져요. 기력이 넉넉하면 천천히 다시 차요'],
    ['⚡ 노란 막대', '기력(배부름). 달리고 블록을 캐면 줄고, 음식을 들고 먹으면 채워져요. 6보다 낮으면 체력이 저절로 안 차고, 0이면 달릴 수 없어요'],
    ['💧 파란 막대', '숨. 물속에서만 보여요. 0이 되면 체력이 닳으니 물 밖으로 올라가요'],
    ['만들기 · 음식', '이 창 위쪽의 만들기·음식 버튼을 누르면 만드는 법과 음식 얻는 법을 볼 수 있어요'],
    ['미니맵', '위쪽이 북쪽이에요. 노란 화살표가 나, 하늘색 점이 친구, 모루·항아리·제단 표시가 제작소, 표지판 글이 보여요. 누르면 커져요'],
  ] });
  sections.push({ title: '마을 이름 붙이기', rows: [['표지판', '표지판을 놓고 이름을 쓰면 미니맵에도 그 이름이 보여요. 우리 반 마을에 이름을 붙여 보세요']] });
  return sections;
}

export type HelpTab = { name: string; sections: HelpSection[] };

/** The help card: tab buttons on top (기본 · 만들기 · 음식), closed with its button, the help key or Esc. */
export function helpCard(tabs: HelpTab[], close: () => void, first = 0): HTMLElement {
  const body = h('div', { class: 'help-body' });
  const buttons = tabs.map((t, i) => h('button', { class: 'htab', role: 'tab', onclick: () => pick(i) }, t.name));
  const pick = (i: number) => {
    buttons.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-selected', String(j === i)); });
    body.replaceChildren(...tabs[i].sections.flatMap((s) => [h('h3', {}, s.title),
      h('div', { class: 'keys-help' }, ...s.rows.flatMap(([a, b]) => [h('kbd', {}, a), h('span', {}, b)]))]));
    body.scrollTop = 0;
  };
  pick(first);
  return h('div', { class: 'screen help-screen', onclick: (e: MouseEvent) => { if (e.target === e.currentTarget) close(); } },
    h('div', { class: 'card help-card', role: 'dialog', 'aria-label': '도움말' },
      h('h2', { class: 'title' }, '도움말'),
      h('div', { class: 'htabs', role: 'tablist' }, ...buttons),
      body,
      h('button', { class: 'btn', onclick: close }, '닫기')));
}
