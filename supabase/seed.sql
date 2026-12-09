-- Données de démonstration (à exécuter APRÈS les migrations, dans le SQL Editor).
-- Les comptes (profiles) se créent via la fonction creer-compte, ou à la main — voir PROJET.md §5.

update public.parametres set nom_etablissement = 'Madrassa An-Nour', telephone_contact = '06 00 00 00 00' where id = 1;

insert into public.tarifs (annee_scolaire, rang_enfant, montant) values
  ('2026-2027', 1, 250), ('2026-2027', 2, 200), ('2026-2027', 3, 150);

with f as (
  insert into public.families (nom_famille, resp1_nom, resp1_prenom, resp1_lien, resp1_tel, email_principal, adresse_postale) values
    ('BENALI',  'BENALI',  'Karim',  'PERE', '06 11 22 33 44', 'k.benali@example.fr', '12 rue des Lilas'),
    ('HADDAD',  'HADDAD',  'Samira', 'MERE', '06 22 33 44 55', null,                  '3 avenue Foch'),
    ('MOUSSA',  'MOUSSA',  'Ibrahim','PERE', '07 33 44 55 66', 'moussa@example.fr',   null)
  returning id, nom_famille
)
insert into public.students (family_id, nom, prenom, date_naissance, genre)
select f.id, f.nom_famille, e.prenom, e.dn::date, e.g
from f join (values
  ('BENALI', 'Yasmine', '2015-03-02', 'F'), ('BENALI', 'Adam', '2017-09-14', 'M'),
  ('HADDAD', 'Ilyes',   '2016-01-20', 'M'),
  ('MOUSSA', 'Maryam',  '2014-06-11', 'F'), ('MOUSSA', 'Souleymane', '2016-11-30', 'M'), ('MOUSSA', 'Aïcha', '2019-02-05', 'F')
) as e(nom, prenom, dn, g) on e.nom = f.nom_famille;

insert into public.classes (nom_classe, annee_scolaire, creneau_defaut) values
  ('Débutant 1', '2026-2027', 'Samedi 9h–12h'),
  ('Coran Niveau 3', '2026-2027', 'Dimanche 9h–12h');

insert into public.class_students (class_id, student_id)
select c.id, s.id from public.students s
join public.classes c on c.nom_classe = case when s.date_naissance < '2016-01-01' then 'Coran Niveau 3' else 'Débutant 1' end;

-- Puis : select public.calculer_cotisations('2026-2027');  (en tant qu'admin connecté)
-- ou directement en SQL Editor (rôle postgres) :
insert into public.cotisations (family_id, annee_scolaire, montant_du)
select family_id, '2026-2027', case count(*) when 1 then 250 when 2 then 450 else 450 + (count(*) - 2) * 150 end
from public.students group by family_id;
