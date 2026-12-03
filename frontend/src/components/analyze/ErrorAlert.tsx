import { CircleAlert } from 'lucide-react'
import type { ApiError } from '@/lib/api'

interface ErrorAlertProps {
  error: ApiError
  onRetry: () => void
}

export function ErrorAlert({ error, onRetry }: ErrorAlertProps) {
  const network = error.kind === 'network'
  return (
    <div role="alert" className="flex items-start gap-3 rounded-[10px] border border-danger-border bg-danger-bg px-4 py-3.5">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 flex-none text-danger-icon" />
      <div className="flex-1">
        <p className="text-[15px] font-semibold text-danger-text">
          {network ? 'Tidak dapat terhubung ke server' : 'Analisis gagal'}
        </p>
        <p className="mt-1 mb-2.5 text-sm leading-normal text-danger-text">
          {network
            ? 'Periksa koneksi lalu coba lagi. Gambar dan laporan Anda tetap tersimpan di halaman ini.'
            : error.message}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-10 items-center rounded-lg border border-danger-icon bg-background px-4 text-sm font-semibold text-danger-text transition-colors hover:bg-danger-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-icon"
        >
          Coba lagi
        </button>
      </div>
    </div>
  )
}
