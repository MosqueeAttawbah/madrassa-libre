// Edge Function « changer-compte » (04/12/2026) — bascule MODE PROF <-> MODE FAMILLE.
// Le compte connecté doit être lié (profiles.compte_lie, réciproque, posé par l'administrateur) au compte demandé.
// Renvoie un jeton à usage unique (token_hash) que l'appli échange contre une session du compte lié
// (supabase.auth.verifyOtp({ token_hash, type: 'magiclink' })). Aucun e-mail n'est envoyé.
// Déploiement : supabase functions deploy changer-compte --use-api
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: u } = await admin.auth.getUser(jwt)
  if (!u.user) return json({ error: 'Non connecté' }, 401)

  const { data: moi } = await admin.from('profiles').select('id, compte_lie, actif').eq('id', u.user.id).maybeSingle()
  if (!moi?.actif || !moi.compte_lie) return json({ error: 'Aucun compte lié.' }, 403)
  const { data: lie } = await admin.from('profiles').select('id, compte_lie, actif, role').eq('id', moi.compte_lie).maybeSingle()
  if (!lie?.actif || lie.compte_lie !== moi.id) return json({ error: 'Aucun compte lié.' }, 403)

  const { data: cible } = await admin.auth.admin.getUserById(lie.id)
  if (!cible.user?.email) return json({ error: 'Compte lié introuvable.' }, 400)
  const { data: lien, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: cible.user.email })
  if (error || !lien.properties?.hashed_token) return json({ error: error?.message ?? 'Bascule impossible.' }, 500)

  await admin.from('audit_log').insert({ acteur_id: moi.id, action: 'BASCULE_COMPTE', cible: 'profiles', cible_id: lie.id, details: { role: lie.role } })
  return json({ token_hash: lien.properties.hashed_token, role: lie.role })
})
