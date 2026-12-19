import { LobbyCore } from '../src/lobby/LobbyCore';
import { sqlShim } from './sqlShim';

let seq = 0;
const mkLobby = () => { const now = { t: 1_000_000 + seq++ * 1000 }; const l = new LobbyCore(sqlShim() as any, () => now.t); l.migrate(); return { l, now }; };

test('creating a player returns a token and 4 recovery words; the token authenticates', async () => {
  const { l } = mkLobby();
  const r = await l.createPlayer('바위토끼');
  expect('token' in r && r.token.length).toBeGreaterThanOrEqual(32);
  if (!('token' in r)) throw 0;
  expect(r.recoveryWords).toHaveLength(4);
  const me = await l.auth(r.token);
  expect(me?.nickname).toBe('바위토끼');
  expect(await l.auth('nope')).toBeNull();
});

test('recovery words restore the same player with a fresh token', async () => {
  const { l } = mkLobby();
  const r = await l.createPlayer('토끼') as any;
  const me = await l.auth(r.token);
  const rec = await l.recover(r.recoveryWords) as any;
  expect(rec.token).not.toBe(r.token);
  expect((await l.auth(rec.token))?.id).toBe(me!.id);
  expect(await l.auth(r.token)).toBeNull();
  expect(await l.recover(['가', '나', '다', '라'])).toEqual({ error: 'NOT_FOUND' });
});

test('bad nicknames are refused', async () => {
  const { l } = mkLobby();
  expect(await l.createPlayer('a')).toEqual({ error: 'LENGTH' });
  expect(await l.createPlayer('시발')).toEqual({ error: 'BANNED_WORD' });
});

test('a player may create 3 worlds; the 4th is refused', async () => {
  const { l } = mkLobby();
  const p = await l.auth(((await l.createPlayer('주인')) as any).token);
  for (let i = 0; i < 3; i++) expect('worldId' in (await l.createWorld(p!, `월드${i}`, 'survival'))).toBe(true);
  expect(await l.createWorld(p!, '넷째', 'survival')).toEqual({ error: 'LIMIT_PER_PLAYER' });
});

test('the total number of worlds is capped (setting)', async () => {
  const { l } = mkLobby();
  l.setSetting('maxWorlds', '2');
  const a = await l.auth(((await l.createPlayer('하나')) as any).token);
  const b = await l.auth(((await l.createPlayer('둘둘')) as any).token);
  await l.createWorld(a!, 'x', 'survival'); await l.createWorld(b!, 'y', 'survival');
  expect(await l.createWorld(b!, 'z', 'survival')).toEqual({ error: 'LIMIT_TOTAL' });
});

test('invite codes are 6 chars without 0/O/1/I', async () => {
  const { l } = mkLobby();
  const p = await l.auth(((await l.createPlayer('주인')) as any).token);
  for (let i = 0; i < 3; i++) {
    const w = (await l.createWorld(p!, `w${i}`, 'survival')) as any;
    expect(w.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  }
});

test('other players only see a world after joining it with its invite code', async () => {
  const { l } = mkLobby();
  const o = await l.auth(((await l.createPlayer('주인')) as any).token);
  const g = await l.auth(((await l.createPlayer('손님')) as any).token);
  const w = (await l.createWorld(o!, '우리 마을', 'survival')) as any;
  expect(l.listWorlds(g!).length).toBe(0);
  expect(l.listWorlds(o!)[0]).toMatchObject({ worldId: w.worldId, mine: true, inviteCode: w.inviteCode });
  expect(l.joinByInvite(g!, 'ZZZZZZ')).toEqual({ error: 'BAD_INVITE' });
  expect(l.joinByInvite(g!, w.inviteCode.toLowerCase())).toEqual({ worldId: w.worldId });
  const seen = l.listWorlds(g!);
  expect(seen[0]).toMatchObject({ worldId: w.worldId, mine: false });
  expect(seen[0].inviteCode).toBeUndefined();
});

test('authorizeJoin: members and the owner pass, strangers and banned players do not', async () => {
  const { l } = mkLobby();
  const o = await l.auth(((await l.createPlayer('주인')) as any).token);
  const gTok = ((await l.createPlayer('손님')) as any).token;
  const g = await l.auth(gTok);
  const w = (await l.createWorld(o!, 'w', 'survival')) as any;
  expect(l.authorizeJoin(o!, w.worldId)).toMatchObject({ ok: true });
  expect(l.authorizeJoin(g!, w.worldId)).toEqual({ ok: false, code: 'BAD_INVITE' });
  l.joinByInvite(g!, w.inviteCode);
  expect(l.authorizeJoin(g!, w.worldId)).toMatchObject({ ok: true });
  l.setBanned(g!.id, true);
  expect(l.authorizeJoin((await l.auth(gTok))!, w.worldId)).toEqual({ ok: false, code: 'BANNED' });
});

test('resetting an invite code invalidates the old one', async () => {
  const { l } = mkLobby();
  const o = await l.auth(((await l.createPlayer('주인')) as any).token);
  const w = (await l.createWorld(o!, 'w', 'survival')) as any;
  const n = l.resetInvite(w.worldId);
  expect(n).not.toBe(w.inviteCode);
  const g = await l.auth(((await l.createPlayer('손님')) as any).token);
  expect(l.joinByInvite(g!, w.inviteCode)).toEqual({ error: 'BAD_INVITE' });
  expect(l.joinByInvite(g!, n)).toEqual({ worldId: w.worldId });
});

test('presence reports update the online count shown in lists', async () => {
  const { l } = mkLobby();
  const o = await l.auth(((await l.createPlayer('주인')) as any).token);
  const w = (await l.createWorld(o!, 'w', 'survival')) as any;
  l.presence(w.worldId, 3);
  expect(l.listWorlds(o!)[0].online).toBe(3);
});
