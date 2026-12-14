/* Contrôleur principal de la vue 2D :
   gère l'ouverture/fermeture du panneau (.mode-2d), la synchronisation avec la colonne
   de gauche, le chargement des données depuis l'API et les contrôles d'interface. */
import { TBM_CONFIG } from '../config.js';
import { fetchJson } from '../http.js';
import {
  appliquerCouleursEtTailles, conditionSelectionnee, conditionsMultiSelectionnees,
  creerInstanceCytoscape, etat2D, mettreAJourResume2D, parId, voiesSelectionnees, vueSelectionnee
} from './rendu.js';
import { brancherBarreCuration, synchroniserInterfaceCuration } from './curation.js';
import { brancherBarreFlux } from './flux.js';
import { brancherClicsCytoscape, dessinerGraphe2D } from './graphe.js';

function construireUrlMesures() {
  const multi = conditionsMultiSelectionnees();
  const params = new URLSearchParams({ vue: vueSelectionnee() });
  if (multi.length >= 2) {
    params.set('conditions', multi.join(','));
  } else if (multi.length === 1) {
    params.set('condition', multi[0]);
  } else {
    const condition = conditionSelectionnee();
    if (condition) params.set('condition', condition);
  }
  return `${etat2D.urlMesures}?${params.toString()}`;
}

function rechargerMesures2D() {
  if (!etat2D.initialise || !etat2D.cy) return;
  fetchJson(construireUrlMesures()).then((donnees) => {
    etat2D.mesuresJeu = donnees;
    appliquerCouleursEtTailles();
    const nbMetabolites = etat2D.cy.nodes('[node_type = "metabolite"]').length;
    const nbReactions = etat2D.cy.nodes('[node_type = "reaction"]').length;
    mettreAJourResume2D(nbMetabolites, nbReactions, etat2D.cy.edges().length);
  });
}

function brancherControles2D() {
  ['reseau2d-mode', 'reseau2d-disposition', 'reseau2d-masquer-cofacteurs', 'reseau2d-pmeo-seulement'].forEach((id) => {
    parId(id).addEventListener('change', dessinerGraphe2D);
  });

  ['reseau2d-couleur', 'reseau2d-taille'].forEach((id) => {
    parId(id).addEventListener('change', appliquerCouleursEtTailles);
  });

  parId('reseau2d-recentrer').addEventListener('click', () => {
    if (etat2D.cy) etat2D.cy.fit(undefined, 35);
  });

  parId('reseau2d-export-png').addEventListener('click', () => {
    if (!etat2D.cy) return;
    const lien = document.createElement('a');
    lien.href = etat2D.cy.png({ full: true, scale: 2, bg: '#ffffff' });
    lien.download = `pmeo_${voiesSelectionnees().join('_')}.png`;
    lien.click();
  });

  parId('reseau2d-recherche').addEventListener('input', (e) => {
    if (!etat2D.cy) return;
    const requete = e.target.value.trim().toLowerCase();
    etat2D.cy.elements().removeClass('highlighted dimmed');
    if (!requete) return;

    const correspondances = etat2D.cy.nodes().filter((noeud) => {
      const mesure = noeud.data('measurement');
      const texteNoeud = [
        noeud.id(),
        noeud.data('full_name') || '',
        noeud.data('display_label') || '',
        mesure ? mesure.metabolite_name : '',
        (noeud.data('genes_pmeo') || []).join(' '),
        (noeud.data('ko_ids') || []).join(' ')
      ].join(' ').toLowerCase();
      return texteNoeud.includes(requete);
    });

    if (correspondances.length) {
      etat2D.cy.elements().difference(correspondances.closedNeighborhood()).addClass('dimmed');
      correspondances.addClass('highlighted');
      etat2D.cy.animate({ fit: { eles: correspondances, padding: 80 } }, { duration: 250 });
    }
  });

  const menuExport = document.querySelector('.menu-export');
  if (menuExport) {
    menuExport.querySelectorAll('button, a').forEach((entree) => {
      entree.addEventListener('click', () => { menuExport.open = false; });
    });
  }
}

function chargerReseau2D() {
  if (etat2D.initialise || etat2D.chargement) return;
  const onglet = parId('tab-network');
  if (!onglet || typeof window.cytoscape !== 'function') return;

  Object.assign(etat2D, {
    urlGraphe: onglet.dataset.keggUrl,
    urlMesures: onglet.dataset.measurementsUrl,
    urlCuration: onglet.dataset.curationUrl,
    urlStoechiometrie: onglet.dataset.stoichUrl,
    chargement: true
  });
  parId('reseau2d-resume').textContent = gettext("Chargement du réseau métabolique KEGG et des mesures...");
  etat2D.redessiner = dessinerGraphe2D;

  Promise.all([
    fetchJson(etat2D.urlGraphe),
    fetchJson(construireUrlMesures()),
    etat2D.urlCuration ? fetchJson(etat2D.urlCuration).catch(() => ({ curations: [] })) : Promise.resolve({ curations: [] })
  ])
    .then(([graphe, mesures, donneesCuration]) => {
      etat2D.grapheKegg = graphe;
      etat2D.mesuresJeu = mesures;
      etat2D.curations = (donneesCuration && donneesCuration.curations) || [];

      synchroniserInterfaceCuration();
      creerInstanceCytoscape(brancherClicsCytoscape);

      const conditions = (etat2D.mesuresJeu && etat2D.mesuresJeu.summary && etat2D.mesuresJeu.summary.conditions) || [];
      if (!conditions.length) {
        parId('reseau2d-couleur').value = 'default';
        parId('reseau2d-taille').value = 'degree';
      }

      brancherControles2D();
      brancherBarreCuration();
      brancherBarreFlux();

      etat2D.initialise = true;
      etat2D.chargement = false;
      dessinerGraphe2D();
    })
    .catch((err) => {
      etat2D.chargement = false;
      parId('reseau2d-resume').textContent = gettext("Impossible de charger le réseau : ") + err.message;
    });
}

function afficherReseau2D() {
  if (!etat2D.initialise) {
    chargerReseau2D();
  } else if (etat2D.cy) {
    etat2D.cy.resize();
    etat2D.cy.fit(undefined, 35);
  }
}

export function initialiserReseau2D(api3D) {
  const labo = parId('labo');
  const boutonOuvrir = parId('ouvrir-2d');
  const panneau2D = parId('tab-network');
  if (!labo || !boutonOuvrir || !panneau2D) return;

  const scene = parId('scene');
  const vueFigure = parId('vue-figure');
  const barreRecherche = document.querySelector('.barre-reseau');
  const boutonsOutils = document.querySelectorAll('.outil');
  const selectVoie = parId('filtre-voie');
  const selectVoie2 = parId('filtre-voie-2');
  const selectCondition = parId('cond-comparee');
  const texteInfoVue = parId('info-vue-2d');

  const texteModeVue = () => {
    const vue = vueSelectionnee();
    if (vue === 'cmp') {
      return gettext('Comparaison des deux conditions : tous les métabolites mesurés, colorés selon leur log2FC.');
    }
    const libelle = parId(vue === 'ref' ? 'lib-ref' : 'lib-cond');
    return (libelle ? libelle.textContent : '') + gettext(' : seuls les métabolites significativement plus abondants dans cette condition sont colorés.');
  };

  const memoriserOngletFormulaires = (valeur) => {
    document.querySelectorAll('.champ-onglet').forEach((champ) => { champ.value = valeur; });
  };

  const rafraichirMesures = () => {
    if (texteInfoVue) texteInfoVue.textContent = texteModeVue();
    if (!panneau2D.hidden) rechargerMesures2D();
  };

  const synchroniserVoie2 = () => {
    if (!selectVoie || !selectVoie2) return;
    if (selectVoie2.options.length <= 1 && selectVoie.options.length > 1) {
      Array.from(selectVoie.options).slice(1).forEach((opt) => {
        selectVoie2.appendChild(opt.cloneNode(true));
      });
    }
    selectVoie2.disabled = selectVoie.value === '-1';
    if (selectVoie2.disabled) selectVoie2.value = '-1';
  };

  const redessinerSiVisible = () => {
    synchroniserVoie2();
    if (!panneau2D.hidden && etat2D.initialise && etat2D.cy) dessinerGraphe2D();
  };

  document.querySelectorAll('input[name="vue"]').forEach((radio) => {
    radio.addEventListener('change', rafraichirMesures);
  });
  if (selectCondition) selectCondition.addEventListener('change', rafraichirMesures);
  const caseMulti = parId('opt-multi-conds');
  const listeMulti = parId('liste-multi-conds');
  if (caseMulti) caseMulti.addEventListener('change', rafraichirMesures);
  if (listeMulti) listeMulti.addEventListener('change', rafraichirMesures);
  if (selectVoie) selectVoie.addEventListener('change', redessinerSiVisible);
  if (selectVoie2) selectVoie2.addEventListener('change', redessinerSiVisible);

  const ouvrirVue2D = () => {
    if (typeof window.cytoscape !== 'function') {
      const info = parId('info-reseau');
      if (info) info.textContent = gettext('Cytoscape.js n’a pas pu être chargé (connexion Internet nécessaire).');
      return;
    }
    if (api3D && selectVoie && selectVoie.value === '-1') {
      const idxDefaut = api3D.indexVoieParId(TBM_CONFIG.reseau2d.defaultPathwayId);
      if (idxDefaut !== null) api3D.choisirVoie(idxDefaut);
    }
    scene.hidden = true;
    vueFigure.hidden = true;
    barreRecherche.hidden = true;
    panneau2D.hidden = false;
    labo.classList.add('mode-2d');
    memoriserOngletFormulaires('2d');
    boutonsOutils.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    boutonOuvrir.setAttribute('aria-pressed', 'true');
    afficherReseau2D();
    synchroniserVoie2();
    if (texteInfoVue) texteInfoVue.textContent = texteModeVue();
  };

  const fermerVue2D = () => {
    panneau2D.hidden = true;
    barreRecherche.hidden = false;
    labo.classList.remove('mode-2d');
    memoriserOngletFormulaires('');
    boutonOuvrir.setAttribute('aria-pressed', 'false');
  };

  boutonOuvrir.addEventListener('click', ouvrirVue2D);
  boutonsOutils.forEach((bouton) => {
    bouton.addEventListener('click', () => {
      if (panneau2D.hidden) return;
      fermerVue2D();
      if (bouton.dataset.outil === 'reseau') {
        scene.hidden = false;
        vueFigure.hidden = true;
      }
    });
  });

  parId('fermer-2d').addEventListener('click', () => {
    const bouton3D = document.querySelector('.outil[data-outil="reseau"]');
    if (bouton3D) bouton3D.click();
    else {
      fermerVue2D();
      scene.hidden = false;
    }
  });

  if (new URLSearchParams(window.location.search).get('onglet') === '2d') {
    ouvrirVue2D();
  }
}
