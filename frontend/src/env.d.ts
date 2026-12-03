/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public source code URL for the "Kode" button. The button is hidden when empty. */
  readonly VITE_REPO_URL?: string
  /**
   * Openly licensed sample X-ray, e.g. "/sample/cardiomegaly.png" (file in public/sample/).
   * The "Coba contoh" button on /analyze is hidden when empty.
   */
  readonly VITE_SAMPLE_IMAGE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
