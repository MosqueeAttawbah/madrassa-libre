import { BookOpenText, Code2, ExternalLink, HandHeart, Info, Scale, ShieldCheck, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TopBar } from '../components/shell/TopBar'
import { Card } from '../components/ui/PressableCard'
import { CREDITS, PROJET } from '../lib/apropos'
import { useParametres } from '../lib/hooks/session'
import { VERSION_APPLI } from '../lib/native/update'

const lien = 'inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline'

function Bloc({ icon: Icon, titre, children }: { icon: typeof Info; titre: string; children: ReactNode }) {
  return (
    <Card className="space-y-2">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Icon aria-hidden size={18} className="text-primary" />{titre}</h2>
      <div className="space-y-2 text-sm leading-relaxed">{children}</div>
    </Card>
  )
}

const Externe = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className={lien}>{children}<ExternalLink aria-hidden size={13} /></a>
)

/** « Plus » : faire un don, à propos, crédits, licence, confidentialité, version. */
export default function AProposPage() {
  const { data: p } = useParametres()
  const v = VERSION_APPLI
  const version = /^\d{12}$/.test(v) ? `${v.slice(6, 8)}/${v.slice(4, 6)}/${v.slice(0, 4)} ${v.slice(8, 10)}h${v.slice(10, 12)}` : v
  return (
    <>
      <TopBar title="Plus" back={true} />
      <div className="mx-auto max-w-2xl space-y-3 px-4 pb-8 lg:mx-0 lg:px-8">
        <section className="space-y-3 rounded-2xl bg-primary-soft p-4 ring-1 ring-primary/20">
          <h2 className="flex items-center gap-2 text-base font-semibold text-primary"><HandHeart aria-hidden size={20} />Faire un don</h2>
          <p className="text-sm leading-relaxed">
            Cette application est <b>mise à disposition gratuitement et sans contrepartie</b> par la {PROJET.editeur}, pour toutes les écoles
            qui souhaitent l'utiliser. Si elle vous rend service, vous pouvez soutenir la mosquée : <b>votre don lui revient à 100 %</b>.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={PROJET.lienDon} target="_blank" rel="noreferrer"
              className="pressable inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white">
              <HandHeart aria-hidden size={18} />Faire un don (HelloAsso)
            </a>
            {PROJET.lienPaypal && (
              <a href={PROJET.lienPaypal} target="_blank" rel="noreferrer"
                className="pressable inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface px-4 text-sm font-semibold text-primary ring-1 ring-line">
                PayPal
              </a>
            )}
          </div>
          <p className="text-xs text-muted">HelloAsso ne prélève aucun frais à la mosquée ; il vous propose une contribution facultative à son fonctionnement, que vous pouvez mettre à 0 €.</p>
        </section>

        <Bloc icon={Info} titre="À propos">
          <p>
            <b>{PROJET.nom}</b> est une application de gestion pour les madrassas, écoles et structures associatives : appel, notes, bulletins, vie scolaire, cotisations et
            échanges avec les familles.
          </p>
          {p?.nom_etablissement && (
            <p>Elle est utilisée ici par <b>{p.nom_etablissement}</b>{p.nom_association ? ` (${p.nom_association})` : ''}, qui est responsable de vos données. {p.email_contact && <>Contact : <a className={lien} href={`mailto:${p.email_contact}`}>{p.email_contact}</a></>}</p>
          )}
          <p>Conception et maintenance : {PROJET.editeur}.</p>
        </Bloc>

        <Bloc icon={Sparkles} titre="Une idée, un bug ?">
          <p>Les professeurs et l'équipe peuvent les signaler depuis l'application (« Signaler un bug / une amélioration »). Les familles peuvent écrire à l'école.</p>
        </Bloc>

        <Bloc icon={ShieldCheck} titre="Vos données">
          <p>Chaque école a sa propre base de données : ni les auteurs de l'application ni les autres écoles n'y ont accès.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <Externe href="/confidentialite.html">Politique de confidentialité</Externe>
            <Link to="/reglement" className={lien}><BookOpenText aria-hidden size={14} />Règlement intérieur</Link>
          </p>
        </Bloc>

        <Bloc icon={Scale} titre="Licence et code source">
          <p>Logiciel libre sous licence <Externe href={PROJET.lienLicence}>{PROJET.licence}</Externe> : toute école peut l'installer gratuitement pour elle-même.</p>
          <p><Externe href={PROJET.depot}><Code2 aria-hidden size={14} />Code source et guide d'installation</Externe></p>
        </Bloc>

        <Bloc icon={Code2} titre="Crédits">
          <p>L'application repose sur ces logiciels libres, merci à leurs auteurs :</p>
          <ul className="space-y-1">
            {CREDITS.map(([nom, role, url]) => (
              <li key={nom}><Externe href={url}>{nom}</Externe> <span className="text-muted">— {role}</span></li>
            ))}
          </ul>
        </Bloc>

        <p className="pt-2 text-center text-xs text-muted">Version {version}</p>
      </div>
    </>
  )
}
