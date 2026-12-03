import { useQuery } from '@tanstack/react-query'
import { getHealth } from '@/lib/api'

// Placeholder: upload form, sentence list and image viewer come later.
export function AnalyzePage() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth })

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-text">Analisis</h1>
      <p className="max-w-2xl text-text-muted">
        Unggah rontgen dada dan tempel kalimat laporan. Halaman ini masih berupa kerangka.
      </p>
      <p className="text-sm text-text-muted">
        Status server:{' '}
        {health.isPending && 'memeriksa…'}
        {health.isError && <span className="text-danger-text">tidak terhubung</span>}
        {health.isSuccess && (
          <span className="font-medium text-accent">
            {health.data.status} (mode {health.data.mode})
          </span>
        )}
      </p>
    </section>
  )
}
