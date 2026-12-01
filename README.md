# PhraseLight

영어 문장이나 문단을 붙여넣으면 그 안의 단어·숙어를 찾아 사전 뜻과 함께 보여 주는 **영어 표현 사전**입니다.
분석한 글은 출처 사진과 함께 개인 **분석 노트**로 저장할 수 있습니다.

> 2026-11-10에 MuthoRoot(유래 이야기 커뮤니티)에서 방향을 바꿨습니다. 자세한 이유는 `docs/decision-log.md`를 보세요.

## 핵심 기능

- 회원가입 / 로그인 (이메일+비밀번호, Google·Kakao 소셜 로그인)
- 단어·숙어 검색과 등록 — 뜻은 Wiktionary에서 품사별로 자동으로 가져와 고정
- **문장 분석기** — 글에서 등록된 표현을 찾는다. `kicked the bucket`, `lost his temper`처럼 형태가 바뀌어도 알아보고,
  겹치면 긴 숙어를 우선한다
- **분석 노트** — 분석한 글을 제목·출처 사진과 함께 저장. 작성자만 보고 수정·삭제할 수 있다
- **내 노트 속 용례** — 단어 상세에서 내 노트 중 그 표현이 나온 문장을 모아 보여 준다

## API

| 메서드 · 경로 | 설명 | 로그인 |
| --- | --- | --- |
| `POST /api/auth/register` · `login` · `logout`, `GET /api/auth/me` | 이메일 가입·로그인 | — |
| `GET /api/auth/google` · `kakao` | 소셜 로그인 | — |
| `GET /api/words?q=` | 단어 검색 (q 없으면 최근 등록순) | 불필요 |
| `POST /api/words` | 단어 등록 (find-or-create, 뜻 자동 조회) | 필요 |
| `GET /api/words/:id` | 단어 상세 + 내 노트 속 용례(`myExamples`) + 뜻 속 단어 링크(`definitionLinks`) | 불필요 (용례는 로그인 시) |
| `POST /api/analyze` | 글에서 등록된 표현 찾기 (`{ text }`, 최대 5,000자) | 불필요 |
| `GET /api/notes?q=` | 내 노트 목록 (제목 검색) | 필요 |
| `POST /api/notes` | 노트 작성 (multipart: `title`, `text`, 선택 `image`) | 필요 |
| `GET` · `PATCH` · `DELETE /api/notes/:id` | 노트 조회·수정·삭제 (남의 노트 조회 404, 수정·삭제 403) | 필요 |

## 기술 스택

Node.js 24 · TypeScript · Express 5 · Prisma + Supabase(PostgreSQL) · Passport(세션 로그인 + Google/Kakao OAuth) · bcrypt · multer · fetch/axios · cors

## 데이터 모델

- `User` 1:N `WordEntry` — 사용자가 사전에 단어를 등록
- `User` 1:N `Note` — 사용자가 분석 노트를 작성
- `Note` N:M `WordEntry` — `NoteMatch`로 연결 (노트의 어디에 어떤 형태로 나왔는지 함께 저장)

## 로컬 실행

저장소 루트에서 실행합니다. 서버 하나가 화면과 API를 함께 제공합니다. Node.js 24 이상이 필요합니다 (npm 11·12 확인).

```bash
cp .env.example .env   # DATABASE_URL, DIRECT_URL, SESSION_SECRET 채우기
npm install            # Prisma Client 생성까지 함께
npm run reset          # 주의: 연결된 DB의 모든 데이터를 지우고 migrations + 시드 실행
npm run dev            # http://localhost:4000 (화면 + API)
```

- 시드 테스트 계정: `usera@phraselight.test`, `userb@phraselight.test` (비밀번호 `pass1234`)
- API 확인: `npm run reset` 후 `requests.http`를 첫 요청부터 차례로 실행 (VS Code REST Client)

### 화면을 고칠 때

```bash
npm run install:web   # 처음 한 번
npm run dev:all       # 서버(4000) + 화면 개발 서버(5173, 저장하면 바로 반영)
npm run build:web     # client/ → public/ 빌드. 화면을 고쳤으면 public/도 함께 커밋
```

- 화면 소스는 `client/`(React + TypeScript), 빌드 결과는 `public/`입니다. Express가 `public/`을 같은 출처로 제공하므로 CORS 설정 없이 동작합니다.
- 개발 서버(5173)는 출처가 달라 `VITE_API_URL`로 직접 요청하고, 백엔드가 CORS로 `CLIENT_ORIGIN`을 허용합니다 (`strictPort`).

### 기본 사전 넣기 (`npm run seed`)

```bash
npm run seed   # 저장소 루트에서 — 백엔드 .env의 DB에 기본 사전을 넣는다
```

- 자주 쓰는 영어 단어와 숙어 1만 개, 테스트 사용자 2명, 분석 노트 3개를 넣습니다. 뜻은 Wiktionary(CC BY-SA)에서 받아 `prisma/seed-dictionary.json`에 고정해서 시드 때 외부 API를 부르지 않습니다.
- 이미 있는 데이터는 건너뜁니다. 여러 번 실행해도 중복되지 않고, 아무것도 지우지 않습니다.

### 테스트

```bash
npm test       # 문장 분석기 단위 테스트 (DB 불필요)
```

## 폴더 구조

```
src/
  routes/        API 라우트
  controllers/   라우트 핸들러 로직 (요청 해석·검증·응답)
  stores/        데이터 접근 — 모델마다 하나 (user, wordEntry, note, noteMatch)
  middlewares/   인증 체크, 소유권 검증, multer 설정
  lib/           공용 로직 (analyzer: 문장 분석기, dictionary: Wiktionary, storage: 이미지 저장 등)
  index.ts       엔트리포인트
prisma/
  schema.prisma
public/          화면 빌드 결과 (npm run build:web, 직접 고치지 않음)
uploads/         이미지 업로드 저장 위치 (git에는 포함 안 됨)
client/          프론트엔드 (Vite + React + TypeScript, react-router, 순수 CSS)
  src/api.ts     API 호출과 응답 타입
  src/pages/     페이지 (홈 검색, 단어 상세)
```
