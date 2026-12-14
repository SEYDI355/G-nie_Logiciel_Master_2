/* Contrôleur principal de la vue 3D :
   charge le réseau 3D et les mesures du jeu actif, remplit les menus partagés
   (voies et conditions) et branche tous les contrôles de la colonne de gauche. */
import { TBM_CONFIG } from '../config.js';
import { fetchJson } from '../http.js';
import { fermerFigure, ouvrirFigure } from '../figures.js';
import {
  ajouterElement, animationReduite, appliquerStyles3D, construireGraphe3D,
  definirRappelsInterface, etat3D, initialiserScene3D, parId, recentrerVue3D,
  repositionnerGraphe3D, scene3D
} from './scene.js';
import {
  afficherDetails3D, ajusterTailleScene, boucleRendu3D, brancherInteractions3D,
  chercherMetabolite3D, mettreAJourLegende3D, mettreAJourResumeReseau,
  mettreAJourTopListe, remplirRecherche3D
} from './interface.js';

function conditionsMultiChoisies() {
  const caseMulti = parId('opt-multi-conds');
  const liste = parId('liste-multi-conds');
  if (!caseMulti || !caseMulti.checked || !liste) return [];
  return Array.from(liste.querySelectorAll('input[type="checkbox"]:checked')).map((c) => c.value);
}

function remplirCasesMultiConditions(toutesConditions) {
  const bloc = parId('bloc-multi-conds');
  const liste = parId('liste-multi-conds');
  const caseMulti = parId('opt-multi-conds');
  const etiquette = parId('etiquette-cond-comparee');
  const multiDisponible = toutesConditions.length > 1;

  if (etiquette) etiquette.hidden = !multiDisponible;
  if (!bloc || !liste || !caseMulti) return;
  bloc.hidden = !multiDisponible;
  if (!multiDisponible) {
    caseMulti.checked = false;
    liste.hidden = true;
    liste.replaceChildren();
    return;
  }

  const dejaInitialise = liste.dataset.conds === toutesConditions.join('|');
  if (dejaInitialise) return;

  liste.dataset.conds = toutesConditions.join('|');
  liste.replaceChildren();
  toutesConditions.forEach((cond) => {
    const label = document.createElement('label');
    label.className = 'ligne';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = cond;
    input.checked = true;
    label.appendChild(input);
    ajouterElement(label, 'span', cond);
    liste.appendChild(label);
  });
}

function chargerMesures3D(condition, immediat = false, conditionsMulti = null) {
  if (!scene3D.labo.dataset.mesures) return Promise.resolve();
  parId('aide-condition').textContent = gettext('Chargement des mesures…');

  const multi = Array.isArray(conditionsMulti) ? conditionsMulti : conditionsMultiChoisies();
  const params = new URLSearchParams();
  if (multi.length >= 2) {
    params.set('conditions', multi.join(','));
  } else if (multi.length === 1) {
    params.set('condition', multi[0]);
  } else if (condition) {
    params.set('condition', condition);
  }
  const suffixe = params.toString() ? `?${params.toString()}` : '';

  return fetchJson(scene3D.labo.dataset.mesures + suffixe)
    .then((donnees) => {
      const resume = donnees.summary;
      etat3D.mesures = donnees.measurements;
      etat3D.conditionRef = resume.control_condition;
      etat3D.conditionActive = resume.selected_condition;
      etat3D.conditionsActives = resume.selected_conditions || (resume.selected_condition ? [resume.selected_condition] : []);
      etat3D.modeMultiConditions = Boolean(resume.is_multi);
      etat3D.resume = resume;

      const selectCond = parId('cond-comparee');
      selectCond.replaceChildren();
      resume.conditions.forEach((cond) => {
        const opt = document.createElement('option');
        opt.value = cond;
        opt.textContent = cond;
        opt.selected = cond === resume.selected_condition || (!resume.is_multi && cond === resume.selected_condition);
        selectCond.appendChild(opt);
      });
      selectCond.hidden = resume.conditions.length <= 1;
      remplirCasesMultiConditions(resume.conditions);
      selectCond.disabled = Boolean(parId('opt-multi-conds') && parId('opt-multi-conds').checked);

      parId('lib-ref').textContent = `${gettext('En ')}${resume.control_condition}${gettext(' (référence)')}`;
      parId('lib-cond').textContent = resume.is_multi
        ? `${gettext('En ')}${resume.selected_conditions.join(', ')}`
        : gettext('En ') + resume.selected_condition;
      parId('aide-condition').textContent = gettext('Les métabolites concernés sont ceux dont l’abondance diffère significativement (p < 0,05 et |log2FC| > 1).');

      const listeResume = parId('resume');
      listeResume.replaceChildren();
      [
        [gettext('Conditions'), `${resume.control_condition} / ${resume.selected_condition}`],
        [gettext('Métabolites comparés'), resume.total_rows],
        [gettext('Retrouvés dans le réseau'), resume.in_graph_count],
        [gettext('Significatifs'), resume.significant_count]
      ].forEach(([libelle, valeur]) => {
        ajouterElement(listeResume, 'dt', libelle);
        ajouterElement(listeResume, 'dd', String(valeur));
      });
      if (resume.unmapped_examples && resume.unmapped_examples.length) {
        ajouterElement(listeResume, 'dt', gettext('Non reconnus'));
        ajouterElement(listeResume, 'dd', resume.unmapped_examples.slice(0, 4).join(', '));
      }

      appliquerStyles3D();
      if (etat3D.selection >= 0) afficherDetails3D(etat3D.selection);
      recentrerVue3D(immediat);
      if (etat3D.figureActive && !parId('vue-figure').hidden) {
        ouvrirFigure(etat3D.figureActive);
      }
    })
    .catch((err) => {
      etat3D.mesures = null;
      parId('aide-condition').textContent = gettext('Mesures indisponibles : ') + err.message;
      appliquerStyles3D();
    });
}

function choisirVoie3D(indexVoie) {
  const voiePrecedente = etat3D.voiePrincipale;
  etat3D.voiePrincipale = indexVoie;
  parId('filtre-voie').value = String(indexVoie);

  etat3D.selection = -1;
  afficherDetails3D(-1);

  if (etat3D.voiePrincipale >= 0 && voiePrecedente < 0) {
    etat3D.reactionsAvantVoie = parId('opt-reactions').checked;
    etat3D.masquerAvantVoie = etat3D.masquerNonConcernes;
    etat3D.masquerNonConcernes = false;
    parId('opt-masquer').checked = false;
  } else if (etat3D.voiePrincipale < 0 && voiePrecedente >= 0 && etat3D.masquerAvantVoie !== undefined) {
    etat3D.masquerNonConcernes = etat3D.masquerAvantVoie;
    parId('opt-masquer').checked = etat3D.masquerAvantVoie;
    etat3D.masquerAvantVoie = undefined;
  }

  if (etat3D.voiePrincipale >= 0 && etat3D.typeGraphe !== 'bip') {
    parId('opt-reactions').checked = true;
    construireGraphe3D('bip');
  } else if (etat3D.voiePrincipale < 0 && voiePrecedente >= 0 && !etat3D.reactionsAvantVoie && etat3D.typeGraphe === 'bip') {
    parId('opt-reactions').checked = false;
    construireGraphe3D('mono');
  } else {
    repositionnerGraphe3D();
    appliquerStyles3D();
  }

  recentrerVue3D();
  if (etat3D.figureActive && !parId('vue-figure').hidden) {
    ouvrirFigure(etat3D.figureActive);
  }
}

function brancherControles3D() {
  document.querySelectorAll('.outil').forEach((bouton) => {
    bouton.addEventListener('click', () => {
      if (bouton.dataset.outil === 'reseau') {
        fermerFigure();
        return;
      }
      document.querySelectorAll('.outil').forEach((autre) => {
        autre.setAttribute('aria-pressed', String(autre === bouton));
      });
      ouvrirFigure(bouton.dataset.outil);
    });
  });

  parId('fermer-figure').addEventListener('click', fermerFigure);

  document.querySelectorAll('input[name=vue]').forEach((radio) => {
    radio.addEventListener('change', () => {
      etat3D.modeVue = radio.value;
      appliquerStyles3D();
      recentrerVue3D();
    });
  });

  parId('cond-comparee').addEventListener('change', (e) => chargerMesures3D(e.target.value, false, []));

  const caseMulti = parId('opt-multi-conds');
  const listeMulti = parId('liste-multi-conds');
  if (caseMulti && listeMulti) {
    const appliquerChangementMulti = () => {
      const actif = caseMulti.checked;
      listeMulti.hidden = !actif;
      parId('cond-comparee').disabled = actif;
      if (actif) {
        const cochees = conditionsMultiChoisies();
        if (!cochees.length) {
          const premiere = listeMulti.querySelector('input[type="checkbox"]');
          if (premiere) premiere.checked = true;
        }
        chargerMesures3D(null, false, conditionsMultiChoisies());
      } else {
        chargerMesures3D(parId('cond-comparee').value, false, []);
      }
    };
    caseMulti.addEventListener('change', appliquerChangementMulti);
    listeMulti.addEventListener('change', appliquerChangementMulti);
  }

  parId('filtre-voie').addEventListener('change', (e) => {
    choisirVoie3D(Number(e.target.value));
  });

  parId('opt-masquer').addEventListener('change', (e) => {
    etat3D.masquerNonConcernes = e.target.checked;
    appliquerStyles3D();
  });

  parId('opt-rotation').addEventListener('change', (e) => {
    etat3D.rotationAuto = e.target.checked && !animationReduite;
    if (e.target.checked && animationReduite) {
      e.target.checked = false;
      scene3D.message.textContent = gettext('La rotation automatique est désactivée par vos réglages « réduire les animations ».');
    }
  });

  parId('opt-reactions').addEventListener('change', (e) => {
    construireGraphe3D(e.target.checked ? 'bip' : 'mono');
    if (etat3D.voiePrincipale >= 0) recentrerVue3D();
  });

  parId('recentrer').addEventListener('click', () => recentrerVue3D());
  parId('recherche').addEventListener('change', (e) => chercherMetabolite3D(e.target.value));
  parId('recherche').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      chercherMetabolite3D(e.target.value);
    }
  });
}

export function initialiserReseau3D() {
  if (!initialiserScene3D()) return null;

  definirRappelsInterface({
    mettreAJourTopListe,
    mettreAJourLegende3D,
    mettreAJourResumeReseau,
    remplirRecherche3D
  });
  brancherInteractions3D();
  brancherControles3D();

  const api3D = {
    indexVoieParId: (keggId) => {
      if (!etat3D.donnees) return null;
      const idx = etat3D.donnees.voies.findIndex((voie) => voie.id === keggId);
      return idx < 0 ? null : idx;
    },
    choisirVoie: (idx) => {
      if (etat3D.donnees && idx !== etat3D.voiePrincipale) choisirVoie3D(idx);
    }
  };

  fetchJson(scene3D.labo.dataset.reseau)
    .then((donnees) => {
      etat3D.donnees = donnees;
      const selectVoie = parId('filtre-voie');
      donnees.voies.forEach((voie, idx) => {
        const option = document.createElement('option');
        option.value = String(idx);
        option.dataset.keggId = voie.id;
        option.textContent = voie.nom;
        selectVoie.appendChild(option);
      });

      construireGraphe3D('mono');
      ajusterTailleScene();
      scene3D.message.textContent = '';
      afficherDetails3D(-1);

      const panneau2D = parId('tab-network');
      if (panneau2D && !panneau2D.hidden && etat3D.voiePrincipale < 0) {
        const idxDefaut = api3D.indexVoieParId(TBM_CONFIG.reseau2d.defaultPathwayId);
        if (idxDefaut !== null) choisirVoie3D(idxDefaut);
      }
      return chargerMesures3D(null, true);
    })
    .catch((err) => {
      scene3D.message.textContent = gettext('Le réseau n’a pas pu être chargé : ') + err.message;
    });

  requestAnimationFrame(boucleRendu3D);
  return api3D;
}
