import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { MAX_ANALYZE_TEXT_LENGTH, analyzeText } from '../api'
import AnalysisResult from '../components/AnalysisResult'
import { ErrorMessage, Loading } from '../components/Status'
import { useAsync } from '../useAsync'
import { readAnalyzeDraft as readSaved, writeAnalyzeDraft as writeSaved } from '../analyzeDraft'

/**
 * 문장 분석(/analyze) — 붙여넣은 영어 글에서 사전에 등록된 단어·숙어를 찾아 하이라이트한다 (로그인 불필요).
 *
 * - 결과는 항상 "분석한 글" 기준으로 그린다. 분석 뒤에 입력창을 고쳐도 위치가 어긋나지 않는다.
 * - 요청은 useAsync가 맡는다 — 분석을 다시 누르면 이전 요청을 취소해서 늦게 온 옛 결과가 화면을 덮지 않는다.
 * - 입력한 글과 마지막으로 분석한 글을 sessionStorage에 둬서(analyzeDraft.ts), 단어 상세에 갔다가 뒤로 와도 결과가 다시 보인다.
 */

const SAMPLE_TEXT = `Speak of the devil — Mina walked in just as we were talking about her. She had been burning the midnight oil all week, and she looked a bit under the weather.
Still, she broke the ice with a joke, and the meeting stopped getting out of hand. Even her boss, who rarely sees eye to eye with anyone, said her plan hit the nail on the head.
"Don't cry over spilt milk," she told us later. "Next time we'll go the extra mile."`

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
          <AnalysisResult
            key={request?.id}
            heading="분석 결과"
            text={result.text}
            matches={result.matches}
            empty={
              <>
                사전에 등록된 표현을 찾지 못했습니다. <Link to="/">단어 검색</Link>에서 새 표현을 등록하면 다음
                분석부터 찾을 수 있습니다.
              </>
            }
          />
          {/* 분석한 글(입력창이 아니라)로 노트 작성 화면을 채운다 (analyzeDraft.ts). 로그인하지 않았으면 로그인 후 그 화면으로 돌아온다 */}
          <p className="analyze__save">
            <Link to="/notes/new?from=analyze" className="button">
              이 글을 분석 노트로 저장
            </Link>
          </p>
        </>
      )}
    </section>
  )
}
