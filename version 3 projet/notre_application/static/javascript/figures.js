/* Affichage des figures Plotly (Volcano plot et Heatmap) dans la zone centrale.
   Suit automatiquement la ou les conditions et la ou les voies actives. */
import { fetchJson } from './http.js';
import {
  COULEURS_3D, ajouterElement, estDansVoiesActives, estReaction,
  etat3D, nomVoiesActives, parId, scene3D
} from './reseau3d/scene.js';
import { ajusterTailleScene, selectionnerParId } from './reseau3d/interface.js';

const POLICE_PLOTLY = { family: 'Atkinson Hyperlegible, system-ui, sans-serif', color: '#15231f' };
const PALETTE_CONDITIONS = ['#e8a93a', '#59a6e0', '#d977f2', '#f87171', '#2dd4bf', '#a3e635'];

const OPTIONS_PLOTLY = { responsive: true, displaylogo: false };
const STYLE_AXE_VOLCANO = {
  gridcolor: '#33363b',
  zeroline: false,
  linecolor: '#4a4e55',
  ticks: 'outside',
  tickcolor: '#4a4e55',
  tickfont: { color: '#aeb4bd' }
};
const PALETTE_VOLCANO = {
  baisse: '#648cff',
  hausse: '#ffbd78',
  ns: '#ff5ac8',
  texte: '#c9ced6',
  axe: '#aeb4bd',
  grille: '#33363b',
  titre: '#e8eaed',
  etiquette: '#aeb4bd',
  seuilGauche: '#ff9ccf',
  seuilDroite: '#a9b8ff',
  seuilP: '#ffe8d4'
};

export function fermerFigure() {
  etat3D.figureActive = null;
  parId('vue-figure').hidden = true;
  parId('scene').hidden = false;
  ajusterTailleScene();
  etat3D.doitRedessiner = true;
  document.querySelectorAll('.outil').forEach((bouton) => {
    bouton.setAttribute('aria-pressed', String(bouton.dataset.outil === 'reseau'));
  });
}

export function ouvrirFigure(typeFigure) {
  const url = scene3D.labo.dataset[typeFigure];
  if (!url || !window.Plotly) {
    scene3D.message.textContent = !window.Plotly
      ? gettext('Plotly n’a pas pu être chargé (connexion Internet nécessaire).')
      : '';
    return;
  }

  etat3D.figureActive = typeFigure;
  parId('scene').hidden = true;
  parId('vue-figure').hidden = false;

  const zone = parId('graphe-plotly');
  zone.replaceChildren();
  zone.classList.remove('volcano-sombre');
  ajouterElement(zone, 'p', gettext('Calcul de la figure…'), 'muted');

  const enVoie = etat3D.voiePrincipale >= 0;
  const suffixe = enVoie ? gettext(' — voie : ') + nomVoiesActives() : '';
  const titreBase = typeFigure === 'volcano'
    ? gettext('Volcano plot')
    : (enVoie ? gettext('Heatmap des métabolites : ') : gettext('Heatmap des métabolites les plus changés : '))
      + `${etat3D.conditionRef} ${gettext('et')} ${etat3D.conditionActive}`;
  parId('titre-figure').textContent = titreBase + suffixe;

  const params = new URLSearchParams();
  if (etat3D.modeMultiConditions && etat3D.conditionsActives.length >= 2) {
    params.set('conditions', etat3D.conditionsActives.join(','));
  } else {
    params.set('condition', etat3D.conditionActive);
  }
  if (enVoie) {
    const idsVoie = etat3D.noeuds
      .filter((noeud) => !estReaction(noeud) && estDansVoiesActives(noeud))
      .map((noeud) => noeud.id);
    params.set('ids', idsVoie.join(','));
  }
  if (typeFigure === 'heatmap') {
    params.set('n', String(enVoie ? 150 : 40));
  }

  fetchJson(`${url}?${params.toString()}`)
    .then((donnees) => {
      zone.replaceChildren();
      if (typeFigure === 'volcano' && !donnees.ids.length) {
        ajouterElement(zone, 'p', gettext('Aucun métabolite de cette voie n’est mesuré dans ce jeu de données.'), 'muted');
        return;
      }
      if (typeFigure === 'volcano') tracerVolcano(zone, donnees);
      else tracerHeatmap(zone, donnees);
    })
    .catch((err) => {
      zone.replaceChildren();
      ajouterElement(zone, 'p', gettext('Figure indisponible : ') + err.message, 'error');
    });
}

function construireTracesVolcano(donnees) {
  if (donnees.multi && Array.isArray(donnees.series)) {
    const traces = donnees.series.map((serie, idx) => ({
      type: 'scatter',
      mode: 'markers',
      name: serie.condition,
      x: serie.log2fc,
      y: serie.neg_log10_p,
      hovertext: serie.noms,
      customdata: serie.ids,
      hovertemplate: `<b>${serie.condition}</b> — %{hovertext}<br>log2FC : %{x:.2f}<br>-log10(p) : %{y:.2f}<extra></extra>`,
      marker: {
        color: PALETTE_CONDITIONS[idx % PALETTE_CONDITIONS.length],
        size: serie.significance.map((sig) => (sig === 'ns' ? 6 : 10)),
        opacity: serie.significance.map((sig) => (sig === 'ns' ? 0.35 : 0.92))
      }
    }));
    return {
      traces,
      tousLfc: donnees.series.flatMap((s) => s.log2fc),
      tousY: donnees.series.flatMap((s) => s.neg_log10_p),
      boutonsNoms: null,
      titre: `${gettext('Volcano Plot des Métabolites')} (${donnees.conditions.join(', ')} vs ${donnees.reference})`
    };
  }

  const groupes = [
    ['baisse', gettext('Sous-exprimés significatifs'), PALETTE_VOLCANO.baisse],
    ['hausse', gettext('Sur-exprimés significatifs'), PALETTE_VOLCANO.hausse],
    ['ns', gettext('Non significatifs'), PALETTE_VOLCANO.ns]
  ];
  const indicesParGroupe = groupes.map(([code]) =>
    donnees.significance.reduce((acc, sig, i) => {
      if (sig === code) acc.push(i);
      return acc;
    }, [])
  );
  const etiquettes = donnees.noms.map(
    (nom, i) => `${nom} (${donnees.log2fc[i].toFixed(1)}, ${donnees.neg_log10_p[i].toFixed(1)})`
  );
  const textesPourMode = (mode) =>
    indicesParGroupe.map((indices, idxGroupe) =>
      indices.map((i) => (mode === 'all' || (mode === 'sig' && idxGroupe < 2)) ? etiquettes[i] : '')
    );
  const modeInitial = donnees.noms.length <= 30 ? 'all' : 'sig';

  const traces = groupes.map(([_code, libelle, couleur], idxGroupe) => {
    const indices = indicesParGroupe[idxGroupe];
    return {
      type: 'scatter',
      mode: 'markers+text',
      name: libelle,
      x: indices.map((i) => donnees.log2fc[i]),
      y: indices.map((i) => donnees.neg_log10_p[i]),
      text: textesPourMode(modeInitial)[idxGroupe],
      textposition: 'top center',
      textfont: { size: 12, color: PALETTE_VOLCANO.etiquette },
      cliponaxis: false,
      hovertext: indices.map((i) => donnees.noms[i]),
      customdata: indices.map((i) => donnees.ids[i]),
      hovertemplate: '%{hovertext}<br>log2FC : %{x:.2f}<br>-log10(p) : %{y:.2f}<extra></extra>',
      marker: { color: couleur, size: 9 }
    };
  });

  const boutonMode = (libelle, mode) => ({
    label: libelle,
    method: 'restyle',
    args: [{ text: textesPourMode(mode) }, [0, 1, 2]]
  });
  const boutonsNoms = [{
    type: 'buttons',
    direction: 'right',
    x: 0.5,
    xanchor: 'center',
    y: -0.23,
    yanchor: 'top',
    active: modeInitial === 'all' ? 1 : 0,
    bgcolor: '#2c2f34',
    bordercolor: '#4b4f55',
    font: { color: PALETTE_VOLCANO.texte, size: 12 },
    pad: { t: 0, b: 0, l: 4, r: 4 },
    buttons: [
      boutonMode(gettext('Noms des significatifs'), 'sig'),
      boutonMode(gettext('Tous les noms'), 'all'),
      boutonMode(gettext('Aucun nom'), 'none')
    ]
  }];

  return {
    traces,
    tousLfc: donnees.log2fc,
    tousY: donnees.neg_log10_p,
    boutonsNoms,
    titre: `${gettext('Volcano Plot des Métabolites')} (${donnees.condition} vs ${donnees.reference})`
  };
}

function tracerVolcano(zone, donnees) {
  zone.classList.add('volcano-sombre');
  const { traces, tousLfc, tousY, boutonsNoms, titre } = construireTracesVolcano(donnees);

  const absMax = tousLfc.reduce((max, val) => Math.max(max, Math.abs(val)), donnees.seuil_lfc);
  const seuilY = -Math.log10(donnees.seuil_p);
  const yMaxDonnees = tousY.reduce((max, val) => Math.max(max, val), seuilY);
  const xmax = Math.max(2, Math.ceil(absMax + 0.5));
  const ymax = Math.max(2, Math.ceil(yMaxDonnees + 0.5));

  const ligneSeuil = (nom, x, y, couleur) => ({
    type: 'scatter',
    mode: 'lines',
    name: nom,
    x,
    y,
    hoverinfo: 'skip',
    line: { color: couleur, width: 2, dash: 'dash' }
  });
  traces.push(ligneSeuil(`${gettext('Seuil Fold Change')} (x = -${donnees.seuil_lfc})`, [-donnees.seuil_lfc, -donnees.seuil_lfc], [0, ymax], PALETTE_VOLCANO.seuilGauche));
  traces.push(ligneSeuil(`${gettext('Seuil Fold Change')} (x = ${donnees.seuil_lfc})`, [donnees.seuil_lfc, donnees.seuil_lfc], [0, ymax], PALETTE_VOLCANO.seuilDroite));
  traces.push(ligneSeuil(`${gettext('Seuil p-value')} (y = ${seuilY.toFixed(1)})`, [-xmax, xmax], [seuilY, seuilY], PALETTE_VOLCANO.seuilP));

  const miseEnPage = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'Roboto, Atkinson Hyperlegible, system-ui, sans-serif', color: PALETTE_VOLCANO.texte, size: 13 },
    height: 640,
    margin: { l: 70, r: 40, t: 140, b: boutonsNoms ? 130 : 80 },
    title: { text: titre, x: 0.01, xanchor: 'left', y: 0.97, yanchor: 'top', font: { size: 18, color: PALETTE_VOLCANO.titre } },
    xaxis: Object.assign({ title: { text: gettext('log2(Fold Change)'), standoff: 10 }, range: [-xmax, xmax], dtick: xmax <= 5 ? 0.5 : 1 }, STYLE_AXE_VOLCANO),
    yaxis: Object.assign({ title: { text: gettext('-log10(p-value)'), standoff: 10 }, range: [0, ymax], dtick: 1 }, STYLE_AXE_VOLCANO),
    legend: { orientation: 'h', x: 0, xanchor: 'left', y: 1.02, yanchor: 'bottom', font: { color: PALETTE_VOLCANO.texte, size: 13 }, itemsizing: 'constant' },
    hoverlabel: { bgcolor: '#2c2f34', bordercolor: '#4b4f55', font: { color: PALETTE_VOLCANO.titre } }
  };
  if (boutonsNoms) miseEnPage.updatemenus = boutonsNoms;

  Plotly.newPlot(zone, traces, miseEnPage, OPTIONS_PLOTLY);

  zone.on('plotly_click', (ev) => {
    const idMetabolite = ev.points[0].customdata;
    if (!idMetabolite) return;
    fermerFigure();
    if (!selectionnerParId(idMetabolite)) {
      scene3D.message.textContent = gettext('Ce métabolite n’est pas dans le réseau affiché.');
    }
  });
}

function tracerHeatmap(zone, donnees) {
  const bandeaux = [];
  const annotations = [];
  const couleurParCond = { [donnees.reference]: COULEURS_3D.ref };
  let idxPalette = 0;
  let debut = 0;

  donnees.conditions.forEach((cond, i) => {
    if (!couleurParCond[cond]) {
      couleurParCond[cond] = PALETTE_CONDITIONS[idxPalette % PALETTE_CONDITIONS.length];
      idxPalette += 1;
    }
    if (i === donnees.conditions.length - 1 || donnees.conditions[i + 1] !== cond) {
      bandeaux.push({
        type: 'rect',
        xref: 'x',
        yref: 'paper',
        x0: debut - 0.5,
        x1: i + 0.5,
        y0: 1.005,
        y1: 1.03,
        fillcolor: couleurParCond[cond],
        line: { width: 0 }
      });
      annotations.push({
        x: (debut + i) / 2,
        xref: 'x',
        y: 1.06,
        yref: 'paper',
        text: cond,
        showarrow: false,
        font: { size: 12 }
      });
      debut = i + 1;
    }
  });

  Plotly.newPlot(zone, [{
    type: 'heatmap',
    z: donnees.z,
    x: donnees.samples,
    y: donnees.metabolites,
    zmid: 0,
    colorscale: [[0, '#59a6e0'], [0.5, '#f6f4ee'], [1, '#e8a93a']],
    colorbar: { title: 'z-score' },
    hovertemplate: '%{y}<br>%{x}<br>z = %{z:.2f}<extra></extra>'
  }], {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: POLICE_PLOTLY,
    height: Math.max(460, 22 * donnees.metabolites.length + 150),
    margin: { l: 130, r: 20, t: 70, b: 60 },
    yaxis: { autorange: 'reversed', automargin: true },
    shapes: bandeaux,
    annotations
  }, OPTIONS_PLOTLY);
}
