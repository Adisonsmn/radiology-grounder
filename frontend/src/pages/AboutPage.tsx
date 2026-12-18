import { useQuery } from '@tanstack/react-query'
import { ModelInfoChips } from '@/components/about/ModelInfoChips'
import { PipelineSteps } from '@/components/about/PipelineSteps'
import { StatCard } from '@/components/about/StatCard'
import { Container } from '@/components/layout/Container'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { MetricsTable } from '@/components/layout/MetricsTable'
import { PageBadge } from '@/components/layout/PageBadge'
import { SectionHeading } from '@/components/layout/SectionHeading'
import {
  DATASET_COLUMNS,
  DATASET_ROWS,
  findingRows,
  formatMetric,
  FULL_METRIC_COLUMNS,
  hasVerifierComparison,
  locationRows,
  modelRows,
  sideLimitation,
  thresholdSummary,
  VERIFIER_COLUMNS,
  verifierRows,
  verifierLimitation,
  verifierTable,
} from '@/lib/metrics'
import { modelInfoQuery, practiceCasesQuery } from '@/lib/queries'

const LIMITATIONS = [
  'Hanya untuk rontgen dada proyeksi PA/AP. Gambar CT, MRI, atau bagian tubuh lain tidak didukung.',
  'Data latih berasal dari satu rumah sakit di Spanyol, sehingga performa pada populasi dan alat rontgen lain bisa berbeda.',
  'Kalimat dengan istilah atau gaya penulisan yang jauh dari data latih bisa salah dipahami, terutama setelah diterjemahkan dari bahasa Indonesia.',
  'Box menunjukkan perkiraan lokasi, bukan batas lesi yang presisi. Heatmap diturunkan dari box dan skor, bukan dari peta perhatian model.',
  'Kalimat deskripsi normal (misalnya "sudut kostofrenikus kanan kiri tajam") kadang tetap mendapat box dengan skor tipis di atas ambang, karena model dilatih pada kalimat temuan.',
]

const WEAK_CATEGORIES = 'Kategori temuan yang masih lemah: skoliosis, penebalan pleura, dan vertebra.'
const PRACTICE_LIMITATION =
  'Coba sendiri: kunci jawaban radiolog hanya tersedia untuk kalimat bahasa Inggris asli dari kasus PadChest-GR yang tidak diedit. Kalimat lain hanya dibandingkan dengan model, yang bisa salah.'

const headingSize = 'sm:text-[26px]'

export function AboutPage() {
  const info = useQuery(modelInfoQuery).data
  const metrics = info?.metrics
  const sideGating = info?.thresholds.side_gating ?? false
  const verifierOn = info?.thresholds.verifier != null
  const limitations = [
    ...LIMITATIONS,
    sideLimitation(metrics?.location, sideGating),
    ...(verifierOn ? [verifierLimitation(metrics?.verifier)] : []),
    WEAK_CATEGORIES,
    PRACTICE_LIMITATION,
  ]
  // Number of "Coba sendiri" cases (none when the server has no case bank).
  const practiceCases = useQuery(practiceCasesQuery).data?.cases.length ?? 0
  // Cards without any measured value are hidden (placeholders only while loading).
  const statCards = [
    {
      title: 'Per jenis temuan',
      description: 'AP50 untuk temuan yang paling sering muncul',
      rows: findingRows(metrics?.per_finding_ap50),
    },
    {
      title: 'Tes sensitivitas lokasi',
      description:
        'Kata lokasi di kalimat ditukar (kiri ↔ kanan, atas ↔ bawah). Model yang memahami lokasi seharusnya ikut memindahkan box-nya.',
      rows: locationRows(metrics?.location),
    },
  ].filter((card) => card.rows.length > 0)

  return (
    <>
      <Container as="header" className="pt-12 pb-2 text-center sm:pt-16">
        <PageBadge>Tentang model</PageBadge>
        <h1 className="mt-[18px] text-[30px] leading-[1.2] font-bold tracking-[-0.5px] text-text sm:text-[40px]">
          Cara kerja Radiology Report Grounder
        </h1>
        <p className="mx-auto mt-3.5 max-w-[640px] text-[17px] leading-relaxed text-text-secondary sm:text-lg">
          Arsitektur, data, dan hasil evaluasi model yang sedang berjalan di aplikasi ini.
        </p>
        <ModelInfoChips />
      </Container>

      <Container as="section" width="wide" aria-labelledby="alur-sistem" className="pt-14">
        <SectionHeading id="alur-sistem" className={`mb-5 ${headingSize}`}>
          Alur sistem
        </SectionHeading>
        <PipelineSteps />
        <p className="mx-auto mt-[18px] max-w-[760px] text-center text-[15px] leading-[1.7] text-text-secondary">
          Ambang keberadaan memutuskan apakah temuan ada di gambar. Jika tidak lolos, model menjawab "tidak ditemukan"
          alih-alih menebak sebuah area. Kedua ambang dikalibrasi pada data validasi dan dikunci sebelum pengujian.{' '}
          {thresholdSummary(info?.thresholds)}
        </p>
      </Container>

      <Container as="section" width="text" aria-labelledby="dataset" className="pt-16">
        <SectionHeading id="dataset" align="left" className={`mb-4 ${headingSize}`}>
          Dataset
        </SectionHeading>
        <p className="text-base leading-[1.75] text-text">
          Model dilatih pada <em>PadChest-GR</em>, dataset rontgen dada dengan kalimat temuan dan kotak lokasinya, yang
          diakses melalui permohonan resmi ke BIMCV. Data dibagi per pasien, sehingga gambar dari pasien yang sama tidak
          muncul di train dan test sekaligus. Verifier BioViL juga di-fine-tune pada split train PadChest-GR, dengan
          ambang yang dipilih pada split validasi.
          {practiceCases > 0 && ` Sebanyak ${practiceCases} gambar dari split test ditampilkan sebagai kasus latihan "Coba sendiri".`}
        </p>
        <div className="mt-[18px]">
          <MetricsTable
            caption="Jumlah data per split"
            rowHeader="Split"
            rows={DATASET_ROWS}
            columns={DATASET_COLUMNS}
            values={metrics?.dataset}
            placeholder="[jumlah]"
            kind="count"
            minWidthClass="min-w-[480px]"
          />
          {metrics?.dataset_total_boxes != null && (
            <p className="mt-2.5 text-[13px] text-text-muted">
              Total kotak (semua split): {formatMetric(metrics.dataset_total_boxes)}
            </p>
          )}
        </div>
      </Container>

      <Container as="section" aria-labelledby="hasil-evaluasi" className="pt-16">
        <SectionHeading id="hasil-evaluasi" className={`mb-4 ${headingSize}`}>
          Hasil evaluasi
        </SectionHeading>
        <p className="mx-auto mb-[18px] max-w-[760px] text-center text-[15px] leading-[1.7] text-text-secondary">
          Semua model dievaluasi dengan prosedur yang sama pada split test.
        </p>
        <MetricsTable
          caption="Hasil evaluasi lengkap per model"
          rowHeader="Model"
          rows={modelRows(metrics?.main)}
          columns={FULL_METRIC_COLUMNS}
          values={metrics?.main}
          minWidthClass="min-w-[720px]"
        />
        {metrics?.source && (
          <div className="mt-2.5 flex flex-col gap-1 text-[13px] leading-relaxed text-text-muted">
            <p>Sumber: {metrics.source}</p>
          </div>
        )}
        {hasVerifierComparison(metrics?.verifier) && (
          <div className="mt-10">
            <h3 className="mb-2 text-center text-lg font-semibold text-text">Dampak verifier BioViL</h3>
            <p className="mx-auto mb-[18px] max-w-[760px] text-center text-[15px] leading-[1.7] text-text-secondary">
              Verifier tidak mengubah kotak maupun skor kotak, hanya keputusan ditemukan atau tidak. Kalimat negatif
              adalah kalimat yang temuannya tidak ada pada gambar, misalnya kalimat dari pasien lain atau dengan sisi
              tertukar; bila tetap ditemukan, itu halusinasi. Jumlah makin kecil makin baik; nilai lain makin besar
              makin baik.
            </p>
            <MetricsTable
              caption="Perbandingan tanpa dan dengan verifier BioViL"
              rowHeader="Ukuran"
              rows={verifierRows(metrics?.verifier)}
              columns={VERIFIER_COLUMNS}
              values={verifierTable(metrics?.verifier)}
              minWidthClass="min-w-[560px]"
            />
            {metrics?.verifier.source && (
              <p className="mt-2.5 text-[13px] leading-relaxed text-text-muted">Sumber: {metrics.verifier.source}</p>
            )}
          </div>
        )}
        {statCards.length > 0 && (
          <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-5">
            {statCards.map((card) => (
              <StatCard key={card.title} {...card} />
            ))}
          </div>
        )}
      </Container>

      <Container as="section" width="text" aria-labelledby="keterbatasan" className="pt-16">
        <SectionHeading id="keterbatasan" align="left" className={`mb-4 ${headingSize}`}>
          Keterbatasan
        </SectionHeading>
        <ul className="flex list-disc flex-col gap-2 pl-[22px] text-base leading-[1.75] text-text">
          {limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <Disclaimer withIcon={false} className="mt-6" />
      </Container>
    </>
  )
}
