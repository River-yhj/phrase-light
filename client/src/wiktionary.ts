/**
 * Wiktionary 출처 표시용 주소. 뜻은 Wiktionary(CC BY-SA)에서 가져오므로,
 * 뜻을 보여주는 화면마다 해당 항목 링크와 라이선스 링크를 함께 표시한다 (decision-log "사전 API").
 */

export const CC_BY_SA_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

/** Wiktionary 문서 주소 — 백엔드가 사전을 조회할 때와 같은 규칙(공백 → _)으로 만든다 */
export function wiktionaryUrl(word: string): string {
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}`
}
