# 「큐브 프런티어」 구현 계획

> **에이전트 작업자용:** 이 계획은 작업(Task) 단위로 실행합니다. 필수 하위 스킬: superpowers:subagent-driven-development 또는 superpowers:executing-plans. 단계는 체크박스(`- [ ]`)로 진행 상황을 표시합니다.

**목표:** 학교 크롬북에서 돌아가는 가벼운 복셀 샌드박스 웹게임을 만든다. 월드는 여러 개 만들 수 있고, 월드당 최대 15명이 함께 놀며, 관리자 페이지가 있다.

**아키텍처:** npm 워크스페이스 모노레포입니다. `shared`(블록·지형 생성·프로토콜·레시피, 클라이언트와 서버가 같이 씀), `client`(Three.js 게임, GitHub Pages), `server`(Cloudflare Worker + 월드 Durable Object + 로비 Durable Object), `admin`(관리자 페이지, GitHub Pages의 `admin.html`)으로 나눕니다. 지형은 시드로 양쪽에서 똑같이 생성하고, 서버는 바뀐 블록(델타)만 저장하고 전송합니다.

**기술 스택:** TypeScript 5, Vite 6, Three.js(WebGL2), Vitest, `@cloudflare/vitest-pool-workers`, Wrangler, Playwright(스모크 테스트), GitHub Actions, IndexedDB(`idb` 라이브러리).

**설계 문서:** `docs/voxel-sandbox-design.md` (v1.0). 작업자는 이 계획과 설계 문서를 함께 읽습니다.

## 전역 제약 (모든 작업에 적용)

- 원작 게임의 이름·로고·텍스처·몹·UI 외형·레시피·사운드를 쓰거나 흉내 내지 않는다 (설계 1장). 블록·아이템·생물 이름은 설계 3장의 자체 이름만 쓴다.
- 월드 크기: X 0~1023, Z 0~1023, Y 0~127. 서브청크 16×16×16. 블록 ID는 `uint8`.
- 월드당 동시 접속 최대 15명. 주인 예약 1자리: 주인이 없으면 일반 입장 14명까지.
- 재접속 유예 30초.
- 클라이언트 → 서버 이동 전송 10Hz, 변화 없으면 보내지 않음. 메시지는 바이너리(ArrayBuffer/DataView).
- 서버 델타 저장: 메모리에 모았다가 30초마다, 또는 마지막 플레이어 퇴장 시 일괄 저장.
- 생물: 플레이어 64블록 안에서만 활성화, 월드 전체 60마리 이하.
- 낮밤 20분 주기 (낮 13분, 밤 7분), 서버 시간 기준.
- PvP 기본 꺼짐, 월드 주인이 켤 수 있음.
- 성능: 기준 크롬북에서 30fps, 탭 메모리 400MB 이하, 초기 다운로드 3MB 이하, 기본 시야 4청크(설정 2~8).
- 개인정보 미수집: 이메일·실명·학교명·생년월일을 받지 않는다. 분석 도구·광고 SDK 금지.
- 채팅: 3초에 1개, 링크 차단, 금칙어 필터, 기록 7일 후 삭제.
- 월드 생성: 학생 1명당 3개, 전체 100개 (설정값).
- 비용: 무료 플랜 기준 일일 요청 80%에서 관리자 경고, 월 상한의 90%에서 새 접속 차단.
- 비밀값(관리자 비밀번호 해시 등)은 Cloudflare Worker secret에만 둔다. 저장소는 공개 저장소다.
- 서버는 내 GitHub Pages 출처(`ALLOWED_ORIGIN` 환경변수)만 CORS·WebSocket `Origin`으로 허용한다.

## 리뷰 중점 (테스트가 놓치기 쉬운 곳)

1. **15명이 찬 순간 동시에 두 명이 들어오는 경우**: 둘 다 들어오면 안 되고 정확히 한 명만 들어와야 함 → Task 9에 동시 입장 테스트 추가.
2. **월드 경계·높이 밖 블록 요청** (x<0, x≥1024, y≥128, y<0): 서버는 조용히 거절하고 연결을 끊지 않아야 함 → Task 3, Task 9에 테스트.
3. **잘리거나 너무 큰 바이너리 메시지**: 디코더가 예외로 객체를 죽이지 않고 `null`을 돌려주고, 같은 연결에서 10번 넘게 반복되면 연결 종료 → Task 3, Task 9.
4. **저장 전에 Durable Object가 종료되는 경우** (배포, 휴면, 퇴장 직후): 마지막 플레이어 퇴장 시 즉시 저장되어야 함 → Task 10에 퇴장 즉시 저장 테스트.
5. **학교 크롬북에서 IndexedDB가 막히거나 지워진 경우** (게스트 모드): 게임이 멈추지 않고 "싱글 저장 불가, 멀티는 가능" 안내를 띄움 → Task 7에 IndexedDB 실패 테스트.

---

## 파일 구조

```
minecraft-like-game/
  package.json                 워크스페이스 루트 (shared, client, server, admin)
  tsconfig.base.json
  .github/workflows/deploy.yml Pages 배포 + Worker 배포
  docs/                        설계 문서, 아트 가이드, 이 계획
  assets/raw/ assets/CREDITS.md
  tools/build-atlas.ts         assets/raw → client/public/assets/atlas.png + atlas.json
  tools/loadtest.ts            가짜 클라이언트 15개 부하 테스트
  shared/src/
    coords.ts                  상수, 좌표 변환
    blocks.ts                  블록 정의 표
    items.ts                   아이템·도구 정의
    rng.ts  noise.ts           시드 난수, 2D/3D 노이즈
    worldgen.ts                서브청크 생성, 바이옴
    delta.ts                   델타 인코딩/적용
    protocol.ts                메시지 코드, 인코더/디코더
    recipes.json recipes.ts    레시피 데이터와 계산
    inventory.ts               인벤토리 조작
    survival.ts                체력·기력·시간
    chatFilter.ts              금칙어·닉네임 검사
  client/
    index.html  src/main.ts
    src/render/  mesher.ts atlas.ts chunkMeshes.ts sky.ts entities.ts
    src/world/   chunkStore.ts chunkManager.ts genWorker.ts meshWorker.ts
    src/player/  physics.ts controller.ts input.ts raycast.ts
    src/net/     netClient.ts interp.ts
    src/ui/      hud.ts inventoryPanel.ts craftPanel.ts chat.ts menu.ts settings.ts diagnostics.ts
    src/save/    localDb.ts
  server/
    wrangler.toml  src/index.ts (라우팅)
    src/world/   WorldDO.ts session.ts blockRules.ts persistence.ts mobs.ts
    src/lobby/   LobbyDO.ts usage.ts reports.ts
    src/admin/   auth.ts routes.ts
  admin/
    admin.html  src/main.ts src/pages/*.ts
```

---

## M0. 기반 만들기

### Task 1: 모노레포 뼈대와 배포 파이프라인

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `shared/package.json`, `client/package.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.ts`, `server/package.json`, `server/wrangler.toml`, `server/src/index.ts`, `admin/package.json`, `.github/workflows/deploy.yml`
- Test: `client/src/main.test.ts`, `server/test/health.test.ts`

**Interfaces:**
- Produces: `GET /health` → `200 {"ok":true}`; Vite 빌드 결과 `dist/index.html`, `dist/admin.html` (Pages `base: '/<저장소>/'`); 환경변수 `VITE_SERVER_URL`(클라이언트), `ALLOWED_ORIGIN`(서버).

- [ ] **Step 1:** 테스트 작성: `server/test/health.test.ts`에서 `SELF.fetch('https://x/health')`가 200과 `{ok:true}`를 돌려줌. 다른 Origin의 `OPTIONS /health`는 `Access-Control-Allow-Origin` 헤더가 없음.
- [ ] **Step 2:** `npm test -w server` 실행 → 실패 확인.
- [ ] **Step 3:** `server/src/index.ts`에 `fetch(req, env)` 라우터와 `corsHeaders(origin: string, env): Headers` 구현.
- [ ] **Step 4:** `npm test -w server` → 통과.
- [ ] **Step 5:** `deploy.yml`: `main` 푸시 시 `npm ci && npm run build` 후 `actions/deploy-pages`로 `client/dist` 게시, `wrangler deploy`(시크릿 `CLOUDFLARE_API_TOKEN`).
- [ ] **Step 6:** 커밋 `chore: monorepo scaffold and deploy pipeline`.

### Task 2: 크롬북 연결 진단 페이지

설계 6.1절의 진단(WebGL2, wss, 저장공간)을 먼저 만들어 학교 크롬북에서 확인합니다.

**Files:**
- Create: `client/src/ui/diagnostics.ts`, `server/src/echo.ts`
- Test: `client/src/ui/diagnostics.test.ts`, `server/test/echo.test.ts`

**Interfaces:**
- Produces: `runDiagnostics(env: {serverUrl: string}): Promise<DiagResult>`, `type DiagResult = {webgl2: boolean; websocket: 'ok'|'blocked'|'timeout'; indexedDb: boolean; pointerLock: boolean}`; 서버 `GET /echo` WebSocket: 받은 바이트를 그대로 돌려줌.

- [ ] **Step 1:** 테스트: WebGL2 컨텍스트가 `null`이면 `webgl2:false`; WebSocket이 5초 안에 열리지 않으면 `'timeout'`; `indexedDB.open`이 throw하면 `indexedDb:false`. 서버: `/echo`에 `[1,2,3]` 보내면 `[1,2,3]` 수신.
- [ ] **Step 2:** 실행 → 실패.
- [ ] **Step 3:** 구현. 진단 결과는 메뉴 화면에 항목별 ✓/✗와 해결 안내 문구로 표시.
- [ ] **Step 4:** 실행 → 통과.
- [ ] **Step 5:** 배포 후 **학교 크롬북에서 직접 열어 4개 항목 모두 ✓ 확인** (M0 완료 기준).
- [ ] **Step 6:** 커밋 `feat: connection diagnostics`.

### Task 3: 공유 코어 (좌표, 블록, 프로토콜)

**Files:**
- Create: `shared/src/coords.ts`, `shared/src/blocks.ts`, `shared/src/items.ts`, `shared/src/protocol.ts`
- Test: `shared/test/coords.test.ts`, `shared/test/protocol.test.ts`

**Interfaces:**
- Produces:
  - `WORLD_X=1024, WORLD_Z=1024, WORLD_Y=128, SUB=16`
  - `inWorld(x:number,y:number,z:number): boolean`
  - `toSub(x,y,z): {cx,cy,cz,i}` (`i = (y&15)<<8 | (z&15)<<4 | (x&15)`), `fromSub(cx,cy,cz,i): [x,y,z]`
  - `enum Block { Air=0, Dirt, MossDirt, Greystone, RedSandstone, Sand, FrostSnow, Clay, SilverBirchLog, SilverBirchPlank, RedMapleLog, RedMaplePlank, Leaves, CopperVein, IronVein, SapphireVein, Glowstone, WorkshopAnvil, SmelterPot, Chest, Glass, LanternShroom, Ladder, Door, BoilingMud, Water }`
  - `BLOCKS: Record<Block, {name:string; hardness:number; tool:'hammer'|'axe'|'shovel'|null; opaque:boolean; light:number}>` (`name`은 설계 3.2의 한국어 이름)
  - `enum Tier { Wood=1, Greystone, Copper, Iron, Sapphire }`, `mineTimeMs(block: Block, tool: ToolItem|null): number` = 경도 ÷ 등급 배율 (맞지 않는 도구는 배율 1)
  - 메시지 코드 `C.Move=1, C.BlockReq=2, C.Craft=3, C.InvMove=4, C.Chat=5, C.Hello=6`, `S.Welcome=101, S.SubDelta=102, S.Players=103, S.BlockSet=104, S.Mobs=105, S.Time=106, S.Inv=107, S.Chat=108, S.Error=109, S.Stats=110`
  - `encodeClient(msg: ClientMsg): ArrayBuffer`, `decodeClient(buf: ArrayBuffer): ClientMsg | null`, `encodeServer(msg: ServerMsg): ArrayBuffer`, `decodeServer(buf): ServerMsg | null`
  - 오류 코드 `ErrorCode = 'WORLD_FULL'|'BAD_INVITE'|'BANNED'|'MAINTENANCE'|'QUOTA'|'ARCHIVED'`

- [ ] **Step 1:** 테스트:
  - `inWorld(0,0,0)===true`, `inWorld(1023,127,1023)===true`, `inWorld(1024,0,0)===false`, `inWorld(0,128,0)===false`, `inWorld(-1,0,0)===false`
  - 모든 i(0~4095)에 대해 `fromSub(toSub(...))` 왕복 일치
  - Move 메시지 왕복 일치, 인코딩 길이 ≤ 18바이트
  - BlockReq 왕복 일치, 길이 ≤ 12바이트
  - `decodeClient`에 빈 버퍼, 길이가 잘린 Move, 알 수 없는 코드 255, 4KB 넘는 Chat → 모두 `null` (리뷰 중점 3)
  - 한국어 채팅 "안녕" 왕복 일치 (UTF-8)
- [ ] **Step 2:** `npm test -w shared` → 실패.
- [ ] **Step 3:** 구현. 문자열은 `TextEncoder`, 길이 접두 `uint16`. 채팅 본문 최대 200자.
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 `feat(shared): coords, blocks, binary protocol`.

---

## M1. 싱글 렌더링

### Task 4: 시드 지형 생성

**Files:**
- Create: `shared/src/rng.ts`, `shared/src/noise.ts`, `shared/src/worldgen.ts`
- Test: `shared/test/worldgen.test.ts`

**Interfaces:**
- Consumes: Task 3의 `Block`, `SUB`, `WORLD_Y`
- Produces: `generateSub(seed: number, cx: number, cy: number, cz: number): Uint8Array` (길이 4096), `biomeAt(seed, x, z): Biome`, `enum Biome { MossPlains, RedCanyon, FrostForest, MushroomMarsh }`, `spawnPoint(seed): [x,y,z]`

- [ ] **Step 1:** 테스트: 같은 시드·좌표면 결과 바이트 동일; 다른 시드면 다름; `cy=0`의 y=0 층은 전부 바닥 블록(`Greystone`); 월드 밖 서브청크(`cx=64`)는 전부 `Air`; `spawnPoint` 위치는 발밑이 불투명 블록이고 머리 2칸이 `Air`; 수정동굴은 y<40에만 생김; 한 번 생성이 Node에서 5ms 이하(벤치 테스트, 실패 시 경고만).
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** 구현. `rng.ts`는 mulberry32, `noise.ts`는 시드 순열 기반 simplex 2D/3D (외부 라이브러리 없이). 높이 = 바이옴별 기본 높이 + 2D 노이즈 옥타브 4개, 동굴 = 3D 노이즈 임계값, 광맥은 깊이별 확률.
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 `feat(shared): seeded world generation`.

### Task 5: 그리디 메셔와 텍스처 아틀라스

**Files:**
- Create: `client/src/render/mesher.ts`, `client/src/render/atlas.ts`, `tools/build-atlas.ts`
- Test: `client/src/render/mesher.test.ts`, `tools/build-atlas.test.ts`

**Interfaces:**
- Consumes: `BLOCKS`, `Block`
- Produces:
  - `type MeshData = { positions: Float32Array; uvs: Float32Array; light: Float32Array; indices: Uint32Array }`
  - `greedyMesh(blocks: Uint8Array, neighbors: (Uint8Array|null)[6], lightOf: (i:number)=>number): MeshData` (불투명·투명 메시는 `{opaque: MeshData, transparent: MeshData}`로 반환)
  - `atlas.json`: `{ tile: 16, size: number, tiles: Record<string, [col,row]> }`, `uvFor(block: Block, face: 0..5): [u0,v0,u1,v1]`

- [ ] **Step 1:** 테스트: 블록 1개 → 사각형 6개(정점 24, 인덱스 36); 16×16 바닥 한 층(같은 블록) → 윗면이 사각형 1개로 합쳐짐; 붙어 있는 두 블록 사이 면은 생성 안 됨; 이웃 서브청크가 불투명이면 경계 면 생략; 유리는 `transparent` 메시로 감; 빛 값이 다른 면은 합치지 않음. 아틀라스: `assets/raw/`의 16×16 PNG 3장 → 아틀라스 크기 64, json에 3개 항목.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** 구현. 축별 2D 마스크 그리디 병합(키 = 블록ID+면+빛). 텍스처 필터 `NearestFilter`.
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 `feat(client): greedy mesher and atlas`.

### Task 6: 워커, 청크 관리자, 렌더 루프

**Files:**
- Create: `client/src/world/genWorker.ts`, `client/src/world/meshWorker.ts`, `client/src/world/chunkStore.ts`, `client/src/world/chunkManager.ts`, `client/src/render/chunkMeshes.ts`, `client/src/render/sky.ts`
- Test: `client/src/world/chunkStore.test.ts`, `client/src/world/chunkManager.test.ts`

**Interfaces:**
- Consumes: `generateSub`, `greedyMesh`, `applyDelta`(Task 8에서 추가 — 이 작업에서는 델타 없이 동작)
- Produces:
  - `class ChunkStore { get(x,y,z): Block; set(x,y,z,b: Block): void; getSub(cx,cy,cz): Uint8Array|undefined; putSub(cx,cy,cz,data): void; drop(cx,cy,cz): void; onChange(cb: (cx,cy,cz)=>void) }`
  - `class ChunkManager { constructor(store, seed, viewDist: number); update(playerPos: [x,y,z]): void; setViewDistance(n: 2..8): void }` — 가까운 순서로 생성·메싱 요청, 시야 밖은 메시와 데이터 해제
  - 워커 메시지는 `Transferable`로 버퍼 전달

- [ ] **Step 1:** 테스트: `set` 후 `get` 값 일치, 변경 시 해당 서브청크와 경계에 닿은 이웃 서브청크에 `onChange` 호출; 시야 4에서 플레이어가 이동하면 시야 밖 서브청크가 `drop`됨; 요청 순서가 플레이어와 가까운 순; 워커 동시 요청 최대 4개.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** 구현. 렌더: 서브청크별 `BufferGeometry`, 안개(`scene.fog`)를 시야 끝에 맞춤, 해상도 배율 0.5~1.0, FPS가 3초 평균 25 미만이면 시야 1 감소(최소 2).
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 수동 확인: 크롬북에서 시야 4, 30fps 이상 (Chrome `chrome://tracing` 대신 화면 FPS 표시로).
- [ ] **Step 6:** 커밋 `feat(client): chunk streaming with workers`.

### Task 7: 플레이어 조작, 부수기/놓기, 싱글 저장

**Files:**
- Create: `client/src/player/physics.ts`, `client/src/player/raycast.ts`, `client/src/player/input.ts`, `client/src/player/controller.ts`, `client/src/save/localDb.ts`
- Test: `client/src/player/physics.test.ts`, `client/src/player/raycast.test.ts`, `client/src/save/localDb.test.ts`

**Interfaces:**
- Consumes: `ChunkStore`, `inWorld`, `mineTimeMs`
- Produces:
  - `stepPhysics(p: PlayerBody, input: MoveInput, dt: number, solid: (x,y,z)=>boolean): PlayerBody` (AABB 0.6×1.8×0.6, 걷기 4.3 m/s, 달리기 5.6 m/s, 점프 높이 1.25, 중력 −28 m/s²)
  - `raycast(origin, dir, maxDist: 5, solid): {hit:[x,y,z]; face: [nx,ny,nz]} | null`
  - `type InputMode = 'mouse'|'touchpad'|'drag'` — touchpad: 길게 누르기 = 부수기, 두 손가락 클릭 = 놓기; drag: Pointer Lock 불가 시 드래그로 시점
  - `openLocalDb(): Promise<LocalDb | null>` (실패 시 `null`), `LocalDb.saveSub/loadSub/saveMeta/loadMeta`
- [ ] **Step 1:** 테스트: 바닥 위에서 중력으로 떨어지면 바닥에 멈춤; 벽을 통과하지 않음; 월드 경계(x=0, x=1024) 밖으로 나가지 않음; 레이캐스트가 5블록 너머 블록은 맞히지 않음; 맞힌 면 법선이 정확; `indexedDB.open`이 throw하거나 `onerror`면 `openLocalDb()`가 `null`을 돌려주고 예외를 던지지 않음 (리뷰 중점 5).
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3:** 구현. `openLocalDb()`가 `null`이면 메뉴에 "이 기기에서는 싱글 월드를 저장할 수 없어요. 멀티 월드는 서버에 저장돼요." 표시. 설정·키 바인딩은 `localStorage`(실패 시 메모리).
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 `feat(client): player controller, block edit, local save`.

---

## M2~M3. 멀티플레이

### Task 8: 델타 형식

**Files:**
- Create: `shared/src/delta.ts`
- Test: `shared/test/delta.test.ts`

**Interfaces:**
- Produces: `type SubDelta = Map<number /*i*/, Block>`, `encodeDelta(d: SubDelta): Uint8Array` (항목당 `uint16 i + uint8 block`), `decodeDelta(buf): SubDelta | null`, `applyDelta(base: Uint8Array, d: SubDelta): Uint8Array`, `mergeDelta(a, b): SubDelta`, `pruneDelta(base: Uint8Array, d: SubDelta): SubDelta` (원래 지형과 같아진 칸 제거)

- [ ] **Step 1:** 테스트: 왕복 일치; 빈 델타는 0바이트; 같은 칸을 두 번 바꾸면 마지막 값만 남음; 원래 지형과 같은 값으로 되돌린 칸은 `pruneDelta(base, d)`로 제거됨; 길이가 3의 배수가 아니면 `null`.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat(shared): sub-chunk delta format`.

### Task 9: 월드 Durable Object — 접속, 15명 제한, 블록 동기화

**Files:**
- Create: `server/src/world/WorldDO.ts`, `server/src/world/session.ts`, `server/src/world/blockRules.ts`
- Modify: `server/src/index.ts` (`GET /ws/:worldId?invite=...&token=...` → WorldDO)
- Test: `server/test/world.join.test.ts`, `server/test/world.blocks.test.ts`

**Interfaces:**
- Consumes: 프로토콜, `inWorld`, `generateSub`, 델타
- Produces:
  - `class WorldDO` (WebSocket Hibernation API 사용: `ctx.acceptWebSocket`, `webSocketMessage`, `webSocketClose`)
  - `admit(state: SeatState, who: {token: string; isOwner: boolean}, now: number): 'ok'|'WORLD_FULL'` — `SeatState = {online: Set<string>; reserved: Map<string /*token*/, number /*만료시각*/>; ownerToken: string}`
  - `validateBlockReq(req, player, store): {ok: true} | {ok:false; reason:'OUT_OF_WORLD'|'TOO_FAR'|'NO_ITEM'|'PROTECTED'}` (거리 6블록 이하)
  - 접속 흐름: `Hello{token, nickname}` → `Welcome{seed, playerId, spawn, time, pvp}` → 클라이언트가 보는 서브청크마다 `SubDelta`

- [ ] **Step 1:** 테스트 (`admit` 순수 함수 + DO 통합):
  - 주인 없이 14명 입장 OK, 15번째 일반 입장 `WORLD_FULL`, 주인은 15번째로 입장 OK, 그 뒤 누구든 `WORLD_FULL`
  - 끊긴 플레이어 자리는 30초 동안 예약: 29초에 같은 토큰 재입장 OK, 다른 사람은 그 자리로 못 들어옴; 31초 뒤 예약 해제
  - 14명 상태에서 두 연결이 같은 틱에 입장 요청 → 정확히 한 명만 OK (리뷰 중점 1; DO 단일 스레드에서 `admit`을 동기 실행하고 `await` 이후에 좌석 확정하지 않음)
  - 잘못된 초대 코드 → `BAD_INVITE`로 닫힘
  - 블록 부수기 → 같은 월드의 다른 접속자 전원에게 `BlockSet` 브로드캐스트
  - `x=1024` 또는 `y=128` 요청 → `OUT_OF_WORLD`로 거절, 연결 유지 (리뷰 중점 2)
  - 거리 7블록 요청 거절
  - 디코드 실패 메시지 10회 초과 시 연결 종료 코드 1008 (리뷰 중점 3)
  - 다른 Origin의 WebSocket 업그레이드 → 403
- [ ] **Step 2:** `npm test -w server` → 실패.
- [ ] **Step 3:** 구현. 이동은 클라이언트 권위 + 검증(틱당 이동 거리 ≤ 달리기 속도×1.5×dt, 아니면 이전 위치로 보정 메시지). `Players` 브로드캐스트 10Hz, 플레이어당 14바이트.
- [ ] **Step 4:** 통과 확인.
- [ ] **Step 5:** 커밋 `feat(server): world DO with 15-player cap and block sync`.

### Task 10: 저장(SQLite)과 휴면

**Files:**
- Create: `server/src/world/persistence.ts`
- Modify: `server/src/world/WorldDO.ts`
- Test: `server/test/world.persist.test.ts`

**Interfaces:**
- Produces: `class Persistence { constructor(sql: SqlStorage); migrate(): void; loadSub(cx,cy,cz): SubDelta; queue(cx,cy,cz,d: SubDelta): void; flush(): number /*쓴 행 수*/; savePlayer(p: PlayerRecord): void; loadPlayer(token): PlayerRecord|null; meta(key): string|null; setMeta(key, value): void }`
- 스키마는 설계 7.1 그대로. `world_meta` 키: `seed`, `name`, `ownerToken`, `inviteHash`, `pvp`, `mode`, `createdAt`, `lastActiveAt`, `archived`.

- [ ] **Step 1:** 테스트: 블록 100개를 같은 서브청크에 바꾸고 `flush()` → 행 1개만 씀; 30초 알람(`ctx.storage.setAlarm`)이 `flush` 호출; 마지막 플레이어 퇴장 시 알람을 기다리지 않고 즉시 `flush` (리뷰 중점 4); DO 재시작(새 인스턴스) 후 델타·플레이어 인벤토리·위치 복원; 아무도 없으면 알람을 다시 걸지 않음(휴면 허용).
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat(server): delta persistence and hibernation-safe flush`.

### Task 11: 클라이언트 네트워크와 위치 보간

**Files:**
- Create: `client/src/net/netClient.ts`, `client/src/net/interp.ts`, `client/src/render/entities.ts`
- Modify: `client/src/world/chunkManager.ts` (델타 적용), `client/src/main.ts`
- Test: `client/src/net/netClient.test.ts`, `client/src/net/interp.test.ts`

**Interfaces:**
- Consumes: 프로토콜, `applyDelta`, `ChunkStore`
- Produces: `class NetClient { connect(url, worldId, invite, token): Promise<Welcome>; sendMove(state): void; requestBlock(op, x,y,z, item?): void; on(type, cb): void; close(): void }` — `sendMove`는 100ms 간격, 직전과 같으면 생략; 자동 재접속(1s, 2s, 4s … 최대 15s, 25초 안에 성공하면 같은 자리 유지); `interpolate(samples, renderTime): Pose` (100ms 지연 보간)
- [ ] **Step 1:** 테스트: 같은 위치로 `sendMove`를 1초에 60번 호출하면 실제 전송 1번 이하; 다르게 움직이면 1초에 최대 10번; `WORLD_FULL` 수신 시 재접속하지 않고 "월드가 가득 찼어요" 이벤트; 끊김 후 재접속 대기 시간 순서 1,2,4,8,15초; 보간이 두 샘플 사이 중간값을 냄.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 수동: 브라우저 두 개로 같은 월드 접속, 서로 보이고 블록 변경이 반영됨.
- [ ] **Step 6:** 커밋 `feat(client): network client and interpolation`.

### Task 12: 로비 — 월드 생성·목록·초대 코드·계정 토큰

**Files:**
- Create: `server/src/lobby/LobbyDO.ts`, `shared/src/chatFilter.ts`, `client/src/ui/menu.ts`
- Modify: `server/src/index.ts` (`POST /api/players`, `POST /api/worlds`, `GET /api/worlds?token=`, `POST /api/worlds/join`, `POST /api/recover`)
- Test: `server/test/lobby.test.ts`, `shared/test/chatFilter.test.ts`

**Interfaces:**
- Produces:
  - `POST /api/players {nickname}` → `{token, recoveryWords: [string,string,string,string]}` (토큰 = 무작위 128비트, 서버는 토큰 해시만 저장)
  - `POST /api/recover {words}` → `{token}`
  - `POST /api/worlds {token, name}` → `{worldId, inviteCode}` (초대 코드 6자리, 헷갈리는 문자 0/O/1/I 제외)
  - `GET /api/worlds?token=` → 내가 만든 월드 + 초대 코드로 들어간 적 있는 월드만 `[{worldId,name,online,mine}]`
  - `checkNickname(s): {ok:true}|{ok:false; reason:'LENGTH'|'BANNED_WORD'|'REALNAME_LIKE'}` (2~12자), `filterChat(s): {text: string; blocked: boolean}`
- [ ] **Step 1:** 테스트: 4번째 월드 생성 → 403 `LIMIT_PER_PLAYER`; 전체 100개면 403 `LIMIT_TOTAL`; 남의 월드는 목록에 안 보이다가 초대 코드로 한 번 들어가면 보임; 복구 단어로 같은 토큰 복구; 금칙어를 자모 분리(`ㅅㅂ`)·띄어쓰기·특수문자 삽입으로 우회해도 걸림; `http://`, `www.` 포함 채팅은 차단; 닉네임 "김민준" 같은 성+이름 3글자 한글은 `REALNAME_LIKE` 경고(차단 아님, 안내 문구).
- [ ] **Step 2~4:** 실패 → 구현 → 통과. 금칙어 목록은 로비 DO 설정에 저장(관리자 페이지에서 편집, Task 18).
- [ ] **Step 5:** 커밋 `feat: lobby, worlds, invite codes, nickname filter`.

---

## M4. 생존과 제작

### Task 13: 인벤토리와 레시피

**Files:**
- Create: `shared/src/inventory.ts`, `shared/src/recipes.json`, `shared/src/recipes.ts`, `client/src/ui/inventoryPanel.ts`, `client/src/ui/craftPanel.ts`, `client/src/ui/hud.ts`
- Modify: `server/src/world/WorldDO.ts` (Craft, InvMove 처리)
- Test: `shared/test/inventory.test.ts`, `shared/test/recipes.test.ts`, `server/test/world.craft.test.ts`

**Interfaces:**
- Produces: `type Inventory = { slots: (Stack|null)[] /*36칸, 0~7은 핫바*/ }`, `type Stack = {item: ItemId; count: number; durability?: number}`, `addItem(inv, item, n): number /*넣지 못한 수*/`, `removeItem(inv, item, n): boolean`, `moveSlot(inv, from, to): void`
- `recipes.json`: `[{id, out:{item,count}, in:[{item,count}], station: 'hand'|'anvil'|'smelter'|'altar'}]`
- `craftable(inv, nearStations: Station[]): Recipe[]`, `craft(inv, recipeId, nearStations): Inventory | null`
- HUD: 좌측 하단 원형 핫바 8칸, 체력·기력 얇은 막대 (설계 8장)

- [ ] **Step 1:** 테스트: 스택 최대 64, 도구는 1; 재료 부족 레시피는 `craftable`에 없음; 공방 모루 근처(4블록)에서만 `anvil` 레시피 표시; 서버에서 재료 없는 Craft 요청은 거절하고 클라이언트 인벤토리를 서버 값으로 덮어씀; `recipes.json`의 모든 `item`이 `items.ts`에 존재(데이터 검증 테스트).
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat: inventory and recipe-list crafting`.

### Task 14: 체력·기력·낮밤·사망

**Files:**
- Create: `shared/src/survival.ts`
- Modify: `server/src/world/WorldDO.ts`, `client/src/render/sky.ts`, `client/src/ui/hud.ts`
- Test: `shared/test/survival.test.ts`, `server/test/world.survival.test.ts`

**Interfaces:**
- Produces: `DAY_MS = 20*60_000`, `DAYLIGHT_MS = 13*60_000`, `timeOfDay(nowMs, epochMs): {phase:'day'|'night'; t: number /*0~1*/}`, `fallDamage(blocksFallen: number): number` (3블록 초과부터 1칸/블록), `staminaCost(action: 'sprint'|'mine'|'jump'): number`, `type Stats = {hp: 0..10; stamina: 0..10}`
- 사망 시: 인벤토리의 절반(올림)을 "영혼 상자" 블록 엔티티로 그 자리에 남기고 스폰 지점에서 부활

- [ ] **Step 1:** 테스트: 13분 0초는 밤 시작; 낙하 3블록은 피해 0, 6블록은 3; 기력 0이면 달리기 불가; 끓는 진흙에 닿으면 초당 2 피해; 체력 0 → 영혼 상자 생성, 다른 플레이어가 열 수 있음, 10분 뒤 사라짐; PvP 꺼진 월드에서 플레이어 공격은 피해 0.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat: survival stats, day-night, death`.

---

## M5. 생물

### Task 15: 서버 생물 AI

**Files:**
- Create: `server/src/world/mobs.ts`, `client/src/render/mobModels.ts`
- Modify: `server/src/world/WorldDO.ts`, `client/src/render/entities.ts`
- Test: `server/test/mobs.test.ts`

**Interfaces:**
- Produces: `enum Mob { FluffSheep=1, HopRabbit, ShadowMossling, StoneShell, FireflySpirit }`, `class MobSystem { tick(dtMs, players: PlayerPos[], world: BlockQuery, time): MobUpdate[]; spawnTick(...): void; count(): number }` — 틱 200ms, 플레이어 64블록 밖 생물은 계산 생략, 전체 60마리 상한
- 생물 모델은 박스 조합(설계 12.4), 동시 렌더 30개 상한(가까운 순)

- [ ] **Step 1:** 테스트: 플레이어가 없으면 `tick`이 아무 계산도 안 함; 생성 시도 1000번 후에도 `count() ≤ 60`; 그림자 이끼괴물은 빛 7 이하 & 밤에만 생성; 빛석 4블록 안에서 이동 속도 절반; 껑충토끼는 플레이어가 3블록 안에 오면 반대 방향으로 이동; 바위등딱지는 y<40에서만 생성.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat: server-side mobs`.

---

## M6. 관리자와 비용 보호

### Task 16: 사용량 카운터와 상한

**Files:**
- Create: `server/src/lobby/usage.ts`
- Modify: `server/src/lobby/LobbyDO.ts`, `server/src/world/WorldDO.ts` (입장 전 확인, 1분마다 사용량 보고)
- Test: `server/test/usage.test.ts`

**Interfaces:**
- Produces: `class Usage { record(requests: number, now): void; today(): number; month(): number; status(cfg): 'ok'|'warn'|'block' }` — 요청 수 = HTTP 요청 + 들어온 WebSocket 메시지 ÷ 20 (Cloudflare 과금 방식), `cfg = {plan:'free'|'paid'; dailyFree: 100_000; monthlyPaid: 1_000_000; warnPct: 80; blockPct: 90}`
- [ ] **Step 1:** 테스트: 무료 플랜에서 오늘 80,000 → `warn`; 90,000 → `block`이고 새 입장 시 `QUOTA` 오류, 이미 접속한 사람은 유지; UTC 자정에 일일 값 초기화; 유료 플랜에서는 월 900,000에서 `block`; 월 첫날 초기화.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat(server): usage tracking and quota guard`.

### Task 17: 신고, 채팅, 차단

**Files:**
- Create: `server/src/lobby/reports.ts`, `client/src/ui/chat.ts`
- Modify: `server/src/world/WorldDO.ts`, `server/src/lobby/LobbyDO.ts`
- Test: `server/test/chat.test.ts`, `server/test/reports.test.ts`

**Interfaces:**
- Produces: 채팅 규칙 `allowChat(lastAt, now): boolean` (3초), 월드별 최근 채팅 링버퍼 50줄; `POST /api/reports {token, worldId, targetPlayerId, reason}` → 로비에 `{id, createdAt, worldId, reporter, target, lines: ChatLine[50], status:'open'}` 저장; 차단 목록 `isBanned(token)`, 채팅 금지 `mutedUntil(token)`
- 월드 주인 명령: 채팅 끄기, 내보내기, 차단, 초대 코드 재발급, PvP 켜기/끄기

- [ ] **Step 1:** 테스트: 3초 안 두 번째 채팅은 무시되고 본인에게 안내; 링크 포함 채팅 차단; 신고에 최근 50줄 첨부; 7일 지난 채팅·신고 첨부 줄은 알람으로 삭제; 차단된 토큰은 모든 월드 입장 `BANNED`; 주인이 아닌 사람의 주인 명령은 거절.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat: chat safety, reports, bans`.

### Task 18: 관리자 API와 관리자 페이지

**Files:**
- Create: `server/src/admin/auth.ts`, `server/src/admin/routes.ts`, `admin/admin.html`, `admin/src/main.ts`, `admin/src/pages/dashboard.ts`, `admin/src/pages/worlds.ts`, `admin/src/pages/reports.ts`, `admin/src/pages/players.ts`, `admin/src/pages/settings.ts`
- Test: `server/test/admin.auth.test.ts`, `server/test/admin.routes.test.ts`, `admin/test/smoke.spec.ts` (Playwright)

**Interfaces:**
- Consumes: 로비 DO의 월드·신고·사용량·설정
- Produces:
  - `POST /admin/login {password}` → `{token, expiresAt}` (12시간), 비밀번호는 secret `ADMIN_PASSWORD_HASH`(PBKDF2)와 비교
  - `GET /admin/dashboard`, `GET /admin/worlds?sort=&q=`, `POST /admin/worlds/:id/{lock|unlock|archive|reset-invite}`, `GET /admin/worlds/:id/backup`, `DELETE /admin/worlds/:id {confirmName}`, `GET /admin/reports`, `POST /admin/reports/:id {action:'warn'|'mute'|'ban'|'dismiss'; minutes?}`, `GET/POST /admin/players`, `GET/PUT /admin/settings`, `GET /admin/audit`
  - 모든 관리 작업은 `audit` 테이블에 `{at, action, target, ip}` 기록

- [ ] **Step 1:** 테스트: 토큰 없이 `/admin/*` → 401; 같은 IP 5회 실패 → 15분 동안 429; 12시간 지난 토큰 401; `DELETE`의 `confirmName`이 월드 이름과 다르면 400; 60일 미접속 월드는 대시보드 "정리 후보"; 90일 미접속은 알람으로 `archived`(입장 시 `ARCHIVED`); 보관 30일 지나도 자동 삭제되지 않음(관리자 승인 필요); 점검 모드 켜면 새 입장 `MAINTENANCE`; 백업은 `{meta, deltas, players}` JSON.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** Playwright 스모크: 로그인 → 대시보드 숫자 표시 → 월드 잠금 → 신고 처리.
- [ ] **Step 6:** `wrangler secret put ADMIN_PASSWORD_HASH` 사용법을 `docs/admin.md`에 기록.
- [ ] **Step 7:** 커밋 `feat: admin API and admin page`.

---

## M7. 에셋과 다듬기

### Task 19: 에셋 파이프라인

설계 12장. 에셋 생성은 OhMyGame에서 사람이 진행하고, 이 작업은 반영 도구와 검사를 만듭니다.

**Files:**
- Create: `docs/art-guide.md`, `assets/CREDITS.md`, `tools/check-assets.ts`
- Modify: `tools/build-atlas.ts` (팔레트 맞춤), `client/src/audio.ts`(새 파일, WebAudio 합성 효과음 + OGG 재생)
- Test: `tools/check-assets.test.ts`

**Interfaces:**
- Produces: `checkAssets(dir): Issue[]` — `assets/raw/`의 모든 파일이 `CREDITS.md`에 기록되어 있는지, 타일이 16×16인지, 아틀라스 ≤ 256KB, 생물 모델 ≤ 50KB, 효과음 ≤ 30KB인지 검사. CI에서 `npm run check-assets`가 문제 있으면 실패.
- [ ] **Step 1:** 테스트: CREDITS에 없는 파일 → 이슈; 17×16 타일 → 이슈; 300KB 아틀라스 → 이슈.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** OhMyGame(Claude Code 에이전트 + Codex Image/Antigravity Image)으로 타일 24종·아이콘 생성 → 설계 12.2 체크리스트 수동 검수 → `assets/raw/` 반영.
- [ ] **Step 6:** 커밋 `feat: asset pipeline and checks`.

### Task 20: 설정, 접근성, 터치 입력

**Files:**
- Create: `client/src/ui/settings.ts`, `client/src/player/touch.ts`
- Test: `client/src/ui/settings.test.ts`, `client/src/player/touch.test.ts`

**Interfaces:**
- Produces: `type Settings = {viewDist: 2..8; renderScale: 0.5..1; sensitivity: number; inputMode: InputMode; colorBlind: 'off'|'deut'|'prot'|'trit'; shake: boolean; keys: Record<Action,string>}`, `loadSettings(): Settings`, `saveSettings(s)`; 가상 조이스틱(왼쪽 이동, 오른쪽 시점, 버튼 부수기/놓기/점프)
- [ ] **Step 1:** 테스트: 저장값이 깨져 있으면 기본값; 키 재설정 중복 시 이전 키 해제; 조이스틱 반경 밖 터치는 최대 속도로 고정.
- [ ] **Step 2~4:** 실패 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat(client): settings, accessibility, touch controls`.

### Task 21: 부하 테스트와 성능 예산 검사

**Files:**
- Create: `tools/loadtest.ts`, `tools/size-budget.ts`
- Modify: `.github/workflows/deploy.yml` (빌드 후 `size-budget` 실행)

**Interfaces:**
- Produces: `npm run loadtest -- --url wss://... --world <id> --bots 15 --minutes 10` → 출력 `{requestsPerSec, p95LatencyMs, droppedConns}`; `size-budget`: `client/dist` gzip 합계 > 3MB면 실패
- [ ] **Step 1:** 개발용 Worker에 봇 15개로 10분 실행. 통과 기준: 요청 ≤ 8/s (설계 4.2의 7.5/s 근처), p95 지연 ≤ 150ms, 끊김 0, 16번째 봇은 `WORLD_FULL`.
- [ ] **Step 2:** 크롬북 수동 점검표: 30fps(시야 4), 메모리 ≤ 400MB(작업 관리자), 첫 플레이까지 ≤ 10초.
- [ ] **Step 3:** 결과를 `docs/perf-report.md`에 기록.
- [ ] **Step 4:** 커밋 `test: load test and size budget`.

---

## 설계 문서 대비 점검

| 설계 장 | 담당 작업 |
|---|---|
| 1 독창성 원칙 | 전역 제약, Task 3(이름), Task 19(검수) |
| 3.1 월드·바이옴 | Task 4 |
| 3.2~3.4 블록·도구·제작 | Task 3, 13 |
| 3.5 생존 | Task 14 |
| 3.6 생물 | Task 15 |
| 3.7 모드·PvP | Task 9(`Welcome.pvp`), 14, 17 |
| 4 아키텍처·호스팅 | Task 1 |
| 4.2 비용 | Task 16, 21 |
| 5 네트워크·15명·여러 월드 | Task 3, 8, 9, 11, 12 |
| 6 성능·6.1 학교 크롬북 | Task 2, 5, 6, 20, 21 |
| 7 저장·계정·학생 안전 | Task 7, 10, 12, 17 |
| 8 UI | Task 13, 20 |
| 12 에셋 | Task 19 |
| 13 관리자 페이지 | Task 18 |

창작 모드(무한 블록·비행)와 관전 모드는 Task 14에서 `mode` 값에 따라 기력·피해를 끄고, Task 7 물리에 비행 플래그를 추가하는 것으로 처리합니다 (각 작업 Step 1에 "창작 모드에서는 피해 0", "비행 시 중력 0" 테스트 1개씩 포함).

## 진행 순서와 예상 규모

| 마일스톤 | 작업 | 끝나면 할 수 있는 것 |
|---|---|---|
| M0 | 1~3 | 학교 크롬북에서 접속 진단 통과 |
| M1 | 4~7 | 혼자 월드를 돌아다니며 블록 부수고 놓기, 저장 |
| M2~M3 | 8~12 | 친구들과 같은 월드에서 함께 짓기, 월드 여러 개 |
| M4 | 13~14 | 제작과 생존 |
| M5 | 15 | 생물 |
| M6 | 16~18 | 관리자 페이지, 비용 보호 |
| M7 | 19~21 | 자체 에셋, 설정, 부하 검증 후 학생 공개 |

학생들에게는 **M3이 끝나면 시험 플레이**를 열어 피드백을 받고, M6까지 끝난 뒤 정식으로 링크를 공유하는 것을 권장합니다 (관리자 기능 없이 학생에게 공개하지 않기 위해).
