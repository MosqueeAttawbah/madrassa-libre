-- Madrassa — 47 : nouveau mode de paiement « PAYPAL » (paiement en ligne).
-- Seul dans sa migration : une valeur d'énumération ajoutée ne peut servir qu'après validation de la transaction.
alter type public.mode_paiement add value if not exists 'PAYPAL';
