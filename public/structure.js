// Pages publiques (politique de confidentialité, notice RGPD) : remplit les informations de la structure
// (nom, association, adresse, contact) réglées dans l'application. Configuration publique générée au build.
(async () => {
  try {
    const conf = await (await fetch('/structure-config.json', { cache: 'no-store' })).json()
    if (!conf.supabaseUrl || !conf.anonKey) return
    const r = await fetch(`${conf.supabaseUrl}/rest/v1/rpc/structure_publique`, {
      method: 'POST', headers: { apikey: conf.anonKey, Authorization: `Bearer ${conf.anonKey}`, 'Content-Type': 'application/json' }, body: '{}',
    })
    if (!r.ok) return
    const s = await r.json()
    if (!s) return
    const valeurs = {
      nom: s.nom, association: s.association, adresse: s.adresse, telephone: s.telephone, email: s.email,
      responsable: [s.association || s.nom, s.adresse].filter(Boolean).join(', '),
      'nom-complet': [s.nom, s.association].filter(Boolean).join(' / '),
    }
    for (const el of document.querySelectorAll('[data-structure]')) {
      const v = valeurs[el.getAttribute('data-structure')]
      if (v) el.textContent = v
    }
    if (s.email) for (const a of document.querySelectorAll('a[data-structure-mail]')) {
      a.href = `mailto:${s.email}${a.getAttribute('data-structure-mail') ? `?subject=${encodeURIComponent(a.getAttribute('data-structure-mail'))}` : ''}`
      a.textContent = s.email
    }
    for (const el of document.querySelectorAll('[data-structure-si]')) el.hidden = !valeurs[el.getAttribute('data-structure-si')]
    if (s.nom) document.title += ` — ${s.nom}`
  } catch { /* hors ligne : textes génériques */ }
})()
