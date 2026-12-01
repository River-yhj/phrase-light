# PhraseLight

@docs/decision-log.md

## 컨벤션

- TypeScript strict 모드 유지, `any` 사용 금지
- 소유권 검증(요청자 == 리소스 소유자)은 수정·삭제 라우터에서 절대 생략하지 않는다
- Prisma는 반드시 `src/lib/prisma.ts`의 싱글턴 인스턴스를 사용한다 (`new PrismaClient()` 직접 생성 금지)
- 라우팅(`src/routes`) → 요청 처리(`src/controllers`) → 데이터 접근(`src/stores`)을 분리한다. Prisma 질의는 모델별 store에만 두고, store는 HTTP(상태 코드·응답)를 모른다
- 커밋 메시지는 Conventional Commits 형식 사용 (`feat:`, `fix:`, `chore:` ...)
- `CLAUDE.md`, `docs/`, `.env.example`은 작업 중 변경이 생기면 매번 그 작업 커밋에 함께 포함한다

## 자주 실수하는 지점

- Express 5부터 비동기 핸들러의 에러가 자동으로 에러 미들웨어까지 전달된다 — 매번 try/catch로 감쌀 필요 없음
- multer 업로드 저장 경로는 `uploads/`이며 `.gitignore`에 의해 git에는 포함되지 않는다
- 분석 노트는 작성자만 볼 수 있다. 남의 노트 조회는 404(`requireNoteReader`), 수정·삭제는 403(`requireNoteOwner`)으로 응답한다 (기말 평가 시나리오 11번)
- `requests.http`는 `npm run reset` 직후의 시드 id·계정 기준이다. API나 시드를 바꾸면 함께 고치고 전체 실행해 상태 코드를 확인한다
- 화면(`client/`)을 고치면 `npm run build:web`을 돌려 `public/`도 같은 커밋에 넣는다. `public/`은 직접 고치지 않는다
- npm 12는 `package.json`의 `allowScripts`에 없는 설치 스크립트를 막는다. 설치 스크립트가 있는 패키지를 추가·업그레이드하면 `npm install-scripts ls`로 확인한다
- `npm run reset`은 연결된 DB의 모든 데이터를 지운다. 실행 전에 `.env`가 어느 DB를 가리키는지 확인한다
- 문장 분석 규칙은 `src/lib/analyzer.ts`에만 둔다. 규칙을 바꾸면 `src/lib/analyzer.test.ts`도 함께 고치고 `npm test`를 돌린다
- 세션 기반 로그인과 Google/Kakao OAuth가 공존하므로, 인증 미들웨어는 `req.isAuthenticated()` 기준으로 통일한다
