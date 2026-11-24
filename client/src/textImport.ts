/**
 * 사진·PDF에서 영어 글 가져오기 — 모두 브라우저 안에서 처리하고, 파일은 서버나 외부 서비스로 보내지 않는다.
 *
 * - 사진(jpeg·png·webp·gif): Tesseract.js로 글자를 읽는다(OCR).
 * - PDF: pdf.js로 열어 페이지마다 글자층(text layer)을 그대로 꺼낸다 — OCR보다 정확하고 빠르다.
 *   글자층이 거의 없는 페이지(스캔한 PDF)는 페이지를 그림으로 그린 뒤 OCR한다.
 * - 결과는 최대 maxChars(5,000자)까지. 넘으면 그 안의 마지막 문장 끝에서 자르고 truncated를 알린다.
 *
 * tesseract.js·pdf.js는 처음 쓸 때 불러온다 (dynamic import) — 이 기능을 안 쓰는 사람의 첫 로딩을 늘리지 않게.
 * OCR 엔진과 영어 데이터(약 10MB)는 처음 한 번 jsDelivr에서 버전 고정으로 내려받고 IndexedDB에 캐시된다.
 * pdf.js의 워커는 앱과 함께 번들된다(외부에서 받지 않음).
 */

import type { PDFPageProxy } from 'pdfjs-dist'
import type { Worker as OcrWorker } from 'tesseract.js'
import { IMAGE_TYPES } from './api'

/** 가져올 수 있는 파일 형식 — file input의 accept에 그대로 쓴다 */
export const IMPORT_ACCEPT = [...IMAGE_TYPES, 'application/pdf'].join(',')
/** 서버에 올리지 않으므로 업로드 제한(5MB)보다 넉넉하게 둔다. 브라우저 메모리를 생각한 상한 */
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024
/** 너무 긴 PDF는 앞부분만 본다 (글자 수 제한에 먼저 걸리는 경우가 대부분) */
const MAX_PDF_PAGES = 30
/** 스캔 페이지 OCR은 한 쪽에 몇 초씩 걸리므로 따로 제한한다 */
const MAX_PDF_OCR_PAGES = 10
/** 이보다 글자(알파벳)가 적은 PDF 페이지는 스캔 페이지로 보고 OCR한다 */
const MIN_LETTERS_FOR_TEXT_PAGE = 20

export type ImportProgress =
  | { phase: 'opening' } // 파일 여는 중 (PDF)
  | { phase: 'ocr-loading' } // OCR 엔진·영어 데이터 준비 중 (처음엔 내려받기)
  | { phase: 'ocr'; ratio: number; page: { index: number; total: number } | null } // 그림에서 글자 읽는 중
  | { phase: 'pdf-text'; page: number; total: number } // PDF 글자층 꺼내는 중

export type ImportResult = {
  text: string
  kind: 'image' | 'pdf'
  /** 글자 수 제한·페이지 제한 때문에 뒷부분을 버렸는지 */
  truncated: boolean
  /** PDF에서 OCR로 읽은 쪽이 있는지 (오타 가능성 안내용) */
  usedOcr: boolean
}

/** 취소(그만 읽기·화면 떠남) — 호출한 쪽은 조용히 무시한다 */
export class ImportCancelled extends Error {
  constructor() {
    super('import cancelled')
    this.name = 'ImportCancelled'
  }
}

/** 사용자에게 그대로 보여줄 수 있는 실패 */
export class ImportFailed extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportFailed'
  }
}

/**
 * 가져온 글을 넣은 뒤 보여줄 안내 — 어디서 왔는지, 확인이 필요한지(OCR이면 오타 가능), 잘렸는지.
 * 노트 폼은 "확인한 뒤 저장", 문장 분석은 이미 분석했으므로 "고친 뒤 다시 분석"으로 끝맺는다.
 */
export function importNotice(result: ImportResult, context: 'note' | 'analyze'): string {
  const source = result.kind === 'image' ? '사진에서 읽은 글' : 'PDF에서 가져온 글'
  const scanned = result.kind === 'pdf' && result.usedOcr ? ' (스캔한 쪽은 사진처럼 읽었습니다)' : ''
  const cut = result.truncated ? ' 글이 길어 앞부분(5,000자 이내)만 가져왔습니다.' : ''
  if (context === 'note') {
    const check = result.usedOcr ? '틀린 글자가 없는지 확인한 뒤' : '확인한 뒤'
    return `${source}입니다${scanned}. ${check} 저장하세요.${cut}`
  }
  const fix = result.usedOcr ? ' 틀린 글자가 있으면 고친 뒤 다시 분석하세요.' : ''
  return `${source}로 분석했습니다${scanned}.${fix}${cut}`
}

/** 파일을 고른 즉시 거른다 — 통과하면 null, 아니면 안내 문구 */
export function checkImportFile(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type) && file.type !== 'application/pdf') {
    return '사진(jpeg, png, webp, gif)이나 PDF 파일만 가져올 수 있습니다.'
  }
  if (file.size > MAX_IMPORT_BYTES) return `${MAX_IMPORT_BYTES / 1024 / 1024}MB 이하 파일만 가져올 수 있습니다.`
  return null
}

export async function importText(
  file: Blob,
  onProgress: (progress: ImportProgress) => void,
  signal: AbortSignal,
  maxChars: number,
): Promise<ImportResult> {
  const ocr = new OcrSession(onProgress, signal)
  try {
    if (await isPdf(file)) return await importPdf(file, ocr, onProgress, signal, maxChars)
    // 이름·형식은 PDF인데 내용이 PDF가 아니면 사진으로 읽으려 하지 않는다
    if (file.type === 'application/pdf') throw new ImportFailed('PDF 파일을 열 수 없습니다. 손상되지 않은 PDF인지 확인해 주세요.')
    const raw = await ocr.recognize(file, null)
    const { text, truncated } = limitLength(tidyExtractedText(raw), maxChars)
    return { text, kind: 'image', truncated, usedOcr: true }
  } catch (error) {
    if (signal.aborted) throw new ImportCancelled()
    if (error instanceof ImportFailed) throw error
    console.warn('[import] 글 가져오기 실패:', error)
    // 손상된 사진(디코딩 실패)이나 인식 데이터 내려받기 실패(인터넷)가 여기로 온다
    throw new ImportFailed('파일에서 글자를 읽지 못했습니다. 손상되지 않은 파일인지, 인터넷에 연결돼 있는지 확인해 주세요.')
  } finally {
    await ocr.close()
  }
}

/** 파일 앞 5바이트가 "%PDF-"인지 — 형식은 MIME이 아니라 내용으로 판단한다 */
async function isPdf(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  return String.fromCharCode(...head) === '%PDF-'
}

async function importPdf(
  file: Blob,
  ocr: OcrSession,
  onProgress: (progress: ImportProgress) => void,
  signal: AbortSignal,
  maxChars: number,
): Promise<ImportResult> {
  onProgress({ phase: 'opening' })
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  if (signal.aborted) throw new ImportCancelled()

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  signal.addEventListener('abort', () => void task.destroy(), { once: true })
  let pdf
  try {
    pdf = await task.promise
  } catch (error) {
    if (signal.aborted) throw new ImportCancelled()
    if (error instanceof pdfjs.PasswordException) throw new ImportFailed('암호가 걸린 PDF는 읽을 수 없습니다.')
    throw new ImportFailed('PDF 파일을 열 수 없습니다. 손상되지 않은 PDF인지 확인해 주세요.')
  }

  try {
    const total = Math.min(pdf.numPages, MAX_PDF_PAGES)
    const pages: string[] = []
    let length = 0
    let ocrPages = 0
    let usedOcr = false
    let stoppedEarly = pdf.numPages > MAX_PDF_PAGES

    for (let index = 1; index <= total; index += 1) {
      if (signal.aborted) throw new ImportCancelled()
      onProgress({ phase: 'pdf-text', page: index, total })
      const page = await pdf.getPage(index)

      let pageText = tidyExtractedText(await readTextLayer(page))
      if (countLetters(pageText) < MIN_LETTERS_FOR_TEXT_PAGE) {
        // 글자층이 없는 페이지(스캔) — 그림으로 그려 OCR
        if (ocrPages >= MAX_PDF_OCR_PAGES) {
          stoppedEarly = true
          break
        }
        ocrPages += 1
        usedOcr = true
        const canvas = await renderPage(page)
        pageText = tidyExtractedText(await ocr.recognize(canvas, { index, total }))
      }
      page.cleanup()

      if (pageText) {
        pages.push(pageText)
        length += [...pageText].length + 2
      }
      // 이미 글자 수 제한을 넘었으면 뒤 페이지는 읽지 않는다
      if (length > maxChars) {
        stoppedEarly = stoppedEarly || index < pdf.numPages
        break
      }
    }

    const { text, truncated } = limitLength(pages.join('\n\n'), maxChars)
    return { text, kind: 'pdf', truncated: truncated || (stoppedEarly && text.length > 0), usedOcr }
  } finally {
    // 문서와 pdf.js 워커가 쓰던 메모리를 돌려준다 (pdf.js 6에서는 loading task에 destroy가 있다)
    await task.destroy()
  }
}

/**
 * 페이지의 글자층을 줄 단위 글로 — 항목마다 줄 끝(hasEOL)이면 줄을 나눈다.
 * PDF 글자층에는 문단 구분(빈 줄)이 없어서, 줄 사이 간격으로 문단을 찾는다:
 * 그 페이지의 보통 줄 간격(중앙값)보다 1.3배 넘게 떨어진 줄은 새 문단(제목·문단 사이)으로 보고 빈 줄을 넣는다.
 * 줄 간격 자체(1.0·1.5·2.0배 등)는 문서마다 달라서, 글자 높이가 아니라 같은 페이지의 줄 간격과 비교한다.
 */
async function readTextLayer(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent()
  const lines: { text: string; y: number | null; height: number }[] = []
  let current = { text: '', y: null as number | null, height: 0 }
  for (const item of content.items) {
    // TextMarkedContent(str 없음)는 건너뛴다
    if (!('str' in item)) continue
    if (current.y === null && item.str.trim()) {
      current.y = Number(item.transform[5]) // PDF 좌표는 아래에서 위로 커진다 — 아래 줄일수록 y가 작다
      current.height = item.height
    }
    current.text += item.str
    if (item.hasEOL) {
      lines.push(current)
      current = { text: '', y: null, height: 0 }
    }
  }
  if (current.text) lines.push(current)

  const placed = lines.filter((line): line is { text: string; y: number; height: number } => line.y !== null)
  const gaps = placed.slice(1).map((line, index) => placed[index].y - line.y).filter((gap) => gap > 0)
  const typicalGap = median(gaps)

  let text = ''
  let previousY: number | null = null
  for (const line of lines) {
    if (line.y !== null && previousY !== null) {
      const gap = previousY - line.y
      // 줄이 서너 개 이상이면 보통 줄 간격과 비교하고, 너무 적으면 글자 높이의 2배를 기준으로 한다
      const threshold = gaps.length >= 3 ? typicalGap * 1.3 : line.height * 2
      if (gap > threshold) text += '\n'
    }
    if (line.y !== null) previousY = line.y
    text += `${line.text}\n`
  }
  return text
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** 스캔 페이지를 OCR하기 좋은 해상도(약 200dpi)로 그린다 */
async function renderPage(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale: 200 / 72 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
  return canvas
}

/**
 * Tesseract 워커 하나를 필요할 때 만들어 여러 장(PDF 스캔 페이지)에 재사용한다.
 * 취소하면 워커를 바로 끝낸다 — 진행 중이던 recognize는 실패로 끝나고 importText가 ImportCancelled로 바꾼다.
 */
class OcrSession {
  private worker: OcrWorker | null = null
  private page: { index: number; total: number } | null = null
  private readonly onProgress: (progress: ImportProgress) => void
  private readonly signal: AbortSignal

  constructor(onProgress: (progress: ImportProgress) => void, signal: AbortSignal) {
    this.onProgress = onProgress
    this.signal = signal
  }

  async recognize(image: Blob | HTMLCanvasElement, page: { index: number; total: number } | null): Promise<string> {
    this.page = page
    const worker = await this.getWorker()
    if (this.signal.aborted) throw new ImportCancelled()
    this.onProgress({ phase: 'ocr', ratio: 0, page })
    const { data } = await worker.recognize(image)
    return data.text
  }

  async close(): Promise<void> {
    const worker = this.worker
    this.worker = null
    if (worker) await worker.terminate().catch(() => undefined)
  }

  private async getWorker(): Promise<OcrWorker> {
    if (this.worker) return this.worker
    this.onProgress({ phase: 'ocr-loading' })
    const { createWorker } = await import('tesseract.js')
    if (this.signal.aborted) throw new ImportCancelled()
    const worker = await createWorker('eng', undefined, {
      logger: (message) => {
        if (message.status === 'recognizing text') {
          this.onProgress({ phase: 'ocr', ratio: message.progress, page: this.page })
        }
      },
    })
    this.worker = worker
    this.signal.addEventListener('abort', () => void this.close(), { once: true })
    if (this.signal.aborted) throw new ImportCancelled()
    return worker
  }
}

function countLetters(text: string): number {
  return text.match(/\p{L}/gu)?.length ?? 0
}

/**
 * maxChars(코드 포인트)를 넘으면 그 안의 마지막 문장 끝(. ! ? 또는 문단)에서 자른다.
 * 문장 끝이 너무 앞에 있으면(제한의 절반 전) 마지막 공백에서 자른다.
 */
export function limitLength(text: string, maxChars: number): { text: string; truncated: boolean } {
  const chars = [...text]
  if (chars.length <= maxChars) return { text, truncated: false }
  const head = chars.slice(0, maxChars).join('')
  const sentenceEnd = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '), head.lastIndexOf('\n'))
  const cut = sentenceEnd >= head.length / 2 ? sentenceEnd + 1 : Math.max(head.lastIndexOf(' '), Math.floor(head.length / 2))
  return { text: head.slice(0, cut).trim(), truncated: true }
}

/**
 * 사진·PDF에서 꺼낸 글을 문장 분석에 맞게 다듬는다.
 * 인쇄물은 줄마다 줄바꿈이 들어가므로, 문단 안의 줄바꿈은 공백으로 잇고 빈 줄(문단 구분)만 남긴다.
 * 줄 끝 하이픈: 다음 줄이 소문자로 시작하면 줄바꿈 때문에 나뉜 단어로 보고 붙인다(exam-\nple → example),
 * 대문자로 시작하면 원래 하이픈이 있는 단어로 보고 하이픈을 남긴다(Mid-\nAtlantic → Mid-Atlantic).
 */
export function tidyExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2')
    .replace(/(\p{L})-\n(\p{Lu})/gu, '$1-$2')
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
}
