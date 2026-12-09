// Outils communs aux fonctions Edge (Deno).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

export function env(nom: string): string {
  const v = Deno.env.get(nom)
  if (!v) throw new Error(`Variable d'environnement manquante : ${nom}`)
  return v
}

/** Client « service » (contourne la RLS) — ne quitte JAMAIS le serveur. */
export const serviceClient = (): SupabaseClient => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

export interface Appelant {
  real_id: string; real_role: string; role: string; family_id: string | null; impersonating: boolean; nom: string; prenom: string | null
}

/** Identité de l'appelant, vérifiée par la base à partir de SON jeton (jamais d'un champ envoyé par le client). */
export async function appelant(req: Request): Promise<Appelant | null> {
  const c = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data } = await c.rpc('whoami')
  return (data as Appelant | null) ?? null
}

/** Comparaison en temps constant (secrets de webhook). */
export function egalConstant(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b)
  if (ea.length !== eb.length) return false
  let diff = 0
  for (let i = 0; i < ea.length; i++) diff |= ea[i]! ^ eb[i]!
  return diff === 0
}

export const centimes = (euros: number | string | null) => Math.round(Number(euros ?? 0) * 100)
export const euros = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

/**
 * Version marque blanche : nom de l'école tel que réglé dans l'application (Administration → Structure),
 * et adresse du site de la structure (secret APP_URL, obligatoire pour les liens dans les e-mails).
 */
export async function nomStructure(db: SupabaseClient): Promise<string> {
  const { data } = await db.from('parametres').select('nom_etablissement').eq('id', 1).maybeSingle()
  return (data?.nom_etablissement as string | undefined)?.trim() || 'Madrassa'
}
export const appUrl = (): string => env('APP_URL').replace(/\/+$/, '')
