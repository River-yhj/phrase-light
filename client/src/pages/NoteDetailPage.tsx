import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, deleteNote, getNote, imageSrc, type NoteDetail } from '../api'
import AnalysisResult from '../components/AnalysisResult'
import { ErrorMessage, Loading } from '../components/Status'
import { formatDate } from '../format'
import { useAsync } from '../useAsync'

/**
 * 분석 노트 상세(/notes/:id) — 제목, 출처 사진, 원문(찾은 표현 하이라이트), 수정·삭제.
 * 남의 노트나 없는 노트는 서버가 똑같이 404를 준다 (존재 여부를 숨김).
 */
export default function NoteDetailPage() {
  const { id = '' } = useParams()
  const load = useCallback((signal: AbortSignal) => getNote(id, signal), [id])
  const state = useAsync(load)

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <ErrorMessage error={state.error} notFound="노트를 찾을 수 없습니다." />
  return <NoteView note={state.data} />
}

function NoteView({ note }: { note: NoteDetail }) {
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const edited = note.updatedAt !== note.createdAt

  async function handleDelete() {
    if (!window.confirm(`'${note.title}' 노트를 삭제할까요? 삭제하면 되돌릴 수 없습니다.`)) return
    setDeleting(true)
    setError(null)
    try {
      await deleteNote(note.id)
      // 삭제한 노트로 뒤로 가기 하지 않도록 기록을 바꾼다
      navigate('/notes', { replace: true })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '삭제하지 못했습니다. 다시 시도해 주세요.')
      setDeleting(false)
    }
  }

  return (
    <article className="note">
      <p className="note__back">
        <Link to="/notes">← 내 노트</Link>
      </p>
      <header className="note__head">
        <h1 className="page-title">{note.title}</h1>
        <p className="note__meta">
          {formatDate(note.createdAt)} 작성{edited && ` · ${formatDate(note.updatedAt)} 수정`}
        </p>
        <div className="note__actions">
          <Link to={`/notes/${note.id}/edit`} className="button button--small button--ghost">
            수정
          </Link>
          <button type="button" className="button button--small button--danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? '삭제 중…' : '삭제'}
          </button>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </header>

      {note.sourceImageUrl && (
        <figure className="note__image">
          <a href={imageSrc(note.sourceImageUrl)} target="_blank" rel="noreferrer">
            <img src={imageSrc(note.sourceImageUrl)} alt={`'${note.title}' 출처 사진`} />
          </a>
          <figcaption>출처 사진 (누르면 원본 크기로 열립니다)</figcaption>
        </figure>
      )}

      <AnalysisResult
        heading="원문"
        text={note.text}
        matches={note.matches}
        empty="이 노트에서 사전에 등록된 표현을 찾지 못했습니다."
      />
      {/* 찾은 표현은 저장할 때 계산해 둔다 (decision-log "분석 노트") */}
      <p className="note__hint">
        노트를 저장한 뒤 사전에 새로 등록된 표현은, 노트를 수정해 다시 저장하면 반영됩니다.
      </p>
    </article>
  )
}
