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
import ImportStatus from '../components/ImportStatus'
import { ErrorMessage, Loading } from '../components/Status'
import { countChars } from '../format'
import { ImportFailed, checkImportFile, importNotice } from '../textImport'
import { useAsync } from '../useAsync'
import { useTextImport } from '../useTextImport'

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
  // 사진·PDF에서 영어 글 가져오기 (진행 상태·취소·화면 떠날 때 정리는 훅이 맡는다)
  const textImport = useTextImport()
  const importing = textImport.progress !== null
  const [notice, setNotice] = useState<string | null>(null)

  const titleLength = countChars(title)
  const textLength = countChars(text)

  /** 지금 화면에 보이는 사진 — 새로 고른 파일, 또는 수정 중인 노트에 붙어 있는 사진 */
  const photo: File | string | null =
    image.kind === 'replace' ? image.file : image.kind === 'keep' ? currentImageUrl : null

  /** 출처 사진 또는 PDF에서 글을 읽어 영어 글 칸을 채운다. 칸에 글이 있으면 먼저 묻는다 */
  async function importInto(getFile: (signal: AbortSignal) => Promise<Blob> | Blob) {
    if (importing) return
    if (text.trim() && !window.confirm('영어 글 칸에 이미 글이 있습니다. 가져온 글로 바꿀까요?')) return
    setError(null)
    setNotice(null)
    try {
      const result = await textImport.run(getFile, MAX_ANALYZE_TEXT_LENGTH)
      if (!result) return // 취소
      if (!result.text) {
        setError('영어 글자를 찾지 못했습니다. 글자가 선명한 사진이나 글이 들어 있는 PDF인지 확인해 주세요.')
        return
      }
      setText(result.text)
      setNotice(importNotice(result, 'note'))
    } catch (caught) {
      setError(caught instanceof ImportFailed ? caught.message : '글을 가져오지 못했습니다. 다시 시도해 주세요.')
    }
  }

  function handleReadPhoto() {
    if (!photo) return
    void importInto((signal) => (typeof photo === 'string' ? fetchImage(photo, signal) : photo))
  }

  function handlePdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // 같은 파일을 다시 골라도 change가 일어나도록
    if (!file) return
    const invalid = file.type === 'application/pdf' ? checkImportFile(file) : 'PDF 파일만 고를 수 있습니다.'
    if (invalid) {
      setError(invalid)
      return
    }
    void importInto(() => file)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || importing) return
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

      {/* 사진 → (글자 가져오기) → 영어 글 순서로 둔다 */}
      <ImageField
        currentImageUrl={currentImageUrl}
        image={image}
        onChange={setImage}
        onError={setError}
        disabled={importing}
      />

      {/* 영어 글 가져오기 — 출처 사진(있을 때) 또는 PDF(저장하지 않고 글만 꺼냄) */}
      <div className="import">
        {textImport.progress ? (
          <ImportStatus progress={textImport.progress} onCancel={textImport.cancel} />
        ) : (
          <>
            {photo !== null && (
              <button type="button" className="button button--small" onClick={handleReadPhoto} disabled={pending}>
                사진에서 영어 글 가져오기
              </button>
            )}
            <label className={`button button--small button--ghost${pending ? ' is-disabled' : ''}`}>
              PDF에서 영어 글 가져오기
              <input
                type="file"
                accept="application/pdf"
                onChange={handlePdf}
                className="visually-hidden"
                disabled={pending}
              />
            </label>
            <p className="import__hint">
              사진은 인쇄된 글자가 선명할수록 정확합니다. PDF는 글만 가져오고 노트에 저장하지 않습니다.
            </p>
          </>
        )}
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
          readOnly={importing}
        />
        {notice && <p className="import__notice">{notice}</p>}
        <span id="note-text-count" className={`field__count${textLength > MAX_ANALYZE_TEXT_LENGTH ? ' is-over' : ''}`}>
          {textLength.toLocaleString('en-US')} / {MAX_ANALYZE_TEXT_LENGTH.toLocaleString('en-US')}자
        </span>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="note-form__actions">
        <Link to={cancelTo} className="button button--ghost">
          취소
        </Link>
        <button type="submit" className="button" disabled={pending || importing}>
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
  disabled,
}: {
  currentImageUrl: string | null
  image: ImageChange
  onChange: (image: ImageChange) => void
  onError: (message: string | null) => void
  /** 사진에서 글자를 읽는 동안에는 사진을 바꿀 수 없다 */
  disabled: boolean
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
        <label className={`button button--small button--ghost${disabled ? ' is-disabled' : ''}`}>
          {hasImage ? '다른 사진으로 바꾸기' : '사진 고르기'}
          <input
            type="file"
            accept={IMAGE_TYPES.join(',')}
            onChange={handleFile}
            className="visually-hidden"
            aria-labelledby="note-image-label"
            disabled={disabled}
          />
        </label>
        {image.kind === 'replace' && (
          <button
            type="button"
            className="button button--small button--ghost"
            onClick={() => onChange({ kind: 'keep' })}
            disabled={disabled}
          >
            {currentImageUrl ? '원래 사진으로' : '선택 취소'}
          </button>
        )}
        {showingCurrent && (
          <button
            type="button"
            className="button button--small button--ghost"
            onClick={() => onChange({ kind: 'remove' })}
            disabled={disabled}
          >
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

/** 이미 서버에 올라간 출처 사진을 받아 온다 (백엔드 CORS가 /uploads보다 앞에 있어 다른 출처에서도 받을 수 있다) */
async function fetchImage(sourceImageUrl: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(imageSrc(sourceImageUrl), { signal })
  if (!response.ok) throw new Error(`출처 사진을 받지 못했습니다 (HTTP ${response.status})`)
  return response.blob()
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
