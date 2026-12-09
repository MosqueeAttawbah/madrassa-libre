/** Noms des élèves : rose pour les filles, bleu pour les garçons (genre inconnu : couleur normale). */
export const genreClass = (genre: 'F' | 'M' | null | undefined) => (genre === 'F' ? 'text-fille' : genre === 'M' ? 'text-garcon' : '')
