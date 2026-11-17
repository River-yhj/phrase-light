import type { ReactNode } from 'react'
import { splitByRanges, type TextRange } from '../highlight'

type Props<R extends TextRange> = {
  text: string
  ranges: readonly R[]
  /** 표시할 구간을 어떻게 그릴지. 없으면 <mark>로 감싼다 */
  renderMark?: (text: string, range: R) => ReactNode
}

/** 원문에서 ranges 위치만 강조해서 보여준다. 줄바꿈 유지 여부는 감싸는 쪽 CSS(white-space)가 정한다 */
export default function HighlightedText<R extends TextRange>({ text, ranges, renderMark }: Props<R>) {
  return (
    <>
      {splitByRanges(text, ranges).map((segment, index) =>
        segment.range === null ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <span key={index}>
            {renderMark ? renderMark(segment.text, segment.range) : <mark className="phrase">{segment.text}</mark>}
          </span>
        ),
      )}
    </>
  )
}
