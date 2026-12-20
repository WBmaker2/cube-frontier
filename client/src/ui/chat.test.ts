// @vitest-environment happy-dom
import { parseChatInput, ChatBox } from './chat';

test('plain text is a chat message, trimmed and capped at 200 chars', () => {
  expect(parseChatInput('  안녕 ')).toEqual({ kind: 'chat', text: '안녕' });
  expect((parseChatInput('가'.repeat(300)) as any).text.length).toBe(200);
  expect(parseChatInput('   ')).toEqual({ kind: 'none' });
});

test('slash commands map to owner commands in Korean or English', () => {
  expect(parseChatInput('/pvp 켜기')).toEqual({ kind: 'owner', cmd: 'pvp', arg: 'on' });
  expect(parseChatInput('/채팅 끄기')).toEqual({ kind: 'owner', cmd: 'chat', arg: 'off' });
  expect(parseChatInput('/내보내기 구름')).toEqual({ kind: 'owner', cmd: 'kick', arg: '구름' });
  expect(parseChatInput('/차단 구름')).toEqual({ kind: 'owner', cmd: 'ban', arg: '구름' });
  expect(parseChatInput('/초대코드')).toEqual({ kind: 'owner', cmd: 'invite', arg: '' });
  expect(parseChatInput('/신고 구름 욕을 해요')).toEqual({ kind: 'report', name: '구름', reason: '욕을 해요' });
  expect(parseChatInput('/도움')).toEqual({ kind: 'help' });
  expect(parseChatInput('/뭐지')).toEqual({ kind: 'help' });
});

test('/몬스터 켜기|끄기 is an owner command', () => {
  expect(parseChatInput('/몬스터 끄기')).toEqual({ kind: 'owner', cmd: 'monsters', arg: 'off' });
});

test('classroom commands for the world owner', () => {
  expect(parseChatInput('/관전')).toEqual({ kind: 'owner', cmd: 'spectate', arg: '' });
  expect(parseChatInput('/멈춤')).toEqual({ kind: 'owner', cmd: 'pause', arg: '' });
  expect(parseChatInput('/재개')).toEqual({ kind: 'owner', cmd: 'resume', arg: '' });
  expect(parseChatInput('/위치')).toEqual({ kind: 'owner', cmd: 'where', arg: '' });
  expect(parseChatInput('/공지 5분 뒤에 모여요')).toEqual({ kind: 'owner', cmd: 'notice', arg: '5분 뒤에 모여요' });
  expect(parseChatInput('/공지')).toEqual({ kind: 'help' });
  expect(parseChatInput('/과제 수정 제단 2')).toEqual({ kind: 'owner', cmd: 'goal', arg: '수정 제단 2' });
  expect(parseChatInput('/과제 끝')).toEqual({ kind: 'owner', cmd: 'goal', arg: '끝' });
});

test('chat box shows at most 8 recent lines and uses text, not HTML', () => {
  const root = document.createElement('div');
  const box = new ChatBox(root, () => {});
  for (let i = 0; i < 12; i++) box.add(`p${i}`, `<b>${i}</b>`, false);
  const lines = root.querySelectorAll('.chatline');
  expect(lines.length).toBe(8);
  expect(root.querySelector('b')).toBeNull();
  expect(lines[7].textContent).toContain('<b>11</b>');
});
