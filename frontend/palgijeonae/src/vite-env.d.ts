/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN: string
  // 'true'면 백엔드 없이 MSW 목업으로 동작하는 정적 데모(GitHub Pages)로 빌드·실행한다.
  readonly VITE_STATIC_DEMO?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
