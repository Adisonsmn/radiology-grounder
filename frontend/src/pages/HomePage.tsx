import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

// Placeholder: full landing page comes later.
export function HomePage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-text">Beranda</h1>
      <p className="max-w-2xl text-text-muted">
        Tandai lokasi setiap kalimat laporan radiologi langsung pada citra rontgen dada.
      </p>
      <Button asChild>
        <Link to="/analyze">Mulai analisis</Link>
      </Button>
    </section>
  )
}
