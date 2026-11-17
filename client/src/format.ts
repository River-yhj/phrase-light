/** 날짜 표시 — "2026. 11. 16." */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ko-KR')
}

/** 서버와 같은 기준(앞뒤 공백 제거 후 코드 포인트 수)으로 글자 수를 센다 */
export function countChars(text: string): number {
  return [...text.trim()].length
}
