import { C, S, encodeClient, decodeClient, encodeServer, decodeServer, MAX_CLIENT_MSG, SIGN_MAX, type ClientMsg, type ServerMsg } from '../src/protocol';

const rt = (m: ClientMsg) => decodeClient(encodeClient(m));

test('Move round trip within 18 bytes', () => {
  const m: ClientMsg = { t: C.Move, x: 100.5, y: 64.25, z: 900.75, yaw: 1.2345, pitch: -0.5, flags: 3 };
  const buf = encodeClient(m);
  expect(buf.byteLength).toBeLessThanOrEqual(18);
  const d = rt(m) as any;
  expect(d.t).toBe(C.Move);
  expect(d.x).toBeCloseTo(100.5); expect(d.y).toBeCloseTo(64.25); expect(d.z).toBeCloseTo(900.75);
  expect(d.yaw).toBeCloseTo(1.2345, 3); expect(d.pitch).toBeCloseTo(-0.5, 3); expect(d.flags).toBe(3);
});

test('BlockReq round trip within 12 bytes, negative coords survive decoding', () => {
  const m: ClientMsg = { t: C.BlockReq, op: 1, x: -1, y: 130, z: 1024, block: 5, slot: 2 };
  expect(encodeClient(m).byteLength).toBeLessThanOrEqual(12);
  expect(rt(m)).toEqual(m);
});

test('Hello, Chat (Korean), Craft, InvMove round trip', () => {
  for (const m of [
    { t: C.Hello, token: 'abc123', nickname: '바위토끼' },
    { t: C.Chat, text: '안녕' },
    { t: C.Craft, recipe: 'plank_birch' },
    { t: C.InvMove, from: 3, to: 35 },
    { t: C.Attack, target: 7, kind: 1, slot: 3 },
    { t: C.Owner, cmd: 'kick', arg: '4' },
  ] as ClientMsg[]) expect(rt(m)).toEqual(m);
});

test('malformed client input decodes to null', () => {
  expect(decodeClient(new ArrayBuffer(0))).toBeNull();
  expect(decodeClient(encodeClient({ t: C.Move, x: 1, y: 2, z: 3, yaw: 0, pitch: 0, flags: 0 }).slice(0, 7))).toBeNull();
  expect(decodeClient(new Uint8Array([255, 1, 2]).buffer)).toBeNull();
  const big = new Uint8Array(MAX_CLIENT_MSG + 1); big[0] = C.Chat;
  expect(decodeClient(big.buffer)).toBeNull();
  // string length prefix pointing past the end
  expect(decodeClient(new Uint8Array([C.Chat, 0xff, 0x00, 65]).buffer)).toBeNull();
});

test('chat text over 200 chars is rejected', () => {
  expect(rt({ t: C.Chat, text: 'a'.repeat(201) })).toBeNull();
  expect(rt({ t: C.Chat, text: 'a'.repeat(200) })).not.toBeNull();
});

test('server messages round trip', () => {
  const msgs: ServerMsg[] = [
    { t: S.Welcome, seed: 12345, playerId: 3, spawn: [512.5, 70, 512.5], epoch: 1_700_000_000_000, now: 1_700_000_100_000, pvp: false, mode: 0, isOwner: true },
    { t: S.SubDelta, cx: 1, cy: 2, cz: 3, data: new Uint8Array([0, 1, 5]) },
    { t: S.Players, list: [{ id: 1, x: 1.5, y: 2, z: 3, yaw: 0.5 }] },
    { t: S.BlockSet, x: 5, y: 6, z: 7, block: 3 },
    { t: S.Mobs, list: [{ id: 300, kind: 2, x: 1, y: 2, z: 3, yaw: 1, hp: 8 }] },
    { t: S.Time, now: 1_700_000_100_000, epoch: 1_700_000_000_000 },
    { t: S.Inv, slots: [null, { item: 300, count: 1, durability: 59 }, { item: 2, count: 64 }] },
    { t: S.Chat, from: '토끼', text: '안녕', system: false },
    { t: S.Error, code: 'WORLD_FULL' },
    { t: S.Stats, hp: 10, stamina: 7, air: 4 },
    { t: S.PlayerInfo, id: 2, name: '바위', left: false },
    { t: S.Correct, x: 1, y: 2, z: 3 },
    { t: S.Mode, spectator: true, paused: false },
    { t: S.Journal, ids: ['first_break', 'builder'], fresh: ['builder'] },
    { t: S.Goal, text: '유리 30개 놓기', have: 12, need: 30 },
    { t: S.Notice, text: '10분 뒤에 끝나요' },
    { t: S.Signs, list: [{ x: 1, y: 60, z: -3, text: '우리 반 집' }, { x: 9, y: 2, z: 3, text: '' }] },
  ];
  for (const m of msgs) {
    const d = decodeServer(encodeServer(m)) as any;
    expect(d).not.toBeNull();
    expect(JSON.parse(JSON.stringify(d, (_k, v) => (v instanceof Uint8Array ? [...v] : v))))
      .toEqual(JSON.parse(JSON.stringify(m, (_k, v) => (v instanceof Uint8Array ? [...v] : v))));
  }
});

test('players list is 14 bytes per player', () => {
  const one = encodeServer({ t: S.Players, list: [{ id: 1, x: 1, y: 1, z: 1, yaw: 0 }] }).byteLength;
  const two = encodeServer({ t: S.Players, list: [{ id: 1, x: 1, y: 1, z: 1, yaw: 0 }, { id: 2, x: 1, y: 1, z: 1, yaw: 0 }] }).byteLength;
  expect(two - one).toBe(14);
});

test('sign text round trip; longer than SIGN_MAX is refused', () => {
  expect(rt({ t: C.SignText, x: 512, y: 60, z: 511, text: '여기는 도서관' })).toEqual({ t: C.SignText, x: 512, y: 60, z: 511, text: '여기는 도서관' });
  expect(rt({ t: C.SignText, x: 1, y: 2, z: 3, text: '가'.repeat(SIGN_MAX + 1) })).toBeNull();
});
