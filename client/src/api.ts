/**
 * 백엔드 API 호출과 응답 타입을 이 파일 한 곳에 모은다.
 * Vite 프록시 없이 VITE_API_URL(백엔드 주소)로 직접 요청한다 — 백엔드의 CORS 설정이 이 출처를 허용한다.
 */

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

if (!API_URL) {
  console.warn('[api] VITE_API_URL이 설정되지 않았습니다. client/.env.example을 참고해 client/.env를 만들어 주세요.')
}

// ---------- 응답 타입 (백엔드 Prisma 모델 기준) ----------

/** 다른 사용자에게 공개되는 작성자 정보 — 백엔드가 id·name만 내려준다 */
export type Author = {
  id: string
  name: string | null
}

/** WordEntry.definitions의 항목. 사전 순서 유지, 품사별 최대 3개 */
export type Definition = {
  partOfSpeech: string
  text: string
}

/** GET /api/words?q= 목록의 항목 */
export type WordSummary = {
  id: string
  word: string
  /** null = 사전에서 아직 못 가져옴 (사전에 없는 표현일 수 있음) */
  definitions: Definition[] | null
  createdAt: string
}

/** 내 분석 노트에서 이 단어가 나온 문장. start/end는 sentence 안의 위치다 (앞뒤를 줄였으면 "…" 포함 기준) */
export type MyExample = {
  noteId: string
  noteTitle: string
  sentence: string
  start: number
  end: number
}

/** GET /api/words/:id */
export type WordDetail = {
  id: string
  word: string
  definitions: Definition[] | null
  createdAt: string
  userId: string
  user: Author
  /** 로그인 사용자의 노트 속 용례 (최근 수정한 노트부터 최대 20개). 비로그인이면 빈 배열 */
  myExamples: MyExample[]
}

/** 로그인한 본인 정보 (GET /api/auth/me, 로그인·가입 응답). 비밀번호 해시는 백엔드가 빼고 준다 */
export type AuthUser = {
  id: string
  email: string | null
  name: string | null
  provider: string | null
  providerId: string | null
  createdAt: string
}

/** POST /api/words 응답의 단어 — find-or-create라 created로 새로 만들었는지 알려준다 */
export type CreatedWord = {
  id: string
  word: string
  definitions: Definition[] | null
  createdAt: string
  userId: string
}

// ---------- 공통 요청 함수 ----------

/** HTTP 에러(4xx·5xx)와 네트워크 에러를 구분할 수 있게 status를 함께 담는다 (네트워크 에러는 0) */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function readMessage(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null
  const message = (body as { message?: unknown }).message
  return typeof message === 'string' ? message : null
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      // 세션 쿠키(connect.sid)를 주고받기 위해 모든 요청에 포함한다.
      // 백엔드 CORS가 credentials: true + 정확한 origin을 설정해 둬서 이 조합이 허용된다.
      // localhost:5173과 localhost:4000은 포트만 다른 같은 사이트라 SameSite=Lax 쿠키도 실린다.
      credentials: 'include',
      headers: { Accept: 'application/json', ...init.headers },
    })
  } catch (error) {
    // 요청 취소는 에러로 바꾸지 않고 그대로 던져서 호출한 쪽이 무시할 수 있게 한다
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    // CORS 차단도 브라우저에서는 이 경로(TypeError: Failed to fetch)로 들어온다
    throw new ApiError(0, '서버에 연결할 수 없습니다. 백엔드가 켜져 있는지 확인해 주세요.')
  }

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, readMessage(body) ?? `요청에 실패했습니다 (HTTP ${response.status})`)
  }
  return body as T
}

/** JSON 본문을 보내는 POST 요청 옵션 */
function postJson(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
}

// ---------- 엔드포인트: 인증 ----------

/** 현재 로그인한 사용자. 로그인하지 않았으면(401) 에러가 아니라 null */
export async function getMe(signal?: AbortSignal): Promise<AuthUser | null> {
  try {
    const data = await request<{ user: AuthUser }>('/api/auth/me', { signal })
    return data.user
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/api/auth/login', postJson({ email, password }))
  return data.user
}

/** 가입과 동시에 세션이 발급된다 (백엔드가 가입 직후 로그인 처리) */
export async function register(email: string, password: string, name: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/api/auth/register', postJson({ email, password, name: name || undefined }))
  return data.user
}

export async function logout(): Promise<void> {
  await request<{ ok: true }>('/api/auth/logout', { method: 'POST' })
}

export type OAuthProvider = 'google' | 'kakao'

/** 소셜 로그인은 fetch가 아니라 페이지 이동이다 — 백엔드가 제공자 로그인 화면으로 보내고,
 * 끝나면 OAUTH_SUCCESS_REDIRECT(프론트 주소)로 돌려보낸다 */
export function oauthLoginUrl(provider: OAuthProvider): string {
  return `${API_URL}/api/auth/${provider}`
}

// ---------- 엔드포인트: 단어 ----------

/** 단어 검색. q가 비어 있으면 최근 등록된 단어를 돌려준다 (최대 20개) */
export async function searchWords(q: string, signal?: AbortSignal): Promise<WordSummary[]> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
  const data = await request<{ words: WordSummary[] }>(`/api/words${query}`, { signal })
  return data.words
}

/** 단어 등록 (로그인 필요). 이미 있으면 기존 단어를 created: false로 돌려준다.
 * 새 단어면 백엔드가 사전에서 뜻을 가져오느라 최대 5초쯤 걸릴 수 있다 */
export async function createWord(word: string): Promise<{ word: CreatedWord; created: boolean }> {
  return request<{ word: CreatedWord; created: boolean }>('/api/words', postJson({ word }))
}

export async function getWord(id: string, signal?: AbortSignal): Promise<WordDetail> {
  const data = await request<{ word: WordDetail }>(`/api/words/${encodeURIComponent(id)}`, { signal })
  return data.word
}

// ---------- 엔드포인트: 문장 분석 ----------

/** 한 번에 분석할 수 있는 글의 최대 길이 (문자 = 코드 포인트 기준, 백엔드 MAX_ANALYZE_TEXT_LENGTH와 같다) */
export const MAX_ANALYZE_TEXT_LENGTH = 5_000

/** POST /api/analyze 결과의 항목. start/end는 보낸 글 기준 위치(JS 문자열 인덱스) */
export type AnalyzeMatch = {
  wordId: string
  /** 사전 표제어 (예: "kick the bucket") */
  word: string
  /** 원문에 실제로 쓰인 형태 (예: "kicked the bucket") */
  matchedText: string
  start: number
  end: number
  /** 첫 뜻. 사전에서 못 가져온 단어면 null */
  definition: Definition | null
}

/**
 * 글 속에서 사전에 등록된 단어·숙어를 찾는다 (로그인 불필요).
 * 백엔드는 앞뒤 공백을 지운 글 기준으로 위치를 계산하므로, 위치가 어긋나지 않게 여기서 먼저 trim해서 보낸다.
 * 호출한 쪽은 반드시 돌려받은 text(보낸 글)에 위치를 적용해야 한다.
 */
export async function analyzeText(text: string, signal?: AbortSignal): Promise<{ text: string; matches: AnalyzeMatch[] }> {
  const sent = text.trim()
  const data = await request<{ matches: AnalyzeMatch[] }>('/api/analyze', { ...postJson({ text: sent }), signal })
  return { text: sent, matches: data.matches }
}

/** DB에 저장된 이미지 상대경로("/uploads/...")를 브라우저가 불러올 수 있는 백엔드 절대 주소로 바꾼다 */
export function imageSrc(imageUrl: string): string {
  return `${API_URL}${imageUrl}`
}
