import { h, clear } from './dom';
import { nextJournal, JOURNAL } from '@shared/journal';

const NOTICE_MS = 8000;

/** Class goal bar, teacher banners (pause and announcements) and the explorer journal panel (J). Text is set as text, never HTML. */
export class ClassroomUi {
  private goalEl = h('div', { class: 'goal', hidden: true });
  private goalText = h('span');
  private goalFill = h('i');
  private pauseEl = h('div', { class: 'banner pause', hidden: true }, '선생님이 잠시 멈췄어요');
  private noticeEl = h('div', { class: 'banner notice', hidden: true });
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private panel = h('div', { class: 'screen journal', hidden: true });
  private list = h('div', { class: 'jlist' });

  constructor(parent: HTMLElement, private onPanel: (open: boolean) => void = () => {}) {
    this.goalEl.append(this.goalText, h('div', { class: 'bar' }, this.goalFill));
    this.panel.append(h('div', { class: 'card' },
      h('h2', { class: 'title' }, '탐험 기록'), this.list,
      h('button', { class: 'btn', onclick: () => this.toggleJournal(false) }, '닫기')));
    parent.append(this.goalEl, this.pauseEl, this.noticeEl, this.panel);
  }

  setGoal(g: { text: string; have: number; need: number }) {
    this.goalEl.hidden = g.need <= 0;
    if (g.need <= 0) return;
    this.goalText.textContent = `학급 과제: ${g.text} (${g.have}/${g.need})`;
    this.goalFill.style.width = `${Math.min(100, (g.have / g.need) * 100)}%`;
  }

  setPaused(on: boolean) { this.pauseEl.hidden = !on; }

  notice(text: string) {
    this.noticeEl.textContent = `📢 ${text}`;
    this.noticeEl.hidden = false;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.noticeEl.hidden = true; }, NOTICE_MS);
  }

  get journalOpen() { return !this.panel.hidden; }

  /** Rebuilds the journal list: unlocked entries show their title, locked ones show the hint. */
  setJournal(ids: string[]) {
    clear(this.list);
    const have = new Set(ids);
    this.list.append(h('p', {}, `${have.size} / ${JOURNAL.length}개를 찾았어요.`));
    const next = nextJournal(have);
    if (next) this.list.append(h('p', { class: 'jnext' }, h('b', {}, '다음 목표: '), next.hint));
    for (const e of JOURNAL) {
      const got = have.has(e.id);
      this.list.append(h('div', { class: 'jentry' + (got ? ' got' : '') }, h('b', {}, got ? `✔ ${e.title}` : '？ ???'), h('span', {}, e.hint)));
    }
  }

  toggleJournal(open: boolean = this.panel.hidden !== false) { this.panel.hidden = !open; this.onPanel(open); }
}
