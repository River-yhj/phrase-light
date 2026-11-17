import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { MAX_ANALYZE_TEXT_LENGTH, analyzeText, type AnalyzeMatch } from '../api'
import HighlightedText from '../components/HighlightedText'
import { Empty, ErrorMessage, Loading } from '../components/Status'
import { useAsync } from '../useAsync'
import { CC_BY_SA_URL, wiktionaryUrl } from '../wiktionary'

/**
 * 문장 분석(/analyze) — 붙여넣은 영어 글에서 사전에 등록된 단어·숙어를 찾아 하이라이트한다 (로그인 불필요).
 *
 * - 결과는 항상 "분석한 글" 기준으로 그린다. 분석 뒤에 입력창을 고쳐도 위치가 어긋나지 않는다.
 * - 요청은 useAsync가 맡는다 — 분석을 다시 누르면 이전 요청을 취소해서 늦게 온 옛 결과가 화면을 덮지 않는다.
 * - 입력한 글과 마지막으로 분석한 글을 sessionStorage에 둬서, 단어 상세에 갔다가 뒤로 와도 결과가 다시 보인다.
 */

const STORAGE_KEY = 'phraselight:analyze'

const SAMPLE_TEXT = `Speak of the devil — Mina walked in just as we were talking about her. She had been burning the midnight oil all week, and she looked a bit under the weather.
Still, she broke the ice with a joke, and the meeting stopped getting out of hand. Even her boss, who rarely sees eye to eye with anyone, said her plan hit the nail on the head.
"Don't cry over spilt milk," she told us later. "Next time we'll go the extra mile."`

type Saved = { input: string; analyzedText: string | null }

/** 저장된 값이 없거나, 모양이 다르거나, 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)이면 빈 상태로 시작한다 */
function readSaved(): Saved {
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

function writeSaved(saved: Saved): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
  } catch {
    // 저장하지 못해도 화면은 그대로 동작한다 (뒤로 가기 때 결과가 복원되지 않을 뿐)
  }
}

/** 서버와 같은 기준(앞뒤 공백 제거 후 코드 포인트 수)으로 센다 */
function countChars(text: string): number {
  return [...text.trim()].length
}

/** 분석 요청 한 번. id로 같은 글을 다시 분석해도 새 요청으로 구분한다 */
type AnalyzeRequest = { id: number; text: string }

export default function AnalyzePage() {
  const [initial] = useState(readSaved)
  const [input, setInput] = useState(initial.input)
  const [formError, setFormError] = useState<string | null>(null)
  const [request, setRequest] = useState<AnalyzeRequest | null>(() =>
    initial.analyzedText ? { id: 0, text: initial.analyzedText } : null,
  )

  const load = useCallback(
    (signal: AbortSignal) => (request ? analyzeText(request.text, signal) : Promise.resolve(null)),
    [request],
  )
  const state = useAsync(load)

  const length = countChars(input)
  const tooLong = length > MAX_ANALYZE_TEXT_LENGTH

  function changeInput(value: string) {
    setInput(value)
    setFormError(null)
    writeSaved({ input: value, analyzedText: request?.text ?? null })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = input.trim()
    if (!text) {
      setFormError('분석할 영어 글을 입력해 주세요.')
      return
    }
    if (tooLong) {
      setFormError(`글은 ${MAX_ANALYZE_TEXT_LENGTH.toLocaleString('en-US')}자 이하여야 합니다.`)
      return
    }
    setFormError(null)
    setRequest((previous) => ({ id: (previous?.id ?? 0) + 1, text }))
    writeSaved({ input, analyzedText: text })
  }

  const pending = request !== null && state.status === 'loading'
  const result = state.status === 'success' ? state.data : null
  const inputChanged = result !== null && input.trim() !== result.text

  return (
    <section className="analyze">
      <h1 className="page-title">문장 분석</h1>
      <p className="page-lead">
        영어 문장이나 문단을 붙여넣으면 사전에 등록된 단어와 숙어를 찾아 표시합니다. 활용형(kicked the bucket, broke the
        ice)도 같은 표현으로 찾습니다.
      </p>

      <form className="analyze-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="analyze-input" className="visually-hidden">
          분석할 영어 글
        </label>
        <textarea
          id="analyze-input"
          value={input}
          onChange={(event) => changeInput(event.target.value)}
          placeholder="예: He finally broke the ice at the meeting."
          rows={8}
          spellCheck={false}
          aria-invalid={formError !== null || tooLong}
          aria-describedby="analyze-count"
        />
        <div className="analyze-form__bar">
          <button type="button" className="button button--small button--ghost" onClick={() => changeInput(SAMPLE_TEXT)}>
            예시 글 넣기
          </button>
          <span id="analyze-count" className={`analyze-form__count${tooLong ? ' is-over' : ''}`}>
            {length.toLocaleString('en-US')} / {MAX_ANALYZE_TEXT_LENGTH.toLocaleString('en-US')}자
          </span>
          <button type="submit" className="button" disabled={pending}>
            {pending ? '분석 중…' : '분석'}
          </button>
        </div>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
      </form>

      {pending && <Loading label="분석 중…" />}
      {request !== null && state.status === 'error' && <ErrorMessage error={state.error} />}
      {result && (
        <>
          {inputChanged && (
            <p className="analyze__stale">입력한 글이 아래 결과와 달라졌습니다. 바뀐 글로 보려면 다시 분석하세요.</p>
          )}
          {/* key: 새로 분석하면 선택한 표현을 비운다 */}
          <AnalysisResult key={request?.id} text={result.text} matches={result.matches} />
        </>
      )}
    </section>
  )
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

function AnalysisResult({ text, matches }: { text: string; matches: AnalyzeMatch[] }) {
  // 선택한 표현 = matches 안의 순번
  const [selected, setSelected] = useState<number | null>(null)
  const ranges = matches.map((match, index) => ({ ...match, index }))
  const selectedMatch = selected === null ? null : (matches[selected] ?? null)
  const found = groupByWord(matches)

  return (
    <div className="analysis">
      <h2 className="section-title">
        분석 결과 {matches.length > 0 && <span className="analysis__count">찾은 표현 {found.length}개</span>}
      </h2>

      <div className="analysis__text">
        <HighlightedText
          text={text}
          ranges={ranges}
          renderMark={(segment, range) => (
            <button
              type="button"
              className={`phrase phrase--button${selected === range.index ? ' is-selected' : ''}`}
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
        <Empty>
          사전에 등록된 표현을 찾지 못했습니다. <Link to="/">단어 검색</Link>에서 새 표현을 등록하면 다음 분석부터
          찾을 수 있습니다.
        </Empty>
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
            {found.map(({ match, count }) => (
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
        </>
      )}
    </div>
  )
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
