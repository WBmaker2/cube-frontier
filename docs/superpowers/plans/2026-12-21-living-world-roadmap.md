# 살아 있는 세계: 생물·음식·아이템·그래픽 확장 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 큐브 프런티어의 세계를 더 풍성하게 만든다. 1차(이 계획)는 바이옴마다 사는 생물, 들에서 따 먹는 음식, 풀·덤불 같은 식물, 그리고 블록 모서리 그늘·해와 달·구름·부스러기·생물 움직임 같은 가벼운 그래픽 개선을 넣는다. 2·3차는 방향만 적고, 시작할 때 계획을 따로 쓴다.

**Architecture:** 데이터는 `shared/`(블록·아이템·생물·레시피)에 더하고, 규칙은 서버와 싱글이 함께 쓰는 `server/src/world/*System.ts`에 새 시스템으로 붙인다(`core.addHooks`). 그래픽은 클라이언트만 바꾸며, 새 그림 파일 없이 셰이더·캔버스·기존 타일 색 변환으로 만든다.

**Tech Stack:** TypeScript, Three.js(ShaderMaterial, InstancedMesh), Vitest, Cloudflare Durable Objects(서버) / 브라우저 루프백(싱글), Python 타일 도구(`tools/derive-tiles.py`).

**Spec:** 이 문서 1부(진단과 방향)가 사양이에요. 상위 설계는 `docs/voxel-sandbox-design.md` §3(블록·생물·생존), §12(에셋)입니다.

---

## 1부. 지금 상태와 발전 방향

### 1.1 지금 상태 (main 894c138 기준)

| 분야 | 지금 | 부족한 점 |
|---|---|---|
| 생물 | 5종(뭉치양·껑충토끼·그림자 이끼괴물·바위등딱지·반딧불 정령) | 순한 생물은 **이끼흙 위에서만** 생겨서 서리숲·붉은 협곡·버섯 늪은 낮에 텅 비어 있어요. 다리·날개가 움직이지 않고, 맞아도 티가 안 나요. |
| 음식 | 날고기 2종 + 구운 고기 | 음식이 모두 '생물 잡기'에서만 나와요. 기력만 채우고 체력은 못 채워요. 식물·요리가 없어요. |
| 아이템 | 도구 4종 × 5단계, 재료 10종 | 보관함은 **꾸미기용**(물건을 못 넣음). 갑옷·활·물통·침대·낚싯대가 없어요. |
| 그래픽 | 16px 타일, 낮/밤 하늘색, 안개, 면 방향 그늘 | 블록 모서리 그늘(AO)이 없어 실내·동굴이 납작해 보여요. 해·달·구름·입자가 없어요. 블록 빛이 벽을 뚫어요. 풀·꽃 같은 작은 장식이 없어요. |

여유: 아틀라스 256칸 중 81칸 사용(175칸 남음), 블록 id 61~255 남음, 첫 다운로드 예산 3MB(gzip).

### 1.2 발전 방향 (3단계)

**1차 · 살아 있는 들판 (이 계획)**: 걸어 다니기만 해도 볼거리가 늘게 해요.
- 생물: 바이옴마다 순한 생물 1종씩(서리숲 '서리솜털새', 붉은 협곡 '노을도마뱀', 버섯 늪 '등불두꺼비'). 걷는 다리, 나는 날개, 맞으면 빨갛게 깜빡임.
- 음식: 들딸기 덤불(따면 5분 뒤 다시 열림), 늪버섯, 서리알과 요리 3가지(구운 버섯·구운 알·모둠 꼬치). 일부 음식은 체력도 채움.
- 식물: 풀 포기·덤불·버섯을 X자 모양으로 그림(등불버섯도 X자로).
- 그래픽: 블록 모서리 그늘(AO), 해·달·구름, 블록 부스러기와 먹을 때 부스러기, 설정의 '효과' 켜기/끄기.

**2차 · 살림과 도구 (다음 계획)**: 모은 것을 쓰는 재미.
- 보관함에 물건 넣기(27칸, 프로토콜 추가), 농사(씨앗 → 밭 → 3단계 자람, 1차의 다시 자라기 시스템 재사용), 물통, 침대(다시 태어날 곳 정하기).
- 활과 화살(서리솜털새 깃털), 비늘 갑옷(노을도마뱀이 '비늘'을 떨어뜨리도록 2차에 바꿈), 낚싯대와 물고기 2종.
- 요리 늘리기(빵, 수프, 주스)와 '배부름' 대신 지금의 기력 규칙 유지(학생용으로 단순하게).

**3차 · 동료와 모험 (그다음)**: 친구들과 함께하는 목표.
- 생물 길들이기(먹이 주면 따라오는 친구 생물, 이름 붙이기), 수정 동굴 깊은 곳의 수호자(협동 보스, 몬스터 끄기 설정을 따름).
- 날씨(비·눈, 소리 포함), 블록 빛이 벽에 막히는 빛 퍼짐(BFS) 계산, 물결 움직임.
- 그림 다시 그리기: Antigravity Image로 1차·2차에서 색 변환으로 만든 타일을 직접 그린 그림으로 바꾸기(사용자 승인 후).

1차를 먼저 하는 이유: 새 프로토콜 메시지가 거의 없고(블록·아이템 id만 늘어남), 그림 파일 없이 끝나며, 학생이 접속하자마자 차이를 느껴요. 2차의 농사는 1차의 '다시 자라기' 시스템 위에 올라가요.

---

## Global Constraints

- 이름·모양·레시피는 모두 독자 설계(CLAUDE.md: 원작 게임의 이름·텍스처·몹·UI·레시피를 따라 하지 않음). 새 이름은 이 문서의 표기를 그대로 써요.
- 첫 다운로드 gzip ≤ 3MB, 메뉴 ≤ 40KB (`tools/size-budget.ts`). 아틀라스 PNG ≤ 256KB, 타일은 16×16 (`tools/check-assets.ts`), 새 타일은 `assets/CREDITS.md`에 적어요.
- 블록은 저장 형식상 1바이트(0~255). 새 블록 id는 61부터 차례로.
- 새 블록 id가 생기므로 `PROTOCOL_VERSION`을 3 → 4로 올려요(옛 탭은 OUTDATED 안내).
- 서버 규칙은 `WorldCore` 훅으로만 붙이고 Cloudflare 타입을 쓰지 않아요(싱글이 브라우저에서 같은 코드를 실행).
- PR마다 `admin/src/changelog.ts` 맨 위에 항목(날짜 한국 시간), 판단은 `docs/implementation-notes.md`에 새 절.
- 검사: `npm run typecheck`, `npx vitest run`, `npm run check-assets`, `npm run build`, `npx tsx tools/size-budget.ts client/dist`.
- 크롬북 성능: 입자 최대 160개(InstancedMesh 1개), 구름은 InstancedMesh 1개, 새 생물 상한은 기존 `MAX_MOBS = 60`을 그대로 나눠 써요.

## Review Focus

1. **따기 연타·동시 따기**: 두 학생이 같은 덤불을 같은 순간 누르면 열매는 한 번만 나와야 해요 → Task 4 `harvest twice gives berries once`.
2. **다 자란 덤불을 부수거나 다른 블록으로 바뀐 자리**: 다시 자라기 목록에 남은 자리가 엉뚱한 블록을 덤불로 바꾸면 안 돼요 → Task 4 `does not regrow a spot that is no longer a bare bush`.
3. **저장 후 다시 열기**: 5분이 지나기 전에 월드를 닫았다 열어도 덤불은 제때 다시 열려야 해요 → Task 4 `regrow list survives a reload`.
4. **X자 식물 위를 걷기·식물 쪽으로 놓기**: 풀 포기는 몸이 지나가고, 풀을 누르고 블록을 놓으면 풀 자리를 바꿔야지 공중에 뜨면 안 돼요 → Task 2 `cross plants do not collide` 와 `placing on a plant replaces it`.
5. **AO가 평평한 바닥을 잘게 쪼개기**: 그늘이 없는 넓은 바닥은 지금처럼 큰 사각형 하나로 합쳐져야 해요(크롬북 정점 수) → Task 8 `flat floor still merges into one quad`.

---

## 2부. 1차 구현 작업

### Task 1: 음식 데이터와 먹을 때 체력 회복

**Files:**
- Modify: `shared/src/items.ts`, `shared/src/recipes.json`, `server/src/world/survivalSystem.ts`, `client/src/ui/itemInfo.ts`, `client/src/ui/recipeGuide.ts`
- Test: `shared/test/survival.test.ts`, `server/test/world.survival.test.ts`, `client/src/ui/recipeGuide.test.ts`

**Interfaces:**
- Produces: `ItemDef.heal?: number`(먹으면 채우는 체력). 새 `ItemId`: `Berry = 266`('들딸기', food 2), `MarshCap = 267`('늪버섯 갓', food 1), `RoastCap = 268`('구운 늪버섯', food 4), `FrostEgg = 269`('서리알', 먹을 수 없음, stack 16), `RoastEgg = 270`('구운 서리알', food 4, heal 1), `Skewer = 271`('모둠 꼬치', food 8, heal 2, stack 16).
- 레시피 id: `roast_cap`(용광항아리, 늪버섯 갓 1 → 구운 늪버섯 1), `roast_egg`(용광항아리, 서리알 1 → 구운 서리알 1), `skewer`(손, 막대 1 + 구운 고기 1 + 들딸기 2 → 모둠 꼬치 1).

- [ ] **Step 1: 실패하는 테스트 쓰기**

```ts
// server/test/world.survival.test.ts
it('eating a skewer restores stamina and health', () => {
  const { core, p } = survivalWorld(); p.stats = { hp: 5, stamina: 1 };
  giveItem(p, ItemId.Skewer, 1, /*slot*/ 0);
  core.handle(p, { t: C.Eat, slot: 0 });
  expect(p.stats).toEqual({ hp: 7, stamina: 9 });
});
it('a raw frost egg cannot be eaten', () => { /* slot keeps 1 egg, stats unchanged */ });
// client/src/ui/recipeGuide.test.ts
it('food guide lists the skewer with health', () => {
  const rows = foodGuide('E')[0].rows;
  expect(rows.find(([n]) => n === '모둠 꼬치')![1]).toContain('체력 +2');
});
```
(헬퍼 이름은 `server/test/helpers.ts`에 있는 것을 쓰고, 없으면 그 파일에 더해요.)

- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run server/test/world.survival.test.ts client/src/ui/recipeGuide.test.ts` → FAIL(ItemId.Skewer 없음).
- [ ] **Step 3: 구현** — `ITEMS`에 위 6개를 더하고, `C.Eat` 처리에서 `hp = min(MAX_HP, hp + (def.heal ?? 0))` 후 `sendStats`. `itemInfo`는 `먹으면 기력 +N · 체력 +M`, `foodGuide`는 `기력 +N · 체력 +M · 얻는 법`. 얻는 법은 레시피에서 찾고, 레시피가 없는 들딸기·늪버섯 갓·서리알은 `{ [ItemId.Berry]: '들딸기 덤불에서 따기', [ItemId.MarshCap]: '버섯 늪의 늪버섯 캐기', [ItemId.FrostEgg]: '서리솜털새' }` 표로 보여요.
- [ ] **Step 4: 테스트 통과 확인** — 같은 명령 → PASS. `npx vitest run shared/test/recipes.test.ts`도 PASS(레시피 재료가 모두 ITEMS에 있음).
- [ ] **Step 5: 커밋** — `git commit -m "feat: berries, marsh caps, frost eggs and three cooked foods; some food heals"`

### Task 2: 식물 블록과 X자 그리기

**Files:**
- Modify: `shared/src/blocks.ts`, `shared/src/shapes.ts`, `shared/src/inventory.ts`(`blockDrop`), `client/src/render/mesher.ts`, `client/src/render/tiles.ts`, `server/src/world/blockRules.ts`
- Test: `shared/test/inventory.test.ts`, `client/src/render/mesher.test.ts`, `server/test/world.blocks.test.ts`

**Interfaces:**
- Produces: `Block.BerryBush = 61`('들딸기 덤불', 다 익음), `Block.BerryBushBare = 62`('빈 들딸기 덤불'), `Block.MarshCapPlant = 63`('늪버섯'), `Block.GrassTuft = 64`('풀 포기'). `Shape`에 `'cross'` 추가.
- 덤불 두 종: `hardness 0.3, tool null, opaque false, solid false`, 그림은 잎 같은 상자(cross 아님). 늪버섯·풀 포기: `hardness 0, shape 'cross', opaque false, solid false`. 등불버섯도 `shape: 'cross'`로 바꿔요.
- `blockDrop`: BerryBush → `{ item: Block.BerryBushBare, count: 1 }`(열매는 Task 4의 '따기'로만), BerryBushBare → 자기 자신, MarshCapPlant → `{ item: ItemId.MarshCap, count: 1 }`, GrassTuft → `null`.
- `isReplaceable(b: number): boolean`(shared/src/blocks.ts): 공기·물·풀 포기는 true. 블록을 놓을 때 겨눈 칸이 replaceable이면 옆 칸이 아니라 그 자리에 놓아요(클라이언트의 놓을 위치 계산과 서버 `blockRules`의 검사 모두).
- `BerryBushBare`는 흙·이끼흙 위에만 놓을 수 있어요(`blockRules`).

- [ ] **Step 1: 실패하는 테스트 쓰기**

```ts
// mesher.test.ts
it('draws a cross plant as two crossing quads with no culling', () => {
  const blocks = new Uint8Array(4096); blocks[0] = Block.GrassTuft;
  const { transparent } = greedyMesh(blocks, []);
  expect(transparent.indices.length).toBe(2 * 2 * 6); // 2 planes, both sides
});
// shapes / physics
it('cross plants do not collide', () => expect(shapeBoxes(Block.GrassTuft)).toBeNull());
// world.blocks.test.ts
it('placing on a plant replaces it', () => { /* GrassTuft at (x,y,z); BlockReq place Cobble aimed at it → (x,y,z) becomes Cobble */ });
it('a bare bush only goes on dirt or moss dirt', () => { /* on Sand → rejected */ });
// inventory.test.ts
it('grass tufts drop nothing, marsh caps drop a cap', () => { ... });
```

- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run client/src/render/mesher.test.ts shared/test server/test/world.blocks.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 메셔는 `shape === 'cross'`인 블록을 그리디 단계에서 건너뛰고 따로 대각선 두 장(양면, 너비 √2 × 높이 1, 셀 중심 기준 x=z, x=-z)을 투명 빌더에 넣어요. 빛은 그 칸 자신의 `lightOf`. 고르기(레이캐스트)는 cross를 `[0.2,0,0.2,0.8,0.7,0.8]` 상자로 맞히게 `shapes.ts`에 `pickBoxes(b)`를 따로 두고, 충돌은 `shapeBoxes`(null) 그대로. 타일 이름: `berry_bush`, `berry_bush_bare`, `marsh_cap`, `grass_tuft`(그림은 Task 11).
- [ ] **Step 4: 테스트 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat: plant blocks (berry bush, marsh cap, grass tuft) drawn as crosses"`

### Task 3: 월드 생성에 식물 심기

**Files:**
- Modify: `shared/src/worldgen.ts`
- Test: `shared/test/worldgen.test.ts`

**Interfaces:**
- Consumes: Task 2의 블록들.
- 규칙(지표 바로 위 `y === h + 1`, 물 위 아님, 나무 기둥 자리 아님): 이끼 평원 풀 포기 8%, 이끼 평원·서리숲 들딸기 덤불 0.4%(서리숲은 서리눈 위라도 OK), 버섯 늪 늪버섯 3%(기존 등불버섯 3%와 같은 해시 축을 쓰지 않도록 `hash3(seed, x, 777, z)`). 평평한 월드에는 넣지 않아요.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('moss plains grow grass tufts and a few berry bushes', () => {
  const counts = countSurfacePlants(SEED, Biome.MossPlains, 64 /*columns²*/);
  expect(counts.tuft / counts.columns).toBeGreaterThan(0.05);
  expect(counts.tuft / counts.columns).toBeLessThan(0.11);
  expect(counts.bush).toBeGreaterThan(0);
});
it('generation stays deterministic', () => expect(generateSub(1, 30, 3, 30)).toEqual(generateSub(1, 30, 3, 30)));
it('flat worlds have no plants', () => { ... });
```
(`countSurfacePlants`는 테스트 파일 안 헬퍼: 바이옴이 맞는 기둥을 찾아 `h+1` 블록을 셈.)

- [ ] **Step 2: 실패 확인** — `npx vitest run shared/test/worldgen.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 기존 `LanternShroom` 분기 옆에 같은 방식으로 더해요.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat(worldgen): grass tufts, berry bushes and marsh caps by biome"`

### Task 4: 열매 따기와 다시 자라기

**Files:**
- Create: `server/src/world/growthSystem.ts`
- Modify: `server/src/world/gameplay.ts`(설치), `client/src/game/multiBackend.ts`(덤불에도 `C.Use` 보내기), `shared/src/protocol.ts`(`PROTOCOL_VERSION = 4`)
- Test: `server/test/world.growth.test.ts`

**Interfaces:**
- Produces: `installGrowth(core: WorldCore): { pending(): number }`. 상수 `REGROW_MS = 5 * 60_000`, `HARVEST_COUNT = 2`, `MAX_REGROW = 2000`.
- 저장: `persist.meta('regrow')`에 `[x, y, z, readyAt][]` JSON(영혼 상자와 같은 방식), `onFlush`에서 저장.
- 동작: `C.Use`가 다 익은 덤불(사거리는 영혼 상자의 `USE_RANGE`)이면 → 블록을 `BerryBushBare`로 바꾸고 들딸기 2개를 가방에(가방이 꽉 차면 따지 않음, 블록 그대로), 목록에 `now + REGROW_MS` 추가. 빈 덤불을 놓을 때(`onPlaced`)도 목록에 추가. `onTick`에서 기한이 지난 항목은 그 자리가 아직 `BerryBushBare`일 때만 `BerryBush`로 바꾸고 목록에서 빼요. 목록이 `MAX_REGROW`면 가장 오래된 항목을 즉시 익혀요.
- 창작 모드에서도 똑같이 동작(따기는 재미 요소). 멈춤·관전 중에는 `WorldCore`의 기존 차단을 따름.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('harvesting a ripe bush gives 2 berries and leaves a bare bush', ...);
it('harvest twice gives berries once', ...);           // 같은 틱에 두 플레이어
it('a bare bush ripens after REGROW_MS', ...);          // core.now 앞당기기
it('does not regrow a spot that is no longer a bare bush', ...); // 따고 나서 부수고 흙을 놓음
it('regrow list survives a reload', ...);               // memoryPersist로 다시 만든 core
it('a full bag leaves the bush ripe', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run server/test/world.growth.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces대로. 클라이언트는 놓기 동작에서 대상이 `SoulChest` 또는 `BerryBush`면 `C.Use`를 보내고(놓지 않음), 따면 `sfx.eat`과 같은 짧은 소리 대신 기존 'pick' 계열 소리(`sfx.block('break', Block.Leaves)`)를 내요.
- [ ] **Step 4: 통과 확인** — 같은 명령 + `npx vitest run server/test` → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat: pick berries from bushes; bare bushes regrow after 5 minutes (protocol v4)"`

### Task 5: 바이옴 생물 3종

**Files:**
- Modify: `shared/src/mobs.ts`, `server/src/world/mobs.ts`(`pickKind`), `client/src/render/mobModels.ts`, `client/src/audio.ts`, `shared/src/journal.ts`·`server/src/world/journalSystem.ts`(선택: '친구 생물'을 어느 순한 생물이든)
- Test: `server/test/mobs.test.ts`, `client/src/audio.test.ts`

**Interfaces:**
- Produces: `Mob.FrostPuff = 6`('서리솜털새', hp 3, speed 2.2, 0.5×0.6, drops `[[ItemId.FrostEgg, 0, 1]]`), `Mob.CanyonGecko = 7`('노을도마뱀', hp 4, speed 3.2, 0.6×0.4, drops `[]`), `Mob.MarshToad = 8`('등불두꺼비', hp 4, speed 1.4, 0.6×0.5, drops `[[ItemId.MarshCap, 0, 1]]`). 모두 hostile false, damage 0.
- 생김새(독자 설계): 서리솜털새 = 하얀 공 모양 몸 + 하늘색 볏 + 짧은 두 다리 + 날개 두 장. 노을도마뱀 = 납작하고 긴 주황 몸 + 등의 노란 줄 + 긴 꼬리 + 네 다리. 등불두꺼비 = 둥근 진초록 몸 + 머리 위 작은 등불(빛남 0.8) + 넓적한 뒷다리.
- 낮 생성: 땅 블록이 `FrostSnow` → 서리솜털새 0.5, `RedSandstone`(지표) → 노을도마뱀 0.4, `Clay` → 등불두꺼비 0.5. 등불두꺼비는 밤에도 0.3으로 생겨요(늪의 밤을 밝힘).
- `makeMobModel`의 다리·날개 부품에 `userData.part = 'leg' | 'wing' | 'tail'`과 앞/뒤 구분 `userData.phase = 0 | 1`(Task 6에서 사용). 기존 5종에도 같은 표시를 달아요.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('frost snow grows frost puffs by day', () => { /* ground FrostSnow, light 15, day → kind FrostPuff 를 여러 번 시도해 한 번 이상 */ });
it('red sandstone grows canyon geckos, clay grows marsh toads', ...);
it('peaceful worlds still get the new creatures', ...);
it('every mob kind has a cry', () => { for (const k of Object.values(Mob).filter(Number.isInteger)) expect(() => sfx.mobCry(k as Mob, 1)).not.toThrow(); });
```
(`audio.test.ts`의 기존 가짜 AudioContext를 써요.)

- [ ] **Step 2: 실패 확인** — `npx vitest run server/test/mobs.test.ts client/src/audio.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 위 값대로. 울음: 서리솜털새 = 높은 사인 3번 짹짹(2,400→2,800Hz), 노을도마뱀 = 짧은 잡음 딸깍 2번, 등불두꺼비 = 낮은 사각파 '꾸룩'(180→140Hz). `mobTexturesFromAtlas`의 종류 목록을 `Object.values(Mob)`에서 만들게 바꿔요.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat: three biome creatures (frost puff, canyon gecko, marsh toad)"`

### Task 6: 생물 움직임과 맞을 때 깜빡임

**Files:**
- Create: `client/src/render/mobAnim.ts`
- Modify: `client/src/render/entities.ts`(`RemoteMobs.update`)
- Test: `client/src/render/mobAnim.test.ts`

**Interfaces:**
- Consumes: Task 5의 `userData.part`/`phase`.
- Produces: `mobAnim(kind: Mob, speed: number, timeMs: number): { legSwing: number; bob: number; wing: number; tail: number }`(라디안·칸), `hurtTint(msSinceHit: number): number`(0~1, 200ms 동안 1 → 0).
- 값: 걷는 다리 진폭 `min(0.7, speed * 0.35)`, 주기 `speed`에 비례(1칸/s → 2Hz), 멈추면 0. 반딧불 정령은 늘 위아래 0.08칸 1Hz 흔들림, 서리솜털새는 움직일 때만 날갯짓 6Hz. 다리 `phase` 1은 반대 위상.
- 깜빡임: `MobPose.hp`가 줄어든 순간을 기억해 몸통의 `emissive`를 빨강으로 섞어요. 재질은 종류끼리 공유되므로 같은 종류 전체가 깜빡이지 않게, 생물이 처음 생길 때 몸통 재질만 생물마다 `clone()`해 두고 사라질 때 `dispose()`해요.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('standing still has no leg swing', () => expect(mobAnim(Mob.FluffSheep, 0, 1234).legSwing).toBe(0));
it('legs swing more when faster, capped', () => { /* speed 1 < speed 2, speed 10 ≤ 0.7 */ });
it('firefly bobs even when still', () => expect(Math.abs(mobAnim(Mob.FireflySpirit, 0, 250).bob)).toBeGreaterThan(0));
it('hurt tint fades out in 200 ms', () => { expect(hurtTint(0)).toBe(1); expect(hurtTint(200)).toBe(0); });
```

- [ ] **Step 2: 실패 확인** — `npx vitest run client/src/render/mobAnim.test.ts` → FAIL.
- [ ] **Step 3: 구현** — `update()`에서 보간된 위치 차이로 속도를 구해(프레임 간 거리 ÷ dt, 0.2초 평균) `mobAnim`을 적용해요. 다리는 위쪽 끝을 축으로 돌도록 다리 메시를 피벗 그룹에 넣어요(`mobModels.ts`의 `box()`가 `part`가 있으면 피벗 그룹을 만들어 반환).
- [ ] **Step 4: 통과 확인** — 같은 명령 + `npx vitest run client` → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat(render): creatures walk, flap and bob; flash red when hit"`

### Task 7: 설정 '효과'

**Files:**
- Modify: `client/src/ui/settings.ts`
- Test: `client/src/ui/settings.test.ts`

**Interfaces:**
- Produces: `Settings.effects: boolean`(기본 true, 옛 저장값에 없으면 true). 설정 화면 문구 '구름·부스러기 효과' 켜기/끄기. `applySettings`가 `game.setEffects(on: boolean)`를 불러요(Task 9·10이 이 메서드에 붙음; 이 작업에서는 `Game`에 빈 메서드와 `effects` 필드만).

- [ ] **Step 1: 실패하는 테스트** — `it('old saved settings get effects on', ...)`, `it('effects off survives save and load', ...)`.
- [ ] **Step 2: 실패 확인** — `npx vitest run client/src/ui/settings.test.ts` → FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat(settings): effects on/off"`

### Task 8: 블록 모서리 그늘(AO)

**Files:**
- Modify: `client/src/render/mesher.ts`, `client/src/render/chunkMeshes.ts`, `client/src/world/meshWorker.ts`(새 속성 전달)
- Test: `client/src/render/mesher.test.ts`

**Interfaces:**
- Produces: `MeshData.ao: Float32Array`(정점마다 0~3, 3 = 막힘 없음). 셰이더 속성 `ao`.
- 계산(표준 정점 AO): 면이 바라보는 칸 평면에서 정점마다 옆 두 칸 `s1, s2`와 모서리 `c`가 불투명인지 보고 `ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + c)`. 그리디 합치기는 네 정점 ao가 모두 같은 면끼리만(마스크 키에 4개 ao를 2비트씩 묶어 넣음). 쿼드 대각선은 `ao0 + ao2 < ao1 + ao3`이면 뒤집어요(기존 `flip` 인자). 반 블록·계단·X자는 ao 3.
- 셰이더: `l *= mix(0.55, 1.0, vAo / 3.0)`(하늘빛·블록빛 모두에), 밤에는 그늘이 너무 진해지지 않게 `mix(0.7, 1.0, ...)`을 `daylight`로 보간.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('flat floor still merges into one quad', () => { /* 16×16 바닥 한 층, 위는 비움 → opaque 위쪽 면 쿼드 1개, ao 모두 3 */ });
it('a floor corner against two walls is darkest', () => { /* 모서리 정점 ao 0 */ });
it('a wall next to the floor darkens only its bottom vertices', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run client/src/render/mesher.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 위대로.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS. 그리고 `npx vitest run client` 전체.
- [ ] **Step 5: 성능 확인** — 64×64 기본 시드 영역 메싱 시간을 테스트 안에서 재서 지금 대비 1.5배 이하인지 콘솔에 남겨요(`it.skip` 없이 `expect(ms).toBeLessThan(base * 1.5)`는 CI 기계 차이로 흔들리니 출력만). 결과를 `docs/perf-report.md`에 한 줄.
- [ ] **Step 6: 커밋** — `git commit -m "feat(render): ambient occlusion at block corners"`

### Task 9: 해·달·구름

**Files:**
- Create: `client/src/render/skyDecor.ts`
- Modify: `client/src/render/sky.ts`, `client/src/game/game.ts`
- Test: `client/src/render/sky.test.ts`

**Interfaces:**
- Consumes: Task 7의 `game.setEffects`.
- Produces: `celestialAngle(phase: 'day' | 'night', t: number): number`(라디안, 해 기준: 낮 시작 0 = 동쪽 지평선, 낮 끝 π = 서쪽, 밤에는 달이 같은 길). `class SkyDecor { readonly group: THREE.Group; update(camPos: THREE.Vector3, phase, t, nowMs): void; setClouds(on: boolean): void; dispose(): void }`.
- 해·달: 캔버스로 그린 32×32 텍스처 스프라이트 2개(해 = 부드러운 노란 원, 달 = 연한 하늘색 원 + 무늬 점 2개, 독자 모양), 카메라에서 300칸, 안개 영향 없음(`fog: false`, `depthWrite: false`). 
- 구름: 높이 y=118, 납작한 상자 InstancedMesh(최대 48개), 128칸 격자 안 해시로 배치, 동쪽으로 0.6칸/s 흐르고 카메라를 따라 격자를 감아요. 밤에는 색을 `sky.color`와 섞어 어둡게. `effects`가 꺼지면 구름만 숨김(해·달은 시간 감각이라 남김).

- [ ] **Step 1: 실패하는 테스트** — `celestialAngle('day', 0) === 0`, `celestialAngle('day', 0.5) ≈ π/2`, `celestialAngle('night', 0.5) ≈ 3π/2`; `SkyDecor`는 `setClouds(false)` 후 구름 메시 `visible === false`.
- [ ] **Step 2: 실패 확인** — `npx vitest run client/src/render/sky.test.ts` → FAIL.
- [ ] **Step 3: 구현.** `game.ts`의 하늘 갱신 자리(`skyFor` 부르는 곳)에서 `skyDecor.update` 호출, `stop()`에서 `dispose()`.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat(render): sun, moon and drifting clouds"`

### Task 10: 부스러기 입자

**Files:**
- Create: `client/src/render/particles.ts`
- Modify: `client/src/game/game.ts`(부수기·먹기 자리), `client/src/render/chunkMeshes.ts`(타일 평균색 꺼내기 `tileColor(block): THREE.Color`)
- Test: `client/src/render/particles.test.ts`

**Interfaces:**
- Produces: `class Particles { constructor(max = 160); burst(pos: [number, number, number], color: THREE.Color, count: number): void; update(dtMs: number): void; readonly mesh: THREE.InstancedMesh; alive(): number; setEnabled(on: boolean): void }`.
- 동작: 0.12칸 정육면체, 위로 튀었다가 중력 14칸/s²로 떨어지고 0.6초에 사라짐. 꽉 차면 가장 오래된 것부터 다시 씀. 블록 부수기 = 8개(그 블록 타일 평균색, 기존 `tileAverages`), 먹기 = 4개(음식 아이콘 평균색, 입 앞 0.4칸), 생물 맞히기 = 4개(흰색). `effects` 꺼지면 `burst`가 아무것도 안 함.

- [ ] **Step 1: 실패하는 테스트** — `burst` 후 `alive() === 8`; 700ms `update` 후 0; 200개 넣어도 `alive() <= 160`; `setEnabled(false)` 후 `burst`는 0.
- [ ] **Step 2: 실패 확인** — `npx vitest run client/src/render/particles.test.ts` → FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat(render): crumbs when breaking blocks, eating and hitting"`

### Task 11: 그림·문서·마무리

**Files:**
- Modify: `tools/derive-tiles.py`(새 타일 규칙), `assets/raw/tiles/*.png`(새 타일), `assets/CREDITS.md`, `client/public/assets/atlas.{png,json}`(`tools/build-atlas.ts`로 다시 만들기), `admin/src/changelog.ts`, `docs/implementation-notes.md`
- Test: `npm run check-assets`, `admin/src/changelog.test.ts`, 전체 검사

**Interfaces:**
- 새 타일(모두 기존 타일에서 색 변환·점 찍기로, 독자 그림): `berry_bush`(leaves + 빨간 점 6개), `berry_bush_bare`(leaves를 어둡게), `marsh_cap`(lantern_shroom을 갈색·보라로), `grass_tuft`(leaves의 아래 절반을 투명하게 한 풀잎), `item_266`~`item_271`(들딸기·늪버섯 갓·구운 늪버섯·서리알·구운 서리알·모둠 꼬치), `mob_6`~`mob_8`(몸 무늬 16×16).
- 업데이트 내역 항목: 날짜(한국 시간 배포일), 제목 '살아 있는 들판', 종류별: 추가(생물 3종, 들딸기 따기, 늪버섯·풀 포기, 요리 3가지, 해·달·구름, 부스러기), 개선(생물이 걷고 날갯짓, 블록 모서리 그늘, 음식이 체력도 채움, 설정 '효과').
- implementation-notes 새 절 '10. 살아 있는 들판'에 Ruling 적기: 열매 2개·5분, 덤불을 부수면 빈 덤불만 나옴(옮겨 심기), 노을도마뱀은 아무것도 떨어뜨리지 않음(2차에 비늘), 그림은 색 변환으로 만듦(나중에 Antigravity로 다시 그림).

- [ ] **Step 1: 타일 만들기** — `python3 tools/derive-tiles.py` → 새 PNG 13개, 모두 16×16.
- [ ] **Step 2: 아틀라스 다시 만들기** — `npx tsx tools/build-atlas.ts` → `atlas.json` 타일 수 81 → 94.
- [ ] **Step 3: 전체 검사** — `npm run typecheck && npx vitest run && npm run check-assets && npm run build && npx tsx tools/size-budget.ts client/dist` → 모두 통과, 'assets OK', 'OK'.
- [ ] **Step 4: 화면 확인** — 빌드한 싱글을 Playwright로 열어 낮의 이끼 평원(풀·덤불·구름), 동굴 입구(AO), 밤의 버섯 늪(등불두꺼비) 스크린샷 3장을 `/mnt/project-files/living-world/`에 저장.
- [ ] **Step 5: 커밋** — `git commit -m "chore: tiles, changelog and notes for the living fields update"`

---

## 3부. 2·3차 계획을 쓸 때 정할 것 (지금 정하지 않음)

- 2차: 보관함 칸 수(27 제안)와 여러 명이 동시에 열 때 규칙, 농작물 종류(2종 제안: 은빛밀·노을감자 — 이름은 그때 확정), 갑옷이 막는 양, 활 사거리와 PvP 끔 상태에서의 동작.
- 3차: 길들인 생물이 월드에 남는 수 상한(플레이어당 2 제안), 보스의 체력·보상, 날씨가 크롬북 성능에 주는 부담(비 입자 상한), Antigravity 그림 교체 순서.
