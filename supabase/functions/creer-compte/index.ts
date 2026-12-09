// Edge Function « creer-compte » — réservée à l'administrateur (réel, hors mode test).
// Le secrétariat peut aussi créer un compte FAMILLE ou lui donner un nouveau mot de passe (demandes d'accès).
//   { comptes: Compte[] }                               → création en lot (import Excel, écran Comptes)
//   { action: 'set_active', id, actif }                 → activer / désactiver un compte
//   { action: 'reset_password', id, password }          → nouveau mot de passe provisoire
// Un identifiant sans « @ » (ex. code famille « F012 ») devient l'adresse technique f012@madrassa.invalid :
// la famille se connecte simplement avec « F012 » + mot de passe (voir src/lib/identifiant.ts).
// Déploiement : supabase functions deploy creer-compte
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const DOMAINE_TECHNIQUE = 'madrassa.invalid'

type Role = 'admin' | 'secretariat' | 'professeur' | 'famille'
interface Compte {
  identifiant: string        // e-mail ou identifiant simple (code famille)
  password: string           // mot de passe provisoire (10 caractères minimum)
  role: Role
  nom: string
  prenom?: string | null
  telephone?: string | null
  family_id?: string | null
  code_famille?: string | null
}

const versEmail = (id: string) => (id.includes('@') ? id.trim().toLowerCase() : `${id.trim().toLowerCase()}@${DOMAINE_TECHNIQUE}`)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: me } = await caller.rpc('whoami')
  if (!me || !['admin', 'secretariat'].includes(me.real_role) || me.impersonating) return json({ error: 'Accès refusé' }, 403)
  const secretariat = me.real_role === 'secretariat'

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const audit = (action: string, cible_id: string | null, details: unknown) =>
    admin.from('audit_log').insert({ acteur_id: me.real_id, action, cible: 'profiles', cible_id, details })
  const body = await req.json()

  if (body.action === 'set_active') {
    if (secretariat) return json({ error: 'Accès refusé' }, 403)
    if (body.id === me.real_id) return json({ error: 'Impossible de désactiver votre propre compte.' }, 400)
    const { error } = await admin.from('profiles').update({ actif: !!body.actif }).eq('id', body.id)
    if (error) return json({ error: error.message }, 400)
    await admin.auth.admin.updateUserById(body.id, { ban_duration: body.actif ? 'none' : '876000h' })
    await audit(body.actif ? 'COMPTE_REACTIVE' : 'COMPTE_DESACTIVE', body.id, null)
    return json({ ok: true })
  }

  if (body.action === 'reset_password') {
    if (typeof body.password !== 'string' || body.password.length < 10) return json({ error: 'Mot de passe trop court (10 caractères minimum).' }, 400)
    const { data: profil } = await admin.from('profiles').select('actif, role').eq('id', body.id).maybeSingle()
    if (secretariat && profil?.role !== 'famille') return json({ error: 'Accès refusé' }, 403)
    if (profil && !profil.actif) return json({ error: 'Compte désactivé : réactivez-le avant de lui donner un mot de passe.' }, 400)
    const { data: maj, error } = await admin.auth.admin.updateUserById(body.id, { password: body.password })
    if (error || !maj.user?.email) return json({ error: error?.message ?? 'Compte introuvable.' }, 400)
    // Contrôle : le mot de passe affiché à l'administrateur doit réellement ouvrir le compte
    const essai = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: session, error: echec } = await essai.auth.signInWithPassword({ email: maj.user.email, password: body.password })
    if (echec || !session.session) return json({ error: `Mot de passe enregistré mais connexion refusée (${echec?.message ?? 'inconnu'}).` }, 500)
    await admin.auth.admin.signOut(session.session.access_token, 'local').catch(() => undefined)
    await audit('MOT_DE_PASSE_REINITIALISE', body.id, null)
    return json({ ok: true, identifiant: maj.user.email })
  }

  const comptes: Compte[] = Array.isArray(body.comptes) ? body.comptes : []
  if (comptes.length === 0 || comptes.length > 50) return json({ error: 'Envoyer entre 1 et 50 comptes par appel.' }, 400)
  if (secretariat && comptes.some((c) => c.role !== 'famille')) return json({ error: 'Le secrétariat ne crée que des comptes famille.' }, 403)

  const resultats = []
  for (const c of comptes) {
    const email = versEmail(c.identifiant ?? '')
    try {
      if (!c.identifiant || !c.nom || !c.role) throw new Error('identifiant, nom et rôle obligatoires')
      if (!c.password || c.password.length < 10) throw new Error('mot de passe provisoire trop court')
      let familyId = c.family_id ?? null
      if (c.role === 'famille' && !familyId && c.code_famille) {
        const { data } = await admin.from('families').select('id').eq('code_famille', c.code_famille).maybeSingle()
        familyId = data?.id ?? null
      }
      if (c.role === 'famille' && !familyId) throw new Error('famille introuvable')

      const { data: created, error } = await admin.auth.admin.createUser({ email, password: c.password, email_confirm: true })
      if (error || !created.user) {
        throw new Error(error?.message?.includes('already') ? 'identifiant déjà utilisé' : (error?.message ?? 'création impossible'))
      }
      const { error: pErr } = await admin.from('profiles').insert({
        id: created.user.id, role: c.role, nom: c.nom, prenom: c.prenom ?? null, telephone: c.telephone ?? null,
        email, family_id: c.role === 'famille' ? familyId : null,
      })
      if (pErr) {
        await admin.auth.admin.deleteUser(created.user.id)
        throw new Error(pErr.message)
      }
      await audit('COMPTE_CREE', created.user.id, { role: c.role, identifiant: c.identifiant })
      resultats.push({ identifiant: c.identifiant, ok: true, id: created.user.id })
    } catch (e) {
      resultats.push({ identifiant: c.identifiant, ok: false, error: (e as Error).message })
    }
  }
  return json({ resultats })
})
