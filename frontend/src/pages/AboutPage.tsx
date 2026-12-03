import { useQuery } from '@tanstack/react-query'
import { getModelInfo } from '@/lib/api'

// Placeholder: full model description and metrics come later.
export function AboutPage() {
  const info = useQuery({ queryKey: ['model-info'], queryFn: getModelInfo })

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-text">Tentang model</h1>
      <p className="max-w-2xl text-text-muted">
        Grounding DINO yang di-fine-tune untuk menandai temuan pada laporan rontgen dada.
      </p>
      {info.isSuccess && (
        <p className="text-sm text-text-muted">
          Versi {info.data.version} · backbone {info.data.backbone} · diperbarui {info.data.updated}
        </p>
      )}
      {info.isError && <p className="text-sm text-danger-text">Info model tidak dapat dimuat.</p>}
    </section>
  )
}
