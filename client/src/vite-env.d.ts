/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 개발 서버(5173)에서 쓸 백엔드 주소 (예: http://localhost:4000) — client/.env. 빌드한 화면은 쓰지 않는다 */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
