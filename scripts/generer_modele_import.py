"""Génère public/modele_import_madrassa.xlsx : le modèle Excel à compléter puis importer dans l'application.

Les en-têtes doivent rester alignés sur src/lib/import/excel.ts (reconnaissance sans accents ni « * »).
Usage : python scripts/generer_modele_import.py
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

SORTIE = Path(__file__).resolve().parent.parent / "public" / "modele_import_madrassa.xlsx"

FONT = "Arial"
VERT = "0F5C4A"
SABLE = "F6EEDB"
SAISIE = "FFFDE7"      # jaune très pâle : cellules à remplir
GRIS = "7A7A7A"
fin = Side(style="thin", color="D9D3C4")
BORD = Border(left=fin, right=fin, top=fin, bottom=fin)

LIGNE_TITRE, LIGNE_ENTETE, LIGNE_EXEMPLE, PREMIERE = 1, 2, 3, 4


def feuille(wb, nom, titre, colonnes, exemple, nb_lignes):
    """colonnes : liste de (en-tête, largeur, format, commentaire)."""
    ws = wb.create_sheet(nom)
    ws.sheet_view.showGridLines = False
    der = get_column_letter(len(colonnes))
    ws.merge_cells(f"A{LIGNE_TITRE}:{der}{LIGNE_TITRE}")
    c = ws.cell(LIGNE_TITRE, 1, titre)
    c.font = Font(name=FONT, size=11, bold=True, color=VERT)
    c.fill = PatternFill("solid", fgColor=SABLE)
    c.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[LIGNE_TITRE].height = 36

    for j, (entete, largeur, fmt, note) in enumerate(colonnes, start=1):
        h = ws.cell(LIGNE_ENTETE, j, entete)
        h.font = Font(name=FONT, bold=True, color="FFFFFF")
        h.fill = PatternFill("solid", fgColor=VERT)
        h.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        h.border = BORD
        if note:
            h.comment = Comment(note, "Madrassa")
        ws.column_dimensions[get_column_letter(j)].width = largeur

        ex = ws.cell(LIGNE_EXEMPLE, j, exemple[j - 1])
        ex.font = Font(name=FONT, italic=True, color=GRIS)
        ex.number_format = "@"
        ex.border = BORD

        for i in range(PREMIERE, PREMIERE + nb_lignes):
            cell = ws.cell(i, j)
            cell.number_format = fmt
            cell.fill = PatternFill("solid", fgColor=SAISIE)
            cell.border = BORD
            cell.font = Font(name=FONT)
    ws.row_dimensions[LIGNE_ENTETE].height = 32
    ws.freeze_panes = f"A{PREMIERE}"
    return ws


def liste(ws, valeurs_ou_formule, plage, message):
    dv = DataValidation(type="list", formula1=valeurs_ou_formule, allow_blank=True, showErrorMessage=True,
                        errorTitle="Valeur non prévue", error=message)
    ws.add_data_validation(dv)
    dv.add(plage)


wb = Workbook()
wb.remove(wb.active)

# ------------------------------------------------------------------ Mode d'emploi
me = wb.create_sheet("Mode d'emploi")
me.sheet_view.showGridLines = False
me.column_dimensions["A"].width = 4
me.column_dimensions["B"].width = 110
lignes = [
    ("Import des utilisateurs — Madrassa", "titre"),
    ("", None),
    ("1. Remplissez les feuilles dans cet ordre : Équipe → Classes → Familles → Élèves → Paiements (paiements déjà reçus depuis la rentrée).", None),
    ("2. Écrivez uniquement dans les cellules jaunes, à partir de la ligne 4. Les colonnes marquées * sont obligatoires.", None),
    ("3. La ligne 3 (grise, en italique, commençant par « ex. ») est un exemple : elle est ignorée à l'import, ne la modifiez pas.", None),
    ("4. Dans l'application : Administration → Import Excel → choisir ce fichier. Les erreurs sont listées ligne par ligne avant tout import.", None),
    ("", None),
    ("Règles importantes", "section"),
    ("• Code famille : un code unique par foyer (ex. F001, F002…). Il relie les élèves à leur famille. Deux foyers peuvent porter le même nom (deux familles BENALI) : seul le code les distingue.", None),
    ("• Noms différents : « Nom du foyer » est libre (ex. BENALI / DIALLO). Indiquez le nom propre de chaque responsable (Resp. 1 nom, Resp. 2 nom) et celui de l'enfant s'il diffère du responsable 1.", None),
    ("• Accents et majuscules sans importance : « Ines » et « Inès », « coran niveau 1 » et « Coran Niveau 1 » sont reconnus comme identiques.", None),
    ("• Comptes famille : l'identifiant de connexion est l'e-mail de la famille ; sans e-mail, c'est le code famille (ex. F012).", None),
    ("• Comptes de l'équipe (professeurs, secrétariat) : l'identifiant est l'e-mail.", None),
    ("• Les mots de passe provisoires sont générés par l'application, qui fournit à la fin un fichier « identifiants » à distribuer.", None),
    ("• Le professeur d'une classe est désigné par son e-mail, qui doit figurer dans la feuille Équipe (ou avoir déjà un compte).", None),
    ("• La classe d'un élève doit porter exactement le nom indiqué dans la feuille Classes (liste déroulante proposée).", None),
    ("• Téléphones : format libre (06 12 34 56 78). Dates : JJ/MM/AAAA. Heures : HH:MM.", None),
    ("• Ré-importer le même fichier ne crée pas de doublon : les familles sont reconnues par leur code, les élèves par famille + prénom.", None),
    ("", None),
    ("• Paiements : saisissez ceux déjà reçus avant la mise en service (chèques, espèces…). Ils s'ajoutent au solde de chaque famille, sans notification. Un ré-import ne crée pas de doublon.", None),
    ("", None),
    ("Cotisations (calcul automatique)", "section"),
    ("Le montant annuel dû par chaque famille est calculé automatiquement selon le nombre d'enfants actifs :", None),
    ("1 enfant = 170 €   ·   2 enfants = 340 €   ·   3 enfants = 510 €   ·   4 enfants et plus = 660 €", "bareme"),
    ("Ce barème se modifie dans l'application : Administration → Cotisations. Rien à saisir dans ce fichier.", None),
    ("", None),
    ("Légende", "section"),
    ("Cellule jaune : à remplir", "jaune"),
    ("Ligne grise en italique : exemple (ignorée)", "gris"),
]
for i, (texte, style) in enumerate(lignes, start=1):
    c = me.cell(i, 2, texte)
    c.font = Font(name=FONT, size=10)
    c.alignment = Alignment(wrap_text=True, vertical="center")
    if style == "titre":
        c.font = Font(name=FONT, size=16, bold=True, color=VERT)
        me.row_dimensions[i].height = 28
    elif style == "section":
        c.font = Font(name=FONT, size=12, bold=True, color=VERT)
        me.row_dimensions[i].height = 22
    elif style == "bareme":
        c.font = Font(name=FONT, size=11, bold=True)
        c.fill = PatternFill("solid", fgColor=SABLE)
    elif style == "jaune":
        c.fill = PatternFill("solid", fgColor=SAISIE)
        c.border = BORD
    elif style == "gris":
        c.font = Font(name=FONT, size=10, italic=True, color=GRIS)
        c.border = BORD

# ------------------------------------------------------------------ Équipe
eq = feuille(wb, "Équipe",
             "Professeurs, secrétariat et administrateurs. Un compte (identifiant = e-mail) sera créé pour chaque ligne.",
             [("Rôle*", 16, "@", "Professeur, Secrétariat ou Administrateur"),
              ("Prénom*", 18, "@", None), ("Nom*", 20, "@", None),
              ("E-mail*", 32, "@", "Sert d'identifiant de connexion"), ("Téléphone", 18, "@", None)],
             ["ex. Professeur", "Youssef", "BENYAHIA", "y.benyahia@exemple.fr", "06 10 00 00 01"], 40)
liste(eq, '"Professeur,Secrétariat,Administrateur"', f"A{PREMIERE}:A{PREMIERE + 39}", "Choisissez Professeur, Secrétariat ou Administrateur.")

# ------------------------------------------------------------------ Classes
cl = feuille(wb, "Classes",
             "Classes de l'année. Le professeur est désigné par son e-mail (feuille Équipe).",
             [("Nom de la classe*", 26, "@", "Nom exact, réutilisé dans la feuille Élèves"),
              ("E-mail du professeur", 32, "@", "Doit figurer dans la feuille Équipe"),
              ("Jour", 14, "@", None), ("Heure début", 13, "hh:mm", "Format HH:MM, ex. 09:00"), ("Heure fin", 13, "hh:mm", "Format HH:MM, ex. 12:00")],
             ["ex. Coran Niveau 1", "y.benyahia@exemple.fr", "Samedi", "09:00", "12:00"], 40)
liste(cl, '"Lundi,Mardi,Mercredi,Jeudi,Vendredi,Samedi,Dimanche"', f"C{PREMIERE}:C{PREMIERE + 39}", "Choisissez un jour de la semaine.")
dv = DataValidation(type="list", formula1=f"='Équipe'!$D${PREMIERE}:$D${PREMIERE + 39}", allow_blank=True, showErrorMessage=False)
cl.add_data_validation(dv)
dv.add(f"B{PREMIERE}:B{PREMIERE + 39}")

# ------------------------------------------------------------------ Familles
fa = feuille(wb, "Familles",
             "Un foyer par ligne. Le code famille (unique) relie les élèves à leur famille. Sans e-mail, il sert d'identifiant de connexion.",
             [("Code famille*", 14, "@", "Unique, ex. F001. Deux foyers peuvent porter le même nom : c'est le code qui les distingue."), ("Nom du foyer*", 22, "@", "Ex. BENALI, ou BENALI / DIALLO si les parents ont des noms différents"),
              ("Resp. 1 prénom*", 17, "@", None), ("Resp. 1 nom", 17, "@", "Si différent du nom de famille"),
              ("Resp. 1 lien", 12, "@", "Père, Mère, Tuteur ou Autre"), ("Resp. 1 téléphone*", 18, "@", None),
              ("Resp. 2 prénom", 17, "@", None), ("Resp. 2 nom", 17, "@", "À remplir si différent du nom du foyer (ex. nom de la mère)"), ("Resp. 2 lien", 12, "@", None),
              ("Resp. 2 téléphone", 18, "@", None), ("E-mail", 30, "@", "Identifiant de connexion de la famille"),
              ("Adresse", 36, "@", None), ("Créer un compte (Oui/Non)", 14, "@", "Oui par défaut")],
             ["ex. F001", "BENALI / DIALLO", "Karim", "BENALI", "Père", "06 11 22 33 44", "Awa", "DIALLO", "Mère", "07 01 12 34 56",
              "benali@exemple.fr", "12 rue des Oliviers, 75020 Paris", "Oui"], 150)
for col in ("E", "I"):
    liste(fa, '"Père,Mère,Tuteur,Autre"', f"{col}{PREMIERE}:{col}{PREMIERE + 149}", "Choisissez Père, Mère, Tuteur ou Autre.")
liste(fa, '"Oui,Non"', f"M{PREMIERE}:M{PREMIERE + 149}", "Répondez Oui ou Non.")

# ------------------------------------------------------------------ Élèves
el = feuille(wb, "Élèves",
             "Un élève par ligne. Le code famille doit exister dans la feuille Familles ; la classe dans la feuille Classes.",
             [("Code famille*", 14, "@", "Code de la feuille Familles"), ("Prénom*", 18, "@", None),
              ("Nom (si différent)", 18, "@", "Vide = nom du responsable 1. À remplir si l'enfant porte un autre nom (ex. celui de la mère)."),
              ("Date de naissance (JJ/MM/AAAA)", 18, "dd/mm/yyyy", None), ("Genre (F/M)", 11, "@", None), ("Classe", 26, "@", "Liste des classes")],
             ["ex. F001", "Yasmine", "", "14/03/2015", "F", "Coran Niveau 1"], 350)
liste(el, '"F,M"', f"E{PREMIERE}:E{PREMIERE + 349}", "F (fille) ou M (garçon).")
for col, ref in (("A", f"='Familles'!$A${PREMIERE}:$A${PREMIERE + 149}"), ("F", f"='Classes'!$A${PREMIERE}:$A${PREMIERE + 39}")):
    dv = DataValidation(type="list", formula1=ref, allow_blank=True, showErrorMessage=False)
    el.add_data_validation(dv)
    dv.add(f"{col}{PREMIERE}:{col}{PREMIERE + 349}")

# ------------------------------------------------------------------ Paiements
pa = feuille(wb, "Paiements",
             "Paiements déjà reçus depuis la rentrée (avant la mise en service). Un paiement par ligne. Aucune notification n'est envoyée aux familles.",
             [("Code famille*", 14, "@", "Code de la feuille Familles"),
              ("Date du paiement*", 16, "dd/mm/yyyy", "JJ/MM/AAAA, pas dans le futur"),
              ("Montant*", 12, "0.00", "En euros, ex. 170 ou 85,50"),
              ("Mode de paiement*", 18, "@", "Espèces, Chèque, Virement ou CB"),
              ("N° de chèque", 16, "@", "Pour un chèque (facultatif)"),
              ("Encaissé par", 20, "@", "Nom de la personne (facultatif)"),
              ("Note", 30, "@", None)],
             ["ex. F001", "15/09/2026", "170,00", "Chèque", "1234567", "Samia", "1er versement"], 400)
liste(pa, '"Espèces,Chèque,Virement,CB"', f"D{PREMIERE}:D{PREMIERE + 399}", "Choisissez Espèces, Chèque, Virement ou CB.")
dv = DataValidation(type="list", formula1=f"='Familles'!$A${PREMIERE}:$A${PREMIERE + 149}", allow_blank=True, showErrorMessage=False)
pa.add_data_validation(dv)
dv.add(f"A{PREMIERE}:A{PREMIERE + 399}")
wb.active = 0
SORTIE.parent.mkdir(parents=True, exist_ok=True)
wb.save(SORTIE)
print(f"Modèle généré : {SORTIE}")
