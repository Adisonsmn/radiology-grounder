import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-text">Halaman tidak ditemukan</h1>
      <Link to="/" className="text-accent underline underline-offset-4 hover:text-accent-dark">
        Kembali ke Beranda
      </Link>
    </section>
  )
}
