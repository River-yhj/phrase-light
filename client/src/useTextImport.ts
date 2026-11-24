import { useCallback, useEffect, useRef, useState } from 'react'
import { ImportCancelled, ImportFailed, importText, type ImportProgress, type ImportResult } from './textImport'

/**
 * 사진·PDF에서 글 가져오기의 진행 상태·취소·정리를 화면마다 같은 방식으로 다룬다 (문장 분석, 노트 작성·수정).
 * - run: 결과를 돌려준다. 취소되면 null, 실패하면 사용자에게 보여줄 문구를 담은 ImportFailed를 던진다.
 * - 다시 run하거나 cancel하거나 화면을 떠나면 진행 중이던 작업(OCR 워커·PDF)을 끝낸다.
 */
export function useTextImport() {
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    },
    [],
  )

  const run = useCallback(
    async (getFile: (signal: AbortSignal) => Promise<Blob> | Blob, maxChars: number): Promise<ImportResult | null> => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      setProgress({ phase: 'opening' })
      try {
        const file = await getFile(controller.signal)
        return await importText(
          file,
          (next) => {
            if (!controller.signal.aborted) setProgress(next)
          },
          controller.signal,
          maxChars,
        )
      } catch (error) {
        if (error instanceof ImportCancelled || controller.signal.aborted) return null
        if (error instanceof ImportFailed) throw error
        console.warn('[import] 파일을 받지 못했습니다:', error)
        throw new ImportFailed('파일을 읽지 못했습니다. 다시 시도해 주세요.')
      } finally {
        // 취소·화면 떠남이면 이미 정리됐으므로 건드리지 않는다
        if (controllerRef.current === controller) {
          controllerRef.current = null
          setProgress(null)
        }
      }
    },
    [],
  )

  const cancel = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setProgress(null)
  }, [])

  return { progress, run, cancel }
}
