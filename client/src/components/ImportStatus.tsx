import type { ImportProgress } from '../textImport'

/** 사진·PDF에서 글을 가져오는 동안 보여주는 진행 상태 + "그만 읽기" */
export default function ImportStatus({ progress, onCancel }: { progress: ImportProgress; onCancel: () => void }) {
  return (
    <div className="import-status">
      <p className="import-status__text" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        {describe(progress)}
      </p>
      <button type="button" className="button button--small button--ghost" onClick={onCancel}>
        그만 읽기
      </button>
    </div>
  )
}

function describe(progress: ImportProgress): string {
  switch (progress.phase) {
    case 'opening':
      return '파일 여는 중…'
    case 'ocr-loading':
      return '글자 인식 준비 중… (처음 한 번은 인식 데이터를 내려받느라 시간이 걸려요)'
    case 'pdf-text':
      return `PDF에서 글을 꺼내는 중… ${progress.page} / ${progress.total}쪽`
    case 'ocr': {
      const percent = `${Math.round(progress.ratio * 100)}%`
      return progress.page
        ? `PDF ${progress.page.index}쪽(스캔)에서 글자를 읽는 중… ${percent}`
        : `사진에서 글자를 읽는 중… ${percent}`
    }
  }
}
