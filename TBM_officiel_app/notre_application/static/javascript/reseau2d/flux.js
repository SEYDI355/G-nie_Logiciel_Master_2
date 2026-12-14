/* Analyse de flux sur le graphe 2D :
   - recherche le plus court chemin orienté entre deux nœuds (en respectant les réactions réversibles),
   - permet de simuler l'inactivation (knock-out) d'enzymes ou métabolites pour tester la robustesse,
   - déclenche le téléchargement CSV de la matrice stœchiométrique des voies affichées. */
import { echapperHtml, etat2D, parId, voiesSelectionnees } from './rendu.js';

function nomNoeud(identifiant) {
  if (!etat2D.cy) return identifiant;
  const noeud = etat2D.cy.getElementById(identifiant);
  if (!noeud || !noeud.length) return identifiant;
  return noeud.data('display_label') || noeud.data('full_name') || noeud.data('label') || identifiant;
}

/* Parcours en largeur (BFS) orienté respectant la réversibilité et excluant les nœuds en knock-out. */
function chercherCheminOriente(idDepart, idArrivee, exclus) {
  if (!etat2D.cy || !idDepart || !idArrivee || idDepart === idArrivee) return null;
  if (exclus.has(idDepart) || exclus.has(idArrivee)) return null;
  if (!etat2D.cy.getElementById(idDepart).length || !etat2D.cy.getElementById(idArrivee).length) return null;

  const adjacence = {};
  etat2D.cy.edges().forEach((arete) => {
    const source = arete.source().id();
    const cible = arete.target().id();
    if (exclus.has(source) || exclus.has(cible)) return;

    if (!adjacence[source]) adjacence[source] = [];
    adjacence[source].push({ vers: cible, idArete: arete.id() });

    const reversible = Boolean(
      arete.data('reversible') || arete.source().data('reversible') || arete.target().data('reversible')
    );
    if (reversible) {
      if (!adjacence[cible]) adjacence[cible] = [];
      adjacence[cible].push({ vers: source, idArete: arete.id() });
    }
  });

  const file = [idDepart];
  const visites = new Set([idDepart]);
  const predecesseurs = {};

  while (file.length) {
    const courant = file.shift();
    if (courant === idArrivee) {
      const noeuds = [idArrivee];
      const aretes = [];
      let curseur = courant;
      while (predecesseurs[curseur]) {
        aretes.push(predecesseurs[curseur].idArete);
        curseur = predecesseurs[curseur].depuis;
        noeuds.push(curseur);
      }
      return { noeuds: noeuds.reverse(), aretes: aretes.reverse() };
    }

    (adjacence[courant] || []).forEach((etape) => {
      if (!visites.has(etape.vers)) {
        visites.add(etape.vers);
        predecesseurs[etape.vers] = { depuis: courant, idArete: etape.idArete };
        file.push(etape.vers);
      }
    });
  }
  return null;
}

export function effacerCheminSurligne() {
  if (!etat2D.cy) return;
  etat2D.cy.elements().removeClass('path-hit dimmed');
  const zoneResultat = parId('flux-resultat');
  if (zoneResultat) zoneResultat.innerHTML = '';
}

export function lancerAnalyseChemin() {
  if (!etat2D.cy) return;
  const champSource = parId('flux-depart');
  const champCible = parId('flux-arrivee');
  const source = ((champSource && champSource.value) || '').trim();
  const cible = ((champCible && champCible.value) || '').trim();
  const zoneResultat = parId('flux-resultat');
  if (!source || !cible) return;

  etat2D.cy.elements().removeClass('path-hit highlighted dimmed');
  const knockouts = etat2D.knockouts || new Set();
  const chemin = chercherCheminOriente(source, cible, knockouts);

  if (!chemin) {
    const cheminSansKo = knockouts.size ? chercherCheminOriente(source, cible, new Set()) : null;
    if (cheminSansKo && zoneResultat) {
      zoneResultat.innerHTML =
        `<span class="badge flux-badge flux-cut">${echapperHtml(gettext("Voie coupée par le knock-out !"))}</span> ` +
        echapperHtml(gettext("Aucun chemin alternatif disponible sans les enzymes inactivées."));
    } else if (zoneResultat) {
      zoneResultat.innerHTML =
        `<span class="muted">${echapperHtml(gettext("Aucun chemin orienté trouvé entre ces deux nœuds dans la vue affichée."))}</span>`;
    }
    return;
  }

  let selection = etat2D.cy.collection();
  chemin.noeuds.forEach((id) => {
    selection = selection.union(etat2D.cy.getElementById(id));
  });
  chemin.aretes.forEach((id) => {
    selection = selection.union(etat2D.cy.getElementById(id));
  });
  etat2D.cy.elements().difference(selection).addClass('dimmed');
  selection.addClass('path-hit');
  etat2D.cy.animate({ fit: { eles: selection, padding: 60 } }, { duration: 250 });

  if (zoneResultat) {
    const badge = knockouts.size
      ? `<span class="badge flux-badge flux-alt">${echapperHtml(gettext("Route alternative (robuste au KO)"))}</span> `
      : `<span class="badge flux-badge flux-ok">${echapperHtml(gettext("Chemin trouvé"))} (${chemin.aretes.length} ${echapperHtml(gettext("étapes"))})</span> `;
    const etapes = chemin.noeuds.map((id) => `<b>${echapperHtml(nomNoeud(id))}</b>`).join(' → ');
    zoneResultat.innerHTML = badge + etapes;
  }
}

function afficherListeKnockouts() {
  const zone = parId('flux-liste-ko');
  if (!zone) return;

  const ids = Array.from(etat2D.knockouts || []);
  if (!ids.length) {
    zone.innerHTML = `<span class="muted">${echapperHtml(gettext("Aucun knock-out simulé."))}</span>`;
    return;
  }

  zone.innerHTML = ids.map((id) =>
    `<span class="pill ko-pill">${echapperHtml(nomNoeud(id))} ` +
    `<button type="button" class="btn-lien" data-un-ko="${echapperHtml(id)}">×</button></span>`
  ).join(' ');

  zone.querySelectorAll('[data-un-ko]').forEach((bouton) => {
    bouton.addEventListener('click', () => basculerKnockout(bouton.dataset.unKo));
  });
}

export function appliquerClassesKnockout() {
  if (!etat2D.cy) return;
  etat2D.cy.nodes().removeClass('ko-node');
  (etat2D.knockouts || new Set()).forEach((id) => {
    const noeud = etat2D.cy.getElementById(id);
    if (noeud && noeud.length) noeud.addClass('ko-node');
  });
  afficherListeKnockouts();
}

export function basculerKnockout(idNoeud) {
  if (etat2D.knockouts.has(idNoeud)) etat2D.knockouts.delete(idNoeud);
  else etat2D.knockouts.add(idNoeud);
  appliquerClassesKnockout();

  const champSource = parId('flux-depart');
  const champCible = parId('flux-arrivee');
  if (champSource && champSource.value && champCible && champCible.value) {
    lancerAnalyseChemin();
  }
}

export function htmlBoutonKnockoutInspecteur(donnees) {
  const estKo = etat2D.knockouts.has(donnees.id);
  const libelle = estKo
    ? gettext("Réactiver cet élément (annuler KO)")
    : gettext("Simuler knock-out (perturbation)");
  const classe = estKo ? 'btn btn-sm' : 'btn btn-secondaire btn-sm';
  return `<div class="net-actions net-actions-top"><button type="button" id="flux-btn-ko" class="${classe}">${echapperHtml(libelle)}</button></div>`;
}

export function brancherBoutonKnockoutInspecteur(donnees) {
  const bouton = parId('flux-btn-ko');
  if (!bouton) return;
  bouton.addEventListener('click', () => {
    basculerKnockout(donnees.id);
    bouton.textContent = etat2D.knockouts.has(donnees.id)
      ? gettext("Réactiver cet élément (annuler KO)")
      : gettext("Simuler knock-out (perturbation)");
  });
}

export function brancherBarreFlux() {
  const formulaire = parId('flux-form-chemin');
  if (formulaire) {
    formulaire.addEventListener('submit', (e) => {
      e.preventDefault();
      lancerAnalyseChemin();
    });
  }

  const boutonEffacer = parId('flux-effacer');
  if (boutonEffacer) {
    boutonEffacer.addEventListener('click', effacerCheminSurligne);
  }

  const boutonReinitKo = parId('flux-reinit-ko');
  if (boutonReinitKo) {
    boutonReinitKo.addEventListener('click', () => {
      etat2D.knockouts.clear();
      appliquerClassesKnockout();
      const champSource = parId('flux-depart');
      const champCible = parId('flux-arrivee');
      if (champSource && champSource.value && champCible && champCible.value) {
        lancerAnalyseChemin();
      }
    });
  }

  const boutonStoech = parId('reseau2d-export-stoech');
  if (boutonStoech && etat2D.urlStoechiometrie) {
    boutonStoech.addEventListener('click', () => {
      const voies = voiesSelectionnees().join(',');
      const champCofacteurs = parId('reseau2d-masquer-cofacteurs');
      const masquerCofacteurs = champCofacteurs && champCofacteurs.checked ? '1' : '0';
      window.location.href = `${etat2D.urlStoechiometrie}?pathways=${encodeURIComponent(voies)}&hide_currency=${masquerCofacteurs}`;
    });
  }

  afficherListeKnockouts();
}
