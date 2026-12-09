-- =============================================================================
-- Madrassa — 7 : nouveau mode de paiement « HELLOASSO » (paiement en ligne).
-- Isolé dans sa propre migration : une valeur d'enum ajoutée ne peut pas être utilisée
-- dans la même transaction que son ajout.
-- =============================================================================
alter type public.mode_paiement add value if not exists 'HELLOASSO';
