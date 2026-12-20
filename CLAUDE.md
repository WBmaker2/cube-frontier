# 큐브 프런티어: 작업 규칙

- **업데이트 내역 기록(관리자 요청, 상시 규칙)**: 게임에 바뀌는 것이 있는 PR마다 `admin/src/changelog.ts`의 `CHANGELOG` 맨 위에 항목을 하나 더해요. 날짜는 한국 시간(YYYY-MM-DD), 제목, PR 번호, 항목마다 종류('추가' | '개선' | '고침' | '운영')와 한국어 설명을 적어요. 관리자 페이지의 '업데이트 내역' 메뉴에 그대로 보여요. `admin/src/changelog.test.ts`가 날짜 순서와 형식을 검사해요.
- 판단 기록은 `docs/implementation-notes.md`에 절을 더해 남겨요.
- 원작 게임의 이름·텍스처·몹·UI·레시피를 따라 하지 않아요(독자 설계).
- 검사: `npm run typecheck`, `npx vitest run`, `npm run check-assets`, `npm run build`, `npx tsx tools/size-budget.ts client/dist`.
