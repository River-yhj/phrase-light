import { useCallback, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { imageSrc, listNotes } from '../api'
import { Empty, ErrorMessage, Loading } from '../components/Status'
import { formatDate } from '../format'
import { useAsync } from '../useAsync'

/**
 * 내 분석 노트 목록(/notes) — 최근 수정순, 제목 검색.
 * 검색어는 URL(?q=)에 담아 노트 상세에 갔다가 뒤로 와도 유지한다 (홈의 단어 검색과 같은 방식).
 */
export default function NotesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const q = searchParams.get('q')?.trim() ?? ''
  const load = useCallback((signal: AbortSignal) => listNotes(q, signal), [q])
  const state = useAsync(load)

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">내 분석 노트</h1>
        <Link to="/notes/new" className="button">
          새 노트
        </Link>
      </div>

      <TitleSearch key={q} initial={q} onSearch={(next) => setSearchParams(next ? { q: next } : {})} />

      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <ErrorMessage error={state.error} />}
      {state.status === 'success' &&
        (state.data.length === 0 ? (
          q ? (
            <Empty>'{q}' 제목의 노트가 없습니다.</Empty>
          ) : (
            <Empty>
              아직 노트가 없습니다. <Link to="/analyze">문장 분석</Link>에서 글을 분석한 뒤 노트로 저장해 보세요.
            </Empty>
          )
        ) : (
          <ul className="note-list">
            {state.data.map((note) => (
              <li key={note.id}>
                <Link to={`/notes/${note.id}`} className="note-card">
                  {note.sourceImageUrl && (
                    <img className="note-card__thumb" src={imageSrc(note.sourceImageUrl)} alt="" loading="lazy" />
                  )}
                  <span className="note-card__body">
                    <span className="note-card__title">{note.title}</span>
                    <span className="note-card__preview">{note.preview}</span>
                    <span className="note-card__meta">
                      찾은 표현 {note.matchCount}개 · {formatDate(note.updatedAt)} 수정
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </section>
  )
}

function TitleSearch({ initial, onSearch }: { initial: string; onSearch: (q: string) => void }) {
  const [input, setInput] = useState(initial)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSearch(input.trim())
  }

  return (
    <form className="search" role="search" onSubmit={handleSubmit}>
      <label htmlFor="note-search" className="visually-hidden">
        노트 제목 검색
      </label>
      <input
        id="note-search"
        type="search"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="노트 제목으로 검색"
        autoComplete="off"
      />
      <button type="submit">검색</button>
    </form>
  )
}
