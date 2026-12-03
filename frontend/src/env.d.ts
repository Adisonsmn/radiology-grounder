/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public source code URL for the "Kode" button. The button is hidden when empty. */
  readonly VITE_REPO_URL?: string
  /**
   * Openly licensed sample X-ray, e.g. "/sample/cxr-sample.png" (file in public/sample/).
   * The "Pakai gambar contoh" link on /analyze is hidden when empty.
   */
  readonly VITE_SAMPLE_IMAGE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
