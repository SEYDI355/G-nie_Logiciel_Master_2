"""Lecture simple de fichiers CSV (UTF-8 ou Windows/Excel, séparateur ; , ou tabulation)."""
import codecs
import csv

SEPARATEURS = [";", ",", "\t"]
NOMS_SEPARATEURS = {";": "point-virgule", ",": "virgule", "\t": "tabulation"}
TAILLE_MAX = 50 * 1024 * 1024


def detecter(octets):
    """Devine (encodage, séparateur, texte) d'après le début d'un fichier."""
    try:
        texte = codecs.getincrementaldecoder("utf-8-sig")().decode(octets, final=False)
        encodage = "utf-8-sig"
    except UnicodeDecodeError:                      # export Excel français, par exemple
        encodage = "cp1252"
        texte = codecs.getincrementaldecoder(encodage)(errors="replace").decode(octets, final=False)
    premiere = next((l for l in texte.splitlines() if l.strip()), "")
    separateur = max(SEPARATEURS, key=lambda s: premiere.count(s))
    if premiere.count(separateur) == 0:
        separateur = ","
    return encodage, separateur, texte


def verifier(nom, taille, debut, colonnes_min=2):
    """Lève ValueError (message en français) si le fichier n'est pas un CSV exploitable."""
    if not nom.lower().endswith(".csv"):
        raise ValueError("Le fichier doit avoir l’extension .csv.")
    if taille == 0:
        raise ValueError("Le fichier est vide.")
    if taille > TAILLE_MAX:
        raise ValueError("Le fichier dépasse 50 Mo.")
    if b"\x00" in debut:
        raise ValueError("Ce fichier ne semble pas être un fichier texte CSV.")
    encodage, separateur, texte = detecter(debut)
    lignes = [l for l in texte.splitlines() if l.strip()]
    if len(lignes) < 2:
        raise ValueError("Le fichier doit contenir une ligne d’en-tête et au moins une ligne de données.")
    if len(next(csv.reader([lignes[0]], delimiter=separateur))) < colonnes_min:
        raise ValueError("Le fichier doit avoir au moins 2 colonnes (séparées par ; , ou une tabulation).")


def lire(chemin, max_lignes=None):
    """Lit un CSV : lignes (les premières), nombre total de lignes non vides, nombre de colonnes."""
    with open(chemin, "rb") as f:
        encodage, separateur, _ = detecter(f.read(65536))
    lignes, total, colonnes = [], 0, 0
    with open(chemin, encoding=encodage, errors="replace", newline="") as f:
        for ligne in csv.reader(f, delimiter=separateur):
            if not any(c.strip() for c in ligne):
                continue
            total += 1
            colonnes = max(colonnes, len(ligne))
            if max_lignes is None or len(lignes) < max_lignes:
                lignes.append(ligne)
    return {"encodage": encodage, "separateur": separateur, "lignes": lignes, "n_lignes": total, "n_colonnes": colonnes}
