# 큐브 프런티어 아트 가이드

OhMyGame Asset Canvas에서 에셋을 만들 때 **모든 프롬프트 앞부분에 이 문서의 "공통 프롬프트"를 붙여** 씁니다. 결과물은 아래 검수 체크리스트를 통과한 것만 `assets/raw/`에 넣고, `assets/CREDITS.md`에 한 줄씩 기록합니다.

## 1. 원칙 (가장 중요)

- 특정 게임(특히 원작 블록 게임)의 텍스처·생물·아이템·UI·로고를 **흉내 내지 않습니다.** 프롬프트에 다른 게임 이름을 쓰지 않습니다.
- 우리 게임만의 이름과 모습을 씁니다: 이끼흙, 회암, 은빛자작, 붉은단풍, 공방 모루, 용광항아리, 뭉치양, 껑충토끼, 그림자 이끼괴물, 바위등딱지, 반딧불 정령.
- 학생이 보는 게임입니다. 무섭거나 잔인하거나 부적절한 표현은 쓰지 않습니다.

## 2. 스타일

- 16×16 픽셀아트 타일, 이음매 없이(seamless) 이어지는 무늬
- 부드럽고 따뜻한 색감, 대비는 중간. 검은 외곽선은 쓰지 않음
- 빛은 위쪽 왼편에서 오는 느낌, 그림자는 1~2단계만
- 아이콘은 16×16, 배경 투명

## 3. 팔레트 (36색)

`tools/palette.ts`의 `ART_PALETTE`와 같습니다. `npm run build-atlas`는 타일의 모든 픽셀을 이 색들 중 가장 가까운 색으로 맞춥니다.

| 용도 | 색 (RGB) |
|---|---|
| 흙 | 122,86,62 · 96,66,48 · 148,94,57 · 131,81,49 |
| 이끼·풀·잎 | 86,150,96 · 120,182,104 · 60,136,110 · 40,96,80 |
| 돌 | 128,134,140 · 88,92,98 · 46,44,58 · 70,64,90 |
| 붉은 사암 | 184,92,64 · 160,76,52 |
| 모래·눈·점토 | 226,206,150 · 226,240,248 · 150,160,176 |
| 은빛자작 | 214,216,222 · 226,214,180 · 222,206,166 |
| 붉은단풍 | 110,58,44 · 176,92,64 |
| 광물 | 214,128,70(구리) · 222,196,180(철) · 60,120,230(청옥) |
| 빛 | 250,214,120 · 255,246,200 |
| 강조(UI와 같은 색) | 44,140,140 · 43,166,154 · 242,184,75 · 227,93,106 |
| 유리·밝은 색 | 200,236,240 · 232,241,239 |
| 어두운 바탕 | 18,41,46 |
| 양털·연보라 | 210,184,222 · 171,144,192 |

## 4. 공통 프롬프트 (복사해서 쓰기)

```
16x16 pixel art game tile, seamless, soft warm palette, medium contrast, no black outlines,
light from top-left, original design for a friendly voxel sandbox game for students,
do not imitate any existing game. Subject:
```

생물 시안은 다음을 앞에 붙입니다.

```
Friendly low-poly creature concept, built from a few rounded boxes, front and side view,
soft warm palette, original design, not based on any existing game character. Creature:
```

## 5. 생물 비율

- 키는 블록 0.4~1.4칸. 머리는 몸통의 절반 이하
- 박스 5~12개로 만들 수 있는 모양 (최종 모델은 `client/src/render/mobModels.ts`의 박스 조합)
- 뭉치양: 라일락색 구름 몸통, 뿔 없음 · 껑충토끼: 모래색, 접힌 긴 귀 하나 · 그림자 이끼괴물: 이끼 덩어리에 청록 눈빛 · 바위등딱지: 납작한 회색 돔과 구리 반점 · 반딧불 정령: 작은 등불 모양과 잎 날개

## 6. 파일 이름과 폴더

| 종류 | 폴더 | 이름 규칙 | 용량 |
|---|---|---|---|
| 블록 타일 | `assets/raw/tiles/` | `client/src/render/tiles.ts`의 타일 이름 (예: `moss_top.png`) | 아틀라스 전체 256KB 이하 |
| 생물 모델(선택) | `assets/raw/models/` | `fluff_sheep.glb` | 1개 50KB 이하 |
| 효과음 | `assets/raw/sounds/` | `break.ogg`, `place.ogg`, `step.ogg`, `hurt.ogg`, `craft.ogg`, `pop.ogg` | 1개 30KB 이하 (OGG/Opus 64kbps) |

타일이 하나도 없으면 게임은 코드로 그린 기본 텍스처를 씁니다. 효과음 파일이 없으면 코드로 합성한 소리를 씁니다.

## 7. 검수 체크리스트 (설계 12.2)

- [ ] 원작 게임의 텍스처·생물·아이템·UI와 닮지 않았다 (나란히 놓고 비교)
- [ ] 팔레트 안의 색이다
- [ ] 타일 경계가 자연스럽게 이어진다
- [ ] 학생에게 부적절한 표현이 없다
- [ ] 생성 서비스 약관상 게임에 써도 되는 결과물이다
- [ ] 용량 기준을 지킨다

## 8. 반영 순서

1. 검수를 통과한 파일을 `assets/raw/` 아래 알맞은 폴더에 넣습니다.
2. `assets/CREDITS.md` 표에 파일마다 한 줄을 추가합니다.
3. `npm run build-atlas` → `client/public/assets/atlas.png`, `atlas.json` 생성
4. `npm run check-assets` → 문제가 없으면 `assets OK`. CI에서도 같은 검사를 하고, 문제가 있으면 배포가 멈춥니다.
