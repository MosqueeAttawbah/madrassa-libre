// Relais HelloAsso (29/10) : le pare-feu Cloudflare de HelloAsso bloque les serveurs Supabase (403 « Sorry, you have been blocked »).
// Les fonctions Edge (supabase/functions/_shared/helloasso.ts) passent donc par cette fonction Vercel, qui appelle l'API HelloAsso.
// Sécurité : en-tête x-relais = HELLOASSO_RELAIS_SECRET (comparaison en temps constant) ; seuls /oauth2/token et /v5/… d'api.helloasso.com.
// Rien n'est stocké ni journalisé (jetons et données de paiement ne font que transiter).
import { timingSafeEqual } from 'node:crypto'

const API = 'https://api.helloasso.com'
const egal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' })
  const secret = process.env.HELLOASSO_RELAIS_SECRET
  if (!secret || !egal(req.headers['x-relais'] ?? '', secret)) return res.status(401).json({ error: 'Non autorisé' })
  const { chemin, methode = 'GET', entetes = {}, corps } = req.body ?? {}
  if (typeof chemin !== 'string' || !(chemin === '/oauth2/token' || chemin.startsWith('/v5/')) || chemin.includes('..')) return res.status(400).json({ error: 'Chemin refusé' })
  if (!['GET', 'POST'].includes(methode)) return res.status(400).json({ error: 'Méthode refusée' })
  const garder = ['authorization', 'content-type', 'accept']
  const headers = Object.fromEntries(Object.entries(entetes).filter(([k]) => garder.includes(k.toLowerCase())))
  try {
    const r = await fetch(API + chemin, { method: methode, headers, body: methode === 'POST' ? corps : undefined })
    res.status(r.status).setHeader('Content-Type', r.headers.get('content-type') ?? 'text/plain').send(await r.text())
  } catch (e) {
    res.status(502).json({ error: `HelloAsso injoignable : ${e.message}` })
  }
}
