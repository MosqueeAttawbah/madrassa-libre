import { ArrowLeftRight } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useSWR, { mutate } from 'swr'
import { basculerCompte, getCompteLie } from '../../lib/compteLie'
import { useSession } from '../../lib/hooks/session'

/** Étiquette « MODE PROF » / « MODE FAMILLE » + bouton de bascule, si le compte a un compte lié (même e-mail). */
export function ModeCompte() {
  const me = useSession()
  const navigate = useNavigate()
  const { data: lie } = useSWR(me.impersonating ? null : ['compte-lie', me.real_id], getCompteLie)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  if (!lie) return null
  const famille = me.role === 'famille'

  const basculer = async () => {
    setEnCours(true); setErreur(null)
    try {
      await basculerCompte()
      await mutate(() => true, undefined, { revalidate: false })
      navigate('/', { replace: true })
    } catch (e) {
      setErreur((e as Error).message)
    } finally { setEnCours(false) }
  }

  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-3 py-1 text-xs font-bold tracking-wide ${famille ? 'bg-accent text-[#3b2a06]' : 'bg-primary text-white'}`}>
        {famille ? 'MODE FAMILLE' : 'MODE PROF'}
      </span>
      <button onClick={() => void basculer()} disabled={enCours}
        className="pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary px-3 text-xs font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
        <ArrowLeftRight aria-hidden size={14} />
        {enCours ? 'Bascule…' : famille ? 'Passer en mode prof' : 'Passer en mode famille'}
      </button>
      {erreur && <span className="text-xs text-danger">{erreur}</span>}
    </div>
  )
}
