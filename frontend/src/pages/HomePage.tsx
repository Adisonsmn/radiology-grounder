import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Code } from 'lucide-react'
import { Link } from 'react-router'
import { TeaserExample } from '@/components/home/TeaserExample'
import { Container } from '@/components/layout/Container'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { MetricsTable } from '@/components/layout/MetricsTable'
import { PageBadge } from '@/components/layout/PageBadge'
import { SectionHeading } from '@/components/layout/SectionHeading'
import { HOME_METRIC_COLUMNS, modelRows } from '@/lib/metrics'
import { modelInfoQuery } from '@/lib/queries'

const REPO_URL = import.meta.env.VITE_REPO_URL?.trim()

const STEPS = [
  {
    title: 'Unggah rontgen',
    body: 'Format PNG, JPG, atau DICOM. Hanya data piksel yang diproses. File dan metadata tidak disimpan.',
  },
  {
    title: 'Tempel laporan',
    body: 'Laporan dipecah per kalimat, atau ketik frasa temuan sendiri dalam bahasa Indonesia.',
  },
  {
    title: 'Lihat area temuan',
    body: 'Klik kalimat untuk menyorot kotak dan heatmap-nya, lengkap dengan skor dan verifikasi BioViL. Unduh hasilnya sebagai PNG atau PDF.',
  },
  {
    title: 'Coba sendiri',
    body: 'Centang "Coba sendiri" atau pakai contoh kasus, tandai area tiap kalimat, lalu periksa jawaban Anda terhadap kotak radiolog atau model.',
  },
]

const pill =
  'inline-flex min-h-11 items-center gap-2 rounded-full text-[15px] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2'

export function HomePage() {
  const info = useQuery(modelInfoQuery)

  return (
    <>
      <Container as="header" className="pt-12 pb-8 text-center sm:pt-[72px]">
        <PageBadge>Visual grounding untuk rontgen dada</PageBadge>
        <h1 className="mt-[18px] text-[34px] leading-[1.15] font-bold tracking-[-0.5px] text-text sm:text-5xl">
          Radiology Report Grounder
        </h1>
        <p className="mx-auto mt-4 max-w-[620px] text-[17px] leading-relaxed text-text-secondary sm:text-[19px]">
          Menandai kalimat laporan radiologi langsung pada area rontgen dada yang dimaksud.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Link
            to="/analyze"
            className={`${pill} bg-accent px-[22px] font-semibold text-accent-foreground hover:bg-accent-dark`}
          >
            Coba aplikasi
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          {REPO_URL && (
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className={`${pill} bg-surface-inverse px-5 font-medium text-accent-foreground hover:bg-surface-inverse-hover`}
            >
              <Code aria-hidden="true" className="size-4" />
              Kode
            </a>
          )}
        </div>
      </Container>

      <Container as="section" aria-label="Contoh hasil" className="pt-4">
        <TeaserExample />
        <p className="mx-auto mt-5 max-w-[760px] text-center text-[17px] leading-relaxed text-text sm:text-[19px]">
          Tempel laporan rontgen dada, lalu setiap kalimat temuan ditandai langsung pada area gambar yang dimaksud,
          atau dijawab "tidak ditemukan" bila temuannya tidak ada.
        </p>
      </Container>

      <Container as="section" width="text" aria-labelledby="latar-belakang" className="pt-16">
        <SectionHeading id="latar-belakang">Latar belakang</SectionHeading>
        <div className="space-y-4 text-base leading-[1.75] text-text">
          <p>
            Laporan rontgen dada umumnya berupa teks panjang. Dokter umum, residen radiologi, maupun pasien sering
            kesulitan memetakan kalimat seperti "efusi pleura minimal di basal paru kiri" ke area yang tepat pada
            gambar, sehingga laporan sulit diverifikasi dan dipelajari.
          </p>
          <p>
            Deteksi objek biasa hanya memberi label umum seperti "efusi pleura" tanpa memahami lokasi atau ukuran yang
            disebut dalam kalimat. Visual grounding membaca kalimat secara utuh, sehingga dapat membedakan "di basal
            paru kiri" dari "di lobus kanan atas", dan menjawab "tidak ditemukan" bila temuan tersebut memang tidak ada
            pada gambar.
          </p>
        </div>
      </Container>

      <Container as="section" aria-labelledby="cara-kerja" className="pt-16">
        <SectionHeading id="cara-kerja" className="mb-6">
          Cara kerja
        </SectionHeading>
        {/* 1 column on phones, 2 from md, 4 from lg: no orphan card at any width */}
        <ol className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-xl border border-border p-6">
              <span
                aria-hidden="true"
                className="inline-flex size-8 items-center justify-center rounded-full bg-accent-soft text-[15px] font-semibold text-accent"
              >
                {i + 1}
              </span>
              <h3 className="mt-3.5 mb-1.5 text-lg font-semibold text-text">
                <span className="sr-only">Langkah {i + 1}: </span>
                {step.title}
              </h3>
              <p className="text-[15px] leading-[1.6] text-text-secondary">{step.body}</p>
            </li>
          ))}
        </ol>
      </Container>

      <Container as="section" width="text" aria-labelledby="hasil" className="pt-16">
        <SectionHeading id="hasil">Hasil</SectionHeading>
        <MetricsTable
          caption="Ringkasan hasil evaluasi per model"
          rowHeader="Model"
          rows={modelRows(info.data?.metrics.main)}
          columns={HOME_METRIC_COLUMNS}
          values={info.data?.metrics.main}
        />
        <p className="mt-2.5 text-center text-[13px] text-text-muted">
          Dievaluasi pada split test PadChest-GR. Rincian lengkap ada di halaman{' '}
          <Link to="/about" className="text-accent underline underline-offset-2 hover:text-accent-dark">
            Tentang model
          </Link>
          .
        </p>
      </Container>

      <Container width="text" className="pt-12">
        <Disclaimer />
      </Container>
    </>
  )
}
