/* État partagé (etat2D), utilitaires DOM/formatage, styles Cytoscape.js
   et coloration / dimensionnement des métabolites de la vue 2D. */
import { STYLES_CYTOSCAPE, TBM_CONFIG } from '../config.js';

export const etat2D = {
  cy: null,
  grapheKegg: null,
  mesuresJeu: null,
  curations: [],
  knockouts: new Set(),
  initialise: false,
  chargement: false,
  redessiner: () => {},
  urlGraphe: '',
  urlMesures: '',
  urlCuration: '',
  urlStoechiometrie: ''
};

export const parId = (id) => document.getElementById(id);

export function voiesSelectionnees() {
  const select1 = parId('filtre-voie');
  if (!select1 || select1.options.length <= 1) {
    return [TBM_CONFIG.reseau2d.defaultPathwayId];
  }
  if (select1.value === '-1') return ['ALL'];

  const option1 = select1.options[select1.selectedIndex];
  const voie1 = (option1 && option1.dataset && option1.dataset.keggId) || TBM_CONFIG.reseau2d.defaultPathwayId;
  const resultat = [voie1];

  const select2 = parId('filtre-voie-2');
  if (select2 && select2.value !== '-1') {
    const option2 = select2.options[select2.selectedIndex];
    const voie2 = option2 && option2.dataset && option2.dataset.keggId;
    if (voie2 && voie2 !== voie1) resultat.push(voie2);
  }
  return resultat;
}

export const voiePrincipale = () => voiesSelectionnees()[0];

export function conditionSelectionnee() {
  const select = parId('cond-comparee');
  return (select && select.value) || '';
}

export function conditionsMultiSelectionnees() {
  const caseMulti = parId('opt-multi-conds');
  const liste = parId('liste-multi-conds');
  if (!caseMulti || !caseMulti.checked || !liste) return [];
  return Array.from(liste.querySelectorAll('input[type="checkbox"]:checked')).map((c) => c.value);
}

export function vueSelectionnee() {
  const radio = document.querySelector('input[name="vue"]:checked');
  return radio ? radio.value : 'cmp';
}

export function echapperHtml(texte) {
  return String(texte == null ? '' : texte)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const blocChamp = (libelle, valeurHtml) =>
  `<div class="net-kv"><strong>${echapperHtml(libelle)}</strong>${valeurHtml}</div>`;

export function afficherMessageCuration(texte, estErreur) {
  const zone = parId('curation-message');
  if (!zone) return;
  zone.textContent = texte || '';
  zone.className = estErreur ? 'error net-note' : 'muted net-note';
}

export function formaterNombre(valeur, decimales = 2) {
  if (valeur === null || valeur === undefined || isNaN(valeur)) return '—';
  return Number(valeur).toFixed(decimales);
}

export function formaterScientifique(valeur) {
  if (valeur === null || valeur === undefined || isNaN(valeur)) return '—';
  const nombre = Number(valeur);
  return nombre < 0.001 && nombre > 0 ? nombre.toExponential(2) : nombre.toFixed(4);
}

function interpolerCouleur(hexA, hexB, ratio) {
  const t = Math.max(0, Math.min(1, ratio));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function couleurSequentielle(valeur, minVal, maxVal) {
  const t = maxVal === minVal ? 0.65 : (valeur - minVal) / (maxVal - minVal);
  return t < 0.5
    ? interpolerCouleur('#fef08a', '#f97316', t * 2)
    : interpolerCouleur('#f97316', '#991b1b', (t - 0.5) * 2);
}

function couleurDivergente(valeur, maxAbs) {
  const limite = maxAbs > 0 ? maxAbs : 1;
  const bornee = Math.max(-limite, Math.min(limite, valeur));
  return bornee >= 0
    ? interpolerCouleur('#f8fafc', '#dc2626', bornee / limite)
    : interpolerCouleur('#f8fafc', '#2563eb', Math.abs(bornee) / limite);
}

export function creerInstanceCytoscape(apresCreation) {
  etat2D.cy = window.cytoscape({
    container: parId('reseau2d-canvas'),
    style: STYLES_CYTOSCAPE
  });
  if (apresCreation) apresCreation();
}

function calculerBornesNoeuds(metabolNoeuds, mesures) {
  const valeurs = [];
  const log2fcs = [];
  const degres = [];
  const centralites = [];

  metabolNoeuds.forEach((noeud) => {
    const mesure = mesures[noeud.id()];
    if (mesure) {
      if (mesure.value !== null && mesure.value !== undefined) valeurs.push(Number(mesure.value));
      if (mesure.log2fc !== null && mesure.log2fc !== undefined) log2fcs.push(Number(mesure.log2fc));
    }
    degres.push(Number(noeud.data('degree') || 1));
    centralites.push(Number(noeud.data('betweenness') || 0));
  });

  return {
    minVal: valeurs.length ? Math.min(...valeurs) : 0,
    maxVal: valeurs.length ? Math.max(...valeurs) : 1,
    maxAbsFc: log2fcs.length ? Math.max(...log2fcs.map(Math.abs)) : 2,
    maxDegre: degres.length ? Math.max(...degres) : 1,
    maxCentralite: centralites.length ? Math.max(...centralites) : 0.01,
    nbVal: valeurs.length,
    nbFc: log2fcs.length
  };
}

function calculerCouleurNoeud(modeCouleur, estMesure, abondance, fc, centralite, bornes, palette) {
  if (modeCouleur === 'value') {
    return abondance !== null && abondance !== undefined
      ? couleurSequentielle(Number(abondance), bornes.minVal, bornes.maxVal)
      : palette.unmeasured;
  }
  if (modeCouleur === 'log2fc') {
    return fc !== null && fc !== undefined
      ? couleurDivergente(Number(fc), bornes.maxAbsFc)
      : palette.unmeasured;
  }
  if (modeCouleur === 'betweenness') {
    return couleurSequentielle(centralite, 0, bornes.maxCentralite || 1);
  }
  return estMesure ? palette.measured : palette.inferred;
}

function calculerTailleNoeud(modeTaille, abondance, fc, degre, bornes) {
  if (modeTaille === 'value' && abondance !== null && abondance !== undefined) {
    const ratio = bornes.maxVal === bornes.minVal ? 0.6 : (Number(abondance) - bornes.minVal) / (bornes.maxVal - bornes.minVal);
    return 18 + ratio * 30;
  }
  if (modeTaille === 'log2fc' && fc !== null && fc !== undefined) {
    const ratio = bornes.maxAbsFc > 0 ? Math.abs(Number(fc)) / bornes.maxAbsFc : 0.5;
    return 18 + ratio * 30;
  }
  if (modeTaille === 'degree') {
    return 18 + (degre / (bornes.maxDegre || 1)) * 28;
  }
  return modeTaille === 'fixed' ? 22 : 15;
}

export function appliquerCouleursEtTailles() {
  if (!etat2D.cy) return;

  const modeCouleur = parId('reseau2d-couleur').value;
  const modeTaille = parId('reseau2d-taille').value;
  const mesures = (etat2D.mesuresJeu && etat2D.mesuresJeu.measurements) || {};
  const metabolNoeuds = etat2D.cy.nodes('[node_type = "metabolite"]');
  const bornes = calculerBornesNoeuds(metabolNoeuds, mesures);
  const palette = TBM_CONFIG.reseau2d.colors;

  etat2D.cy.batch(() => {
    metabolNoeuds.forEach((noeud) => {
      const mesure = mesures[noeud.id()] || null;
      const abondance = mesure ? mesure.value : null;
      const fc = mesure ? mesure.log2fc : null;
      const estMesure = mesure !== null && ((abondance !== null && abondance !== undefined) || (fc !== null && fc !== undefined));

      noeud.data('measurement', mesure);
      noeud.data('quant_value', abondance);
      noeud.data('log2fc', fc);
      noeud.data('evidence_status', estMesure ? 'measured' : 'inferred_kegg');

      const libelleBase = noeud.data('label');
      const libelleAffiche = (mesure && mesure.metabolite_name)
        || (libelleBase && libelleBase !== 'nan' ? libelleBase : noeud.id());
      noeud.data('display_label', libelleAffiche);

      const degre = Number(noeud.data('degree') || 1);
      const centralite = Number(noeud.data('betweenness') || 0);
      const couleur = calculerCouleurNoeud(modeCouleur, estMesure, abondance, fc, centralite, bornes, palette);
      const taille = calculerTailleNoeud(modeTaille, abondance, fc, degre, bornes);

      noeud.data('viz_color', couleur);
      noeud.data('viz_size', Math.round(taille));
      noeud.data('viz_border_w', estMesure ? 2.5 : 1);
      noeud.data('viz_border_c', estMesure ? palette.borderMeasured : palette.borderInferred);
    });
  });

  mettreAJourLegende2D(modeCouleur, bornes);
}

function mettreAJourLegende2D(modeCouleur, bornes) {
  const zone = parId('reseau2d-legende');
  const pastille = (classe) => `<i class="swatch ${classe}"></i>`;

  if (modeCouleur === 'value') {
    zone.innerHTML = `
      <span><strong>${gettext("Abondance")} (${bornes.nbVal} ${gettext("mesurés")})</strong>
        <div class="net-grad-bar net-grad-seq"></div>
        <div class="net-grad-labels"><span>${bornes.minVal.toFixed(0)}</span><span>${bornes.maxVal.toFixed(0)}</span></div>
      </span>
      <span>${pastille('swatch-unmeasured')}${gettext("Inféré KEGG (non mesuré)")}</span>`;
  } else if (modeCouleur === 'log2fc') {
    zone.innerHTML = `
      <span><strong>Log2 Fold Change (${bornes.nbFc} ${gettext("mesurés")})</strong>
        <div class="net-grad-bar net-grad-div"></div>
        <div class="net-grad-labels"><span>-${bornes.maxAbsFc.toFixed(1)}</span><span>0</span><span>+${bornes.maxAbsFc.toFixed(1)}</span></div>
      </span>
      <span>${pastille('swatch-unmeasured')}${gettext("Non mesuré")}</span>
      <span>${pastille('swatch-pmeo')}${gettext("Réaction pmeo")}</span>`;
  } else if (modeCouleur === 'betweenness') {
    zone.innerHTML = `
      <span><strong>${gettext("Centralité NetworkX")}</strong>
        <div class="net-grad-bar net-grad-seq"></div>
        <div class="net-grad-labels"><span>0</span><span>${bornes.maxCentralite.toFixed(4)}</span></div>
      </span>`;
  } else {
    zone.innerHTML = `
      <span>${pastille('swatch-measured')}${gettext("Métabolite mesuré")}</span>
      <span>${pastille('swatch-inferred')}${gettext("Métabolite inféré (KEGG)")}</span>
      <span>${pastille('swatch-pmeo')}${gettext("Réaction attestée (KEGG pmeo)")}</span>
      <span>${pastille('swatch-ref')}${gettext("Réaction de référence")}</span>`;
  }
}

export function mettreAJourResume2D(nbMetabolites, nbReactions, nbAretes) {
  const resume = (etat2D.mesuresJeu && etat2D.mesuresJeu.summary) || {};
  const morceaux = [
    `${gettext("Sous-graphe affiché : ")}${nbMetabolites}${gettext(" métabolites, ")}${nbReactions}${gettext(" réactions, ")}${nbAretes}${gettext(" arêtes")}`
  ];
  if (resume.total_rows !== undefined) {
    morceaux.push(
      `${gettext("Jeu de données (")}${resume.selected_condition || '—'} vs ${resume.control_condition || '—'}) : ` +
      `${resume.mapped_count}/${resume.total_rows}${gettext(" mappés KEGG, ")}` +
      `${resume.in_graph_count}${gettext(" présents dans le réseau pmeo, ")}` +
      `${resume.significant_count} ${gettext("significatifs")}`
    );
  }
  parId('reseau2d-resume').textContent = morceaux.join(' · ');
}
