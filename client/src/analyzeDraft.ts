/**
 * 문장 분석 화면의 입력과 마지막으로 분석한 글 — sessionStorage(탭을 닫으면 사라짐)에 둔다.
 * - 문장 분석 화면: 단어 상세에 갔다가 뒤로 와도 결과를 다시 보여준다.
 * - 노트 작성 화면(/notes/new?from=analyze): 분석한 글을 원문으로 채운다.
 *   router state가 아니라 이 저장소를 쓰는 이유: 로그인하지 않은 사람은 로그인 페이지를 거쳐 오는데,
 *   그때 ?next= 주소는 유지되지만 router state는 사라진다.
 * 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)이면 빈 값으로 동작한다.
 */

const STORAGE_KEY = 'phraselight:analyze'

export type AnalyzeDraft = { input: string; analyzedText: string | null }

export function readAnalyzeDraft(): AnalyzeDraft {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof parsed === 'object' && parsed !== null) {
      const { input, analyzedText } = parsed as Record<string, unknown>
      if (typeof input === 'string') {
        return { input, analyzedText: typeof analyzedText === 'string' && analyzedText ? analyzedText : null }
      }
    }
  } catch {
    // 무시하고 빈 상태로 시작
  }
  return { input: '', analyzedText: null }
}

export function writeAnalyzeDraft(draft: AnalyzeDraft): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // 저장하지 못해도 화면은 그대로 동작한다
  }
}
