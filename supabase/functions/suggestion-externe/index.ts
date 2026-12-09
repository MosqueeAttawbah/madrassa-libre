// Fonction Edge « suggestion-externe » : reçoit les suggestions (bug / amélioration) envoyées par les autres
// structures qui utilisent l'application, si elles ont laissé le partage activé (Administration → Structure).
// Contenu reçu : nom de l'école, type, texte. Jamais le nom de la personne.
// Appel sans jeton Supabase (verify_jwt = false dans supabase/config.toml) ; limites de taille et de débit côté base.
import { cors, json, serviceClient } from '../_shared/commun.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  if (Number(req.headers.get('content-length') ?? '0') > 10_000) return json({ error: 'Trop long' }, 413)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }
  const type = String(b.type ?? '')
  const texte = String(b.texte ?? '').slice(0, 4000)
  const structure = String(b.structure ?? '').slice(0, 120)
  if (!['BUG', 'AMELIORATION'].includes(type) || texte.trim().length < 3) return json({ error: 'Suggestion invalide' }, 400)
  const { error } = await serviceClient().rpc('recevoir_suggestion_externe', { p_structure: structure, p_type: type, p_texte: texte })
  if (error) return json({ error: error.message }, 429)
  return json({ ok: true })
})
