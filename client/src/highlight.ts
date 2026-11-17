/**
 * 원문 + 위치 목록(start, end)을 "일반 텍스트 / 표시할 구간" 조각으로 나눈다.
 * 문장 분석 결과, 분석 노트 원문, 내 노트 속 용례가 모두 이 함수 하나로 하이라이트한다.
 *
 * 위치는 백엔드와 같은 JS 문자열 인덱스(UTF-16)라 그대로 slice하면 된다.
 * 어떤 위치 목록이 들어와도 조각을 이어 붙이면 항상 원문과 같다 — 글자가 사라지거나 두 번 나오지 않는다.
 * 그래서 잘못된 위치(정수가 아님, 길이 0, 원문 밖, 앞 구간과 겹침)는 하이라이트하지 않고 건너뛴다.
 */

export type TextRange = { start: number; end: number }

export type Segment<R extends TextRange> = {
  text: string
  /** null이면 일반 텍스트 */
  range: R | null
}

export function splitByRanges<R extends TextRange>(text: string, ranges: readonly R[]): Segment<R>[] {
  // 시작 위치 순, 같은 위치면 긴 구간 먼저 (짧은 쪽은 겹침으로 건너뛰게 됨)
  const sorted = [...ranges].sort((a, b) => a.start - b.start || b.end - a.end)

  const segments: Segment<R>[] = []
  let cursor = 0
  for (const range of sorted) {
    const { start, end } = range
    const valid =
      Number.isInteger(start) && Number.isInteger(end) && start >= cursor && end > start && end <= text.length
    if (!valid) continue

    if (start > cursor) segments.push({ text: text.slice(cursor, start), range: null })
    segments.push({ text: text.slice(start, end), range })
    cursor = end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), range: null })

  return segments
}
