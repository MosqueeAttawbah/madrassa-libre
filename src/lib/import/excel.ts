import { identifiantVersEmail } from '../identifiant'
import type { WorkBook, WorkSheet } from 'xlsx'
import type {
  ImportClasse, ImportEleve, ImportEquipe, ImportFamille, ImportPaiement, ImportPayload, LienParente, Role, StatutProf,
} from '../types'

/**
 * Lecture du modèle Excel « modele_import_madrassa.xlsx » (feuilles Équipe, Classes, Familles, Élèves).
 * Les en-têtes sont reconnus sans tenir compte des accents, des majuscules, des « * » ni des précisions entre parenthèses.
 * SheetJS est chargé à la demande (uniquement sur l'écran d'import).
 */
export interface Issue { feuille: string; ligne: number; message: string; niveau: 'erreur' | 'avertissement' }
export interface ParseResult { payload: ImportPayload; issues: Issue[] }

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, '').replace(/[*:]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

// Libellé d'en-tête normalisé → clé interne
const COLONNES: Record<string, Record<string, string>> = {
  equipe: { role: 'role', prenom: 'prenom', nom: 'nom', 'e-mail': 'email', email: 'email', 'e-mail ou identifiant': 'email', identifiant: 'email', telephone: 'telephone',
    statut: 'statut', 'memes droits que le directeur': 'droits_directeur' },
  classes: { 'nom de la classe': 'nom', classe: 'nom', 'e-mail du professeur': 'prof_email', professeur: 'prof_email', jour: 'jour', 'heure debut': 'debut', 'heure de debut': 'debut', 'heure fin': 'fin', 'heure de fin': 'fin', 'sans cotisation': 'sans_cotisation' },
  familles: {
    'code famille': 'code', 'nom de famille': 'nom_famille', 'nom du foyer': 'nom_famille',
    'resp. 1 prenom': 'resp1_prenom', 'resp. 1 nom': 'resp1_nom', 'resp. 1 lien': 'resp1_lien', 'resp. 1 telephone': 'resp1_tel',
    'resp. 2 prenom': 'resp2_prenom', 'resp. 2 nom': 'resp2_nom', 'resp. 2 lien': 'resp2_lien', 'resp. 2 telephone': 'resp2_tel',
    'e-mail': 'email', email: 'email', adresse: 'adresse', 'adresse postale': 'adresse', 'creer un compte': 'creer_compte',
  },
  eleves: { 'code famille': 'code_famille', prenom: 'prenom', nom: 'nom', 'date de naissance': 'date_naissance', genre: 'genre', classe: 'classe' },
  paiements: { 'code famille': 'code_famille', date: 'date', 'date du paiement': 'date', montant: 'montant', mode: 'mode', 'mode de paiement': 'mode',
    reference: 'reference', 'n° de cheque': 'reference', 'encaisse par': 'encaisse_par', note: 'note' },
}
const FEUILLES: Record<string, keyof typeof COLONNES> = { equipe: 'equipe', classes: 'classes', familles: 'familles', eleves: 'eleves', paiements: 'paiements' }

const JOURS: Record<string, number> = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 }
const STATUTS_PROF: Record<string, StatutProf> = { professeur: 'PROFESSEUR', professeure: 'PROFESSEUR', ustadha: 'USTADHA', oustadha: 'USTADHA', stagiaire: 'STAGIAIRE' }
const OUI_NON: Record<string, boolean> = { oui: true, o: true, x: true, non: false, n: false }
const LIENS: Record<string, LienParente> = { pere: 'PERE', mere: 'MERE', tuteur: 'TUTEUR', tutrice: 'TUTEUR', autre: 'AUTRE' }
const ROLES: Record<string, Role> = { professeur: 'professeur', enseignant: 'professeur', directeur: 'professeur', directrice: 'professeur', ustadha: 'professeur', oustadha: 'professeur', stagiaire: 'professeur', secretariat: 'secretariat', secretaire: 'secretariat', administrateur: 'admin', admin: 'admin' }
/** Identifiant de connexion d'un membre de l'équipe sans e-mail : prenom.nom (ex. « umxxx.nom »). */
const identifiantEquipe = (prenom: string, nom: string) => [prenom, nom].map((x) => norm(x).replace(/[^a-z0-9]/g, '')).filter(Boolean).join('.')

const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)
const telOk = (s: string) => s.replace(/\D/g, '').length >= 9

function parseDate(v: string): string | null {
  const s = v.trim()
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    const [, d, mo, y] = m
    const yy = y!.length === 2 ? (Number(y) > 50 ? 1900 : 2000) + Number(y) : Number(y)
    const dt = new Date(Date.UTC(yy, Number(mo) - 1, Number(d)))
    // Contrôle strict : 31/02 ne doit pas glisser au 2 mars
    if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== Number(mo) - 1 || dt.getUTCDate() !== Number(d)) return null
    return `${yy}-${mo!.padStart(2, '0')}-${d!.padStart(2, '0')}`
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

function parseTime(v: string): string | null {
  const m = v.trim().toLowerCase().match(/^(\d{1,2})\s*[:h]\s*(\d{2})?/)
  if (!m) return null
  const h = Number(m[1]); const min = Number(m[2] ?? 0)
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null
}

function rows(XLSX: typeof import('xlsx'), ws: WorkSheet, kind: keyof typeof COLONNES): { ligne: number; v: Record<string, string> }[] {
  const grid = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '', blankrows: false })
  // La ligne d'en-tête est la première qui contient au moins 2 colonnes reconnues (une ligne d'aide peut précéder)
  const idx = grid.findIndex((r) => r.filter((c) => COLONNES[kind]![norm(c)]).length >= 2)
  if (idx < 0) return []
  const keys = grid[idx]!.map((c) => COLONNES[kind]![norm(c)] ?? null)
  return grid.slice(idx + 1).map((r, i) => {
    const v: Record<string, string> = {}
    keys.forEach((k, j) => { if (k) v[k] = String(r[j] ?? '').trim() })
    return { ligne: idx + i + 2, v }
  }).filter((r) => Object.values(r.v).some((x) => x !== '') && !/^(ex\.|exemple)/.test(norm(Object.values(r.v)[0]))) // ligne d'aide du modèle
}

export async function parseWorkbook(file: File): Promise<ParseResult> {
  const XLSX = await import('xlsx')
  const wb: WorkBook = XLSX.read(await file.arrayBuffer(), { cellDates: false })
  const issues: Issue[] = []
  const err = (feuille: string, ligne: number, message: string) => issues.push({ feuille, ligne, message, niveau: 'erreur' })
  const warn = (feuille: string, ligne: number, message: string) => issues.push({ feuille, ligne, message, niveau: 'avertissement' })

  const sheets: Partial<Record<keyof typeof COLONNES, WorkSheet>> = {}
  for (const name of wb.SheetNames) {
    const k = FEUILLES[norm(name)]
    if (k) sheets[k] = wb.Sheets[name]
  }
  if (!sheets.familles && !sheets.eleves && !sheets.equipe && !sheets.classes) {
    err('Fichier', 0, 'Aucune feuille reconnue : utilisez le modèle (feuilles Équipe, Classes, Familles, Élèves).')
  }

  // Équipe
  const equipe: ImportEquipe[] = []
  const emails = new Set<string>()
  for (const { ligne, v } of sheets.equipe ? rows(XLSX, sheets.equipe, 'equipe') : []) {
    const role = ROLES[norm(v.role)]
    // Sans e-mail : identifiant de connexion prenom.nom (communiqué avec le mot de passe provisoire)
    const email = (v.email ?? '').toLowerCase().replace(/@madrassa\.invalid$/, '') || identifiantEquipe(v.prenom ?? '', v.nom ?? '')
    if (!role) err('Équipe', ligne, `Rôle « ${v.role ?? ''} » inconnu (Professeur, Directeur, Secrétariat ou Administrateur).`)
    if (!v.nom) err('Équipe', ligne, 'Nom manquant.')
    if (email.includes('@') && !isEmail(email)) err('Équipe', ligne, `E-mail invalide « ${v.email ?? ''} ».`)
    else if (emails.has(email)) err('Équipe', ligne, `Identifiant en double : ${email}.`)
    emails.add(email)
    const droits = OUI_NON[norm(v.droits_directeur)]
    const direction = norm(v.role).startsWith('direct') ? 'DIRECTEUR' as const : droits ? 'ADJOINT' as const : null
    if (direction === 'DIRECTEUR' && equipe.some((e) => e.direction === 'DIRECTEUR')) err('Équipe', ligne, 'Un seul directeur.')
    if (direction === 'ADJOINT' && role !== 'professeur') err('Équipe', ligne, '« Mêmes droits que le directeur » : réservé aux professeurs.')
    if (direction === 'ADJOINT' && equipe.filter((e) => e.direction === 'ADJOINT').length >= 2) err('Équipe', ligne, 'Au plus 2 professeurs avec les mêmes droits que le directeur.')
    const statut = STATUTS_PROF[norm(v.statut) || (norm(v.role) === 'ustadha' ? 'ustadha' : norm(v.role) === 'stagiaire' ? 'stagiaire' : 'professeur')]
    if (v.statut && !statut) err('Équipe', ligne, `Statut « ${v.statut} » inconnu (Professeur, Ustadha ou Stagiaire).`)
    if (role) equipe.push({ role, prenom: v.prenom ?? '', nom: (v.nom ?? '').toUpperCase(), email, telephone: v.telephone ?? '', direction,
      statut: role === 'professeur' ? statut ?? 'PROFESSEUR' : undefined })
  }

  // Classes
  const classes: ImportClasse[] = []
  const nomsClasses = new Set<string>()
  for (const { ligne, v } of sheets.classes ? rows(XLSX, sheets.classes, 'classes') : []) {
    if (!v.nom) { err('Classes', ligne, 'Nom de la classe manquant.'); continue }
    if (nomsClasses.has(norm(v.nom))) err('Classes', ligne, `Classe en double : ${v.nom}.`)
    nomsClasses.add(norm(v.nom))
    const prof = (v.prof_email ?? '').toLowerCase().trim()
    if (prof && prof.includes('@') && !isEmail(prof)) err('Classes', ligne, `E-mail du professeur invalide « ${prof} ».`)
    else if (prof && !equipe.some((e) => e.email === prof)) warn('Classes', ligne, `Professeur ${prof} absent de la feuille Équipe : il doit déjà avoir un compte.`)
    const jour = v.jour ? JOURS[norm(v.jour)] : undefined
    if (v.jour && jour === undefined) err('Classes', ligne, `Jour « ${v.jour} » inconnu (Lundi … Dimanche).`)
    const debut = v.debut ? parseTime(v.debut) : null
    const fin = v.fin ? parseTime(v.fin) : null
    if (v.debut && !debut) err('Classes', ligne, `Heure de début invalide « ${v.debut} » (ex. 09:00).`)
    if (v.fin && !fin) err('Classes', ligne, `Heure de fin invalide « ${v.fin} » (ex. 12:00).`)
    const sc = norm(v.sans_cotisation)
    const sansCotisation = !sc ? '' : ['oui', 'o', 'yes', 'x', '1', 'vrai'].includes(sc) ? 'true' : ['non', 'n', 'no', '0', 'faux'].includes(sc) ? 'false' : null
    if (sansCotisation === null) err('Classes', ligne, `« Sans cotisation » : répondez Oui ou Non (reçu « ${v.sans_cotisation} »).`)
    classes.push({ nom: v.nom, prof_email: prof && !prof.includes('@') ? identifiantVersEmail(prof) : prof, jour: jour === undefined ? '' : String(jour), debut: debut ?? '', fin: fin ?? '', sans_cotisation: sansCotisation ?? '' })
  }

  // Familles
  const familles: ImportFamille[] = []
  const codes = new Set<string>()
  for (const { ligne, v } of sheets.familles ? rows(XLSX, sheets.familles, 'familles') : []) {
    const code = (v.code ?? '').toUpperCase()
    if (!code) err('Familles', ligne, 'Code famille manquant.')
    else if (codes.has(code)) err('Familles', ligne, `Code famille en double : ${code}.`)
    codes.add(code)
    if (!v.nom_famille) err('Familles', ligne, 'Nom de famille manquant.')
    if (!v.resp1_prenom) err('Familles', ligne, 'Prénom du responsable 1 manquant.')
    if (!v.resp1_tel && !v.resp2_tel) warn('Familles', ligne, 'Aucun numéro de téléphone : la famille sera signalée « ! » aux professeurs.')
    else if (v.resp1_tel && !telOk(v.resp1_tel)) err('Familles', ligne, `Téléphone du responsable 1 invalide « ${v.resp1_tel} ».`)
    if (v.resp2_tel && !telOk(v.resp2_tel)) err('Familles', ligne, `Téléphone du responsable 2 invalide « ${v.resp2_tel} ».`)
    const email = (v.email ?? '').toLowerCase()
    if (email && !isEmail(email)) err('Familles', ligne, `E-mail invalide « ${v.email} ».`)
    const lien1 = v.resp1_lien ? LIENS[norm(v.resp1_lien)] : 'PERE'
    if (!lien1) warn('Familles', ligne, `Lien « ${v.resp1_lien} » inconnu : « Autre » retenu.`)
    const lien2 = v.resp2_lien ? LIENS[norm(v.resp2_lien)] ?? 'AUTRE' : ''
    const creer = !['non', 'n', 'no', '0'].includes(norm(v.creer_compte))
    familles.push({
      code, nom_famille: (v.nom_famille ?? '').toUpperCase(), resp1_prenom: v.resp1_prenom ?? '', resp1_nom: (v.resp1_nom ?? '').toUpperCase(),
      resp1_lien: lien1 ?? 'AUTRE', resp1_tel: v.resp1_tel ?? '', resp2_prenom: v.resp2_prenom ?? '', resp2_nom: (v.resp2_nom ?? '').toUpperCase(),
      resp2_lien: v.resp2_prenom || v.resp2_tel ? lien2 || 'AUTRE' : '', resp2_tel: v.resp2_tel ?? '', email, adresse: v.adresse ?? '', creer_compte: creer,
    })
  }

  // Élèves
  const eleves: ImportEleve[] = []
  const vus = new Set<string>()
  for (const { ligne, v } of sheets.eleves ? rows(XLSX, sheets.eleves, 'eleves') : []) {
    const code = (v.code_famille ?? '').toUpperCase()
    if (!code && !v.nom) err('Élèves', ligne, 'Code famille manquant (ou, pour un élève sans famille, son nom).')
    else if (!code) warn('Élèves', ligne, `${v.prenom ?? ''} ${(v.nom ?? '').toUpperCase()} : élève sans famille, coordonnées des parents à compléter (signalé « ! »).`)
    else if (!codes.has(code)) warn('Élèves', ligne, `Code famille ${code} absent de la feuille Familles : la famille doit déjà exister dans l'application.`)
    if (!v.prenom) err('Élèves', ligne, 'Prénom manquant.')
    // « Inès » et « Ines » = même élève ; une 2e ligne n'est admise que pour une autre classe (ex. HIFDH en plus de sa classe)
    const cle = `${code || norm(v.nom)}|${norm(v.prenom)}|${norm(v.classe)}`
    if (vus.has(cle)) err('Élèves', ligne, `Élève en double dans la même famille : ${v.prenom}.`)
    vus.add(cle)
    const date = v.date_naissance ? parseDate(v.date_naissance) : ''
    if (date === null) err('Élèves', ligne, `Date de naissance invalide « ${v.date_naissance} » (JJ/MM/AAAA).`)
    const g = norm(v.genre)
    const genre = ['f', 'fille', 'feminin'].includes(g) ? 'F' : ['m', 'g', 'garcon', 'masculin'].includes(g) ? 'M' : ''
    if (v.genre && !genre) warn('Élèves', ligne, `Genre « ${v.genre} » non reconnu (F ou M) : laissé vide.`)
    if (v.classe && !nomsClasses.has(norm(v.classe))) warn('Élèves', ligne, `Classe « ${v.classe} » absente de la feuille Classes : elle doit déjà exister.`)
    eleves.push({ code_famille: code, prenom: v.prenom ?? '', nom: (v.nom ?? '').toUpperCase(), date_naissance: date ?? '', genre, classe: v.classe ?? '' })
  }

  // Paiements déjà reçus (historique de l'année en cours)
  const MODES: Record<string, ImportPaiement['mode']> = { especes: 'ESPECES', espece: 'ESPECES', liquide: 'ESPECES', cheque: 'CHEQUE', virement: 'VIREMENT', cb: 'CB', carte: 'CB', 'carte bancaire': 'CB' }
  const paiements: ImportPaiement[] = []
  const aujourdhui = new Date().toISOString().slice(0, 10)
  for (const { ligne, v } of sheets.paiements ? rows(XLSX, sheets.paiements, 'paiements') : []) {
    const code = (v.code_famille ?? '').toUpperCase()
    if (!code) err('Paiements', ligne, 'Code famille manquant.')
    else if (!codes.has(code)) warn('Paiements', ligne, `Code famille ${code} absent de la feuille Familles : la famille doit déjà exister dans l'application.`)
    const date = v.date ? parseDate(v.date) : null
    if (!date) err('Paiements', ligne, `Date invalide « ${v.date ?? ''} » (JJ/MM/AAAA).`)
    else if (date > aujourdhui) err('Paiements', ligne, `Date dans le futur : ${v.date}.`)
    const montant = Number((v.montant ?? '').replace(/[€\s]/g, '').replace(',', '.'))
    if (!(montant > 0) || montant > 10000) err('Paiements', ligne, `Montant invalide « ${v.montant ?? ''} ».`)
    const mode = MODES[norm(v.mode)]
    if (!mode) err('Paiements', ligne, `Mode « ${v.mode ?? ''} » inconnu (Espèces, Chèque, Virement ou CB).`)
    paiements.push({ code_famille: code, date: date ?? '', montant: String(montant), mode: mode ?? 'ESPECES', reference: v.reference ?? '', encaisse_par: v.encaisse_par ?? '', note: v.note ?? '' })
  }

  return { payload: { equipe, classes, familles, eleves, paiements }, issues }
}

export interface Identifiant { role: string; nom: string; identifiant: string; motDePasse: string; telephone: string; statut: string }

/** Fichier Excel des identifiants à distribuer (à supprimer après distribution). */
export async function downloadCredentials(list: Identifiant[]) {
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(list.map((c) => ({
    'Rôle': c.role, 'Nom': c.nom, 'Identifiant': c.identifiant, 'Mot de passe provisoire': c.motDePasse, 'Téléphone': c.telephone, 'Statut': c.statut,
  })))
  ws['!cols'] = [{ wch: 14 }, { wch: 28 }, { wch: 32 }, { wch: 22 }, { wch: 16 }, { wch: 30 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Identifiants')
  XLSX.writeFile(wb, `identifiants-madrassa-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
