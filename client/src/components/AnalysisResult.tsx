import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { AnalyzeMatch } from '../api'
import { CC_BY_SA_URL, wiktionaryUrl } from '../wiktionary'
import HighlightedText from './HighlightedText'
import { Empty } from './Status'

/**
 * 원문 + 찾은 표현 — 문장 분석 결과와 분석 노트 상세가 함께 쓴다.
 * 하이라이트를 누르면 첫 뜻을 보여주고, 아래에 찾은 표현 목록(같은 단어는 한 번)을 둔다.
 * start/end는 반드시 text 기준이어야 한다 (서버가 돌려준 글을 그대로 넘길 것).
 * 새 결과를 보여줄 때는 호출한 쪽에서 key를 바꿔 선택 상태를 비운다.
 */
export default function AnalysisResult({
  heading,
  text,
  matches,
  empty,
}: {
  heading: string
  text: string
  matches: AnalyzeMatch[]
  /** 찾은 표현이 하나도 없을 때 보여줄 안내 */
  empty: ReactNode
}) {
  // 선택한 표현 = matches 안의 순번
  const [selected, setSelected] = useState<number | null>(null)
  const ranges = matches.map((match, index) => ({ ...match, index }))
  const selectedMatch = selected === null ? null : (matches[selected] ?? null)
  const [showAll, setShowAll] = useState(false)
  // 숙어를 먼저 보여주고, 긴 글에서 단어 목록이 화면을 다 차지하지 않게 처음에는 일부만 보여준다
  const found = groupByWord(matches).sort((a, b) => Number(isIdiom(b.match.word)) - Number(isIdiom(a.match.word)))
  const visible = showAll ? found : found.slice(0, FOUND_PREVIEW)

  return (
    <div className="analysis">
      <h2 className="section-title">
        {heading} {matches.length > 0 && <span className="analysis__count">찾은 표현 {found.length}개</span>}
      </h2>

      <div className="analysis__text">
        <HighlightedText
          text={text}
          ranges={ranges}
          renderMark={(segment, range) => (
            <button
              type="button"
              className={`phrase phrase--button ${isIdiom(range.word) ? 'phrase--idiom' : 'phrase--word'}${selected === range.index ? ' is-selected' : ''}`}
              aria-pressed={selected === range.index}
              title={range.word}
              onClick={() => setSelected(selected === range.index ? null : range.index)}
            >
              {segment}
            </button>
          )}
        />
      </div>

      {matches.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <>
          <div aria-live="polite">
            {selectedMatch ? (
              <MatchDetail match={selectedMatch} />
            ) : (
              <p className="analysis__hint">하이라이트된 표현을 누르면 뜻을 볼 수 있습니다.</p>
            )}
          </div>

          <h2 className="section-title">찾은 표현</h2>
          <ul className="found-list">
            {visible.map(({ match, count }) => (
              <li key={match.wordId}>
                <Link to={`/words/${match.wordId}`} className="word-card">
                  <span className="word-card__word">
                    {match.word}
                    {count > 1 && <span className="found-list__count"> ×{count}</span>}
                  </span>
                  <span className="word-card__preview">
                    {match.definition?.text ?? '사전에서 찾을 수 없는 표현입니다'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {found.length > FOUND_PREVIEW && (
            <button type="button" className="button button--small button--ghost found-list__more" onClick={() => setShowAll(!showAll)}>
              {showAll ? '접기' : `나머지 ${found.length - FOUND_PREVIEW}개 더 보기`}
            </button>
          )}
        </>
      )}
    </div>
  )
}

/** 찾은 표현 목록에서 처음에 보여줄 개수 */
const FOUND_PREVIEW = 20

/** 표제어가 두 단어 이상이면 숙어로 보고 더 진하게 표시한다 (wild-goose chase, kick the bucket) */
function isIdiom(word: string): boolean {
  return /[\s-]/.test(word)
}

/** 같은 표현을 한 번만 보여주기 위한 묶음 — 처음 나온 순서 유지 */
type FoundWord = { match: AnalyzeMatch; count: number }

function groupByWord(matches: AnalyzeMatch[]): FoundWord[] {
  const groups = new Map<string, FoundWord>()
  for (const match of matches) {
    const group = groups.get(match.wordId)
    if (group) group.count += 1
    else groups.set(match.wordId, { match, count: 1 })
  }
  return [...groups.values()]
}

/** 선택한 표현의 첫 뜻 + 상세 링크 + 출처 */
function MatchDetail({ match }: { match: AnalyzeMatch }) {
  const sameForm = match.matchedText.toLowerCase() === match.word
  return (
    <div className="match-detail">
      <p className="match-detail__word">
        {match.word}
        {!sameForm && <span className="match-detail__form">원문: {match.matchedText}</span>}
      </p>
      {match.definition ? (
        <p className="match-detail__definition">
          <span className="pos__name">{match.definition.partOfSpeech}</span> {match.definition.text}
        </p>
      ) : (
        <p className="entry__missing">사전에서 찾을 수 없는 표현입니다</p>
      )}
      <p className="match-detail__links">
        <Link to={`/words/${match.wordId}`}>뜻 전체 보기 →</Link>
        {match.definition && (
          <span className="entry__source">
            출처:{' '}
            <a href={wiktionaryUrl(match.word)} target="_blank" rel="noreferrer">
              Wiktionary
            </a>{' '}
            (
            <a href={CC_BY_SA_URL} target="_blank" rel="noreferrer license">
              CC BY-SA
            </a>
            )
          </span>
        )}
      </p>
    </div>
  )
}
