/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public source code URL for the "Kode" button. The button is hidden when empty. */
  readonly VITE_REPO_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
