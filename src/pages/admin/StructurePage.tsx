import { ReglagesStructure } from '../../components/admin/ReglagesStructure'
import { TopBar } from '../../components/shell/TopBar'
import { t } from '../../lib/i18n'

/** Réglages propres à la structure (version marque blanche) : administrateur seulement. */
export default function StructurePage() {
  return (
    <>
      <TopBar title={t('nav.structure')} />
      <div className="mx-auto max-w-lg space-y-4 px-4 pb-8 lg:mx-0 lg:px-8">
        <ReglagesStructure />
      </div>
    </>
  )
}
