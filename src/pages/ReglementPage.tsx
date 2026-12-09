import { FileDown, ScrollText } from 'lucide-react'
import { TopBar } from '../components/shell/TopBar'
import { EmptyState } from '../components/ui/States'
import { useParametres } from '../lib/hooks/session'
import { t } from '../lib/i18n'

/**
 * Règlement intérieur : pages en images et PDF téléchargeable, déposés par l'administrateur
 * (Administration → Structure). Rien n'est publié tant qu'il n'a rien déposé.
 */
export default function ReglementPage() {
  const { data: p } = useParametres()
  const pages = p?.reglement_images ?? []
  const pdf = p?.reglement_pdf_url
  return (
    <>
      <TopBar title={t('reglement.title')} back={true}
        actions={pdf ? <a href={pdf} target="_blank" rel="noreferrer" download
          className="pressable me-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold text-primary ring-1 ring-line">
          <FileDown aria-hidden size={16} /><span className="hidden sm:inline">{t('reglement.pdf')}</span></a> : undefined} />
      <div className="mx-auto max-w-3xl space-y-3 px-3 pb-6 lg:mx-0 lg:px-8">
        {p && pages.length === 0 && !pdf && <EmptyState icon={ScrollText} title="Le règlement intérieur n'a pas encore été publié." />}
        {p && pages.length === 0 && pdf && (
          <a href={pdf} target="_blank" rel="noreferrer" className="pressable flex items-center gap-3 rounded-2xl bg-surface p-4 font-semibold text-primary ring-1 ring-line">
            <FileDown aria-hidden size={20} />Ouvrir le règlement intérieur (PDF)
          </a>
        )}
        {pages.map((src, i) => (
          <img key={src} src={src} alt={`${t('reglement.title')} — page ${i + 1}`} loading={i < 2 ? 'eager' : 'lazy'}
            width={910} height={1287} className="h-auto w-full rounded-xl bg-white shadow-sm ring-1 ring-line" />
        ))}
      </div>
    </>
  )
}
