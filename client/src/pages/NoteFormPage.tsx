import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  ApiError,
  IMAGE_TYPES,
  MAX_ANALYZE_TEXT_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_NOTE_TITLE_LENGTH,
  createNote,
  getNote,
  imageSrc,
  updateNote,
  type ImageChange,
  type NoteDetail,
} from '../api'
import { readAnalyzeDraft } from '../analyzeDraft'
import { ErrorMessage, Loading } from '../components/Status'
import { countChars } from '../format'
import { useAsync } from '../useAsync'

/**
 * 분석 노트 등록(/notes/new)·수정(/notes/:id/edit) — 같은 폼을 쓴다.
 * 저장하면 서버가 원문을 분석해 찾은 표현까지 만들어 돌려주고, 그 노트의 상세로 이동한다.
 */

type NoteFields = { title: string; text: string; image: ImageChange }

/** /notes/new — ?from=analyze면 문장 분석 화면에서 마지막으로 분석한 글로 원문을 채운다 */
export function NewNotePage() {
  const [searchParams] = useSearchParams()
  const [initialText] = useState(() =>
    searchParams.get('from') === 'analyze' ? (readAnalyzeDraft().analyzedText ?? '') : '',
  )

  return (
    <section>
      <h1 className="page-title">새 분석 노트</h1>
      <p className="page-lead">영어 글을 저장하면 그 안의 단어와 숙어를 찾아 함께 저장합니다.</p>
      <NoteForm
        initialTitle=""
        initialText={initialText}
        currentImageUrl={null}
        submitLabel="저장"
        cancelTo="/notes"
        save={createNote}
      />
    </section>
  )
}

/** /notes/:id/edit — 지금 노트를 불러와 폼을 채운다 (남의 노트는 404) */
export function EditNotePage() {
  const { id = '' } = useParams()
  const load = useCallback((signal: AbortSignal) => getNote(id, signal), [id])
  const state = useAsync(load)
  const save = useCallback((fields: NoteFields) => updateNote(id, fields), [id])

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <ErrorMessage error={state.error} notFound="노트를 찾을 수 없습니다." />

  const note = state.data
  return (
    <section>
      <h1 className="page-title">노트 수정</h1>
      <NoteForm
        key={note.id}
        initialTitle={note.title}
        initialText={note.text}
        currentImageUrl={note.sourceImageUrl}
        submitLabel="수정 저장"
        cancelTo={`/notes/${note.id}`}
        save={save}
      />
    </section>
  )
}

/** 보내기 전에 먼저 거른다 — 서버(readText)와 같은 규칙, 같은 기준(코드 포인트)으로 센다 */
function validate(title: string, text: string): string | null {
  if (!title.trim()) return '제목을 입력해 주세요.'
  if (countChars(title) > MAX_NOTE_TITLE_LENGTH) return `제목은 ${MAX_NOTE_TITLE_LENGTH}자 이하여야 합니다.`
  if (!text.trim()) return '영어 글을 입력해 주세요.'
  if (countChars(text) > MAX_ANALYZE_TEXT_LENGTH) {
    return `영어 글은 ${MAX_ANALYZE_TEXT_LENGTH.toLocaleString('en-US')}자 이하여야 합니다.`
  }
  return null
}

function NoteForm({
  initialTitle,
  initialText,
  currentImageUrl,
  submitLabel,
  cancelTo,
  save,
}: {
  initialTitle: string
  initialText: string
  /** 수정할 때 지금 붙어 있는 출처 사진. 새 노트면 null */
  currentImageUrl: string | null
  submitLabel: string
  cancelTo: string
  save: (fields: NoteFields) => Promise<NoteDetail>
}) {
  const navigate = useNavigate()
  const [title, setTitle] = useState(initialTitle)
  const [text, setText] = useState(initialText)
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' })
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const titleLength = countChars(title)
  const textLength = countChars(text)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const invalid = validate(title, text)
    if (invalid) {
      setError(invalid)
      return
    }
    setPending(true)
    setError(null)
    try {
      const note = await save({ title: title.trim(), text: text.trim(), image })
      // 폼으로 뒤로 가기 하지 않도록 기록을 바꾼다
      navigate(`/notes/${note.id}`, { replace: true })
    } catch (caught) {
      // 401(세션 만료)은 api.ts가 로그인 상태를 비워 RequireLogin이 로그인 페이지로 보낸다
      setError(caught instanceof ApiError ? caught.message : '저장하지 못했습니다. 다시 시도해 주세요.')
      setPending(false)
    }
  }

  return (
    <form className="note-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="note-title">제목</label>
        <input
          id="note-title"
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="예: 영어 원서 2장, 뉴스 기사 스크랩"
          autoComplete="off"
          aria-describedby="note-title-count"
        />
        <span id="note-title-count" className={`field__count${titleLength > MAX_NOTE_TITLE_LENGTH ? ' is-over' : ''}`}>
          {titleLength} / {MAX_NOTE_TITLE_LENGTH}자
        </span>
      </div>

      <div className="field">
        <label htmlFor="note-text">영어 글</label>
        <textarea
          id="note-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={10}
          spellCheck={false}
          placeholder="분석할 영어 문장이나 문단"
          aria-describedby="note-text-count"
        />
        <span id="note-text-count" className={`field__count${textLength > MAX_ANALYZE_TEXT_LENGTH ? ' is-over' : ''}`}>
          {textLength.toLocaleString('en-US')} / {MAX_ANALYZE_TEXT_LENGTH.toLocaleString('en-US')}자
        </span>
      </div>

      <ImageField currentImageUrl={currentImageUrl} image={image} onChange={setImage} onError={setError} />

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="note-form__actions">
        <Link to={cancelTo} className="button button--ghost">
          취소
        </Link>
        <button type="submit" className="button" disabled={pending}>
          {pending ? '저장 중… 표현을 찾고 있어요' : submitLabel}
        </button>
      </div>
    </form>
  )
}

/**
 * 출처 사진 — 고르기 / 바꾸기 / 빼기 / 되돌리기.
 * 형식·크기는 여기서 먼저 걸러 바로 알려주고, 실제 판별(파일 시그니처)은 서버가 다시 한다.
 */
function ImageField({
  currentImageUrl,
  image,
  onChange,
  onError,
}: {
  currentImageUrl: string | null
  image: ImageChange
  onChange: (image: ImageChange) => void
  onError: (message: string | null) => void
}) {
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // 같은 파일을 다시 골라도 change가 일어나도록 비운다
    event.target.value = ''
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) {
      onError('사진은 jpeg, png, webp, gif만 올릴 수 있습니다.')
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError(`사진은 ${MAX_IMAGE_BYTES / 1024 / 1024}MB 이하만 올릴 수 있습니다.`)
      return
    }
    onError(null)
    onChange({ kind: 'replace', file })
  }

  const showingCurrent = image.kind === 'keep' && currentImageUrl !== null
  const hasImage = image.kind === 'replace' || showingCurrent

  return (
    <div className="field">
      <span className="field__label" id="note-image-label">
        출처 사진 <span className="field__optional">(선택 · 교재 페이지, 기사 캡처 등 · 5MB 이하)</span>
      </span>

      {image.kind === 'replace' && <FilePreview file={image.file} />}
      {showingCurrent && <img className="image-preview" src={imageSrc(currentImageUrl)} alt="지금 출처 사진" />}
      {image.kind === 'remove' && <p className="field__note">저장하면 출처 사진이 빠집니다.</p>}

      <div className="image-field__actions">
        <label className="button button--small button--ghost">
          {hasImage ? '다른 사진으로 바꾸기' : '사진 고르기'}
          <input
            type="file"
            accept={IMAGE_TYPES.join(',')}
            onChange={handleFile}
            className="visually-hidden"
            aria-labelledby="note-image-label"
          />
        </label>
        {image.kind === 'replace' && (
          <button type="button" className="button button--small button--ghost" onClick={() => onChange({ kind: 'keep' })}>
            {currentImageUrl ? '원래 사진으로' : '선택 취소'}
          </button>
        )}
        {showingCurrent && (
          <button type="button" className="button button--small button--ghost" onClick={() => onChange({ kind: 'remove' })}>
            사진 빼기
          </button>
        )}
        {image.kind === 'remove' && (
          <button type="button" className="button button--small button--ghost" onClick={() => onChange({ kind: 'keep' })}>
            되돌리기
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * 고른 파일 미리보기. 미리보기 주소(blob:)는 같은 이펙트 안에서 만들고 정리 때 해제한다 —
 * 파일이 바뀌거나 화면을 떠나면 메모리를 돌려주고, StrictMode의 두 번 마운트에서도 깨지지 않는다.
 */
function FilePreview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={ref} className="image-preview" alt="새로 고른 출처 사진 미리보기" />
}
