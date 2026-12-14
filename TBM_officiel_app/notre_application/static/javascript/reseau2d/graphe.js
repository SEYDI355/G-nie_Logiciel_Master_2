/* Filtrage du sous-graphe 2D, choix de disposition et inspecteur d'éléments Cytoscape.js. */
import {
  appliquerCouleursEtTailles, blocChamp, echapperHtml, etat2D,
  formaterNombre, formaterScientifique, mettreAJourResume2D, parId, voiesSelectionnees
} from './rendu.js';
import {
  brancherFormulaireInspecteur, htmlCurationInspecteur, remplirChoixNoeudsCuration
} from './curation.js';
import {
  appliquerClassesKnockout, brancherBoutonKnockoutInspecteur, htmlBoutonKnockoutInspecteur
} from './flux.js';

function filtrerSousGraphe() {
  const mode = parId('reseau2d-mode').value;
  const voies = voiesSelectionnees();
  const toutesVoies = voies.includes('ALL');
  const voieUnique = !toutesVoies && voies.length === 1 ? voies[0] : null;
  const masquerCofacteurs = parId('reseau2d-masquer-cofacteurs').checked;
  const pmeoSeulement = parId('reseau2d-pmeo-seulement').checked;

  const source = etat2D.grapheKegg[mode];
  const idsCofacteurs = new Set(
    source.nodes.filter((n) => n.data.is_currency).map((n) => n.data.id)
  );

  let aretes = source.edges.filter((arete) => {
    const pws = arete.data.pathways || [];
    const dansVoie = toutesVoies || voies.some((v) => pws.includes(v));
    if (!dansVoie) return false;
    if (masquerCofacteurs && (idsCofacteurs.has(arete.data.source) || idsCofacteurs.has(arete.data.target))) {
      return false;
    }
    if (pmeoSeulement && mode === 'monopartite' && arete.data.evidence_source !== 'KEGG_pmeo' && !arete.data.is_curated) {
      return false;
    }
    return true;
  });

  if (pmeoSeulement && mode === 'bipartite') {
    const reactionsPmeo = new Set(
      source.nodes
        .filter((n) => n.data.node_type === 'reaction' && n.data.evidence_source === 'KEGG_pmeo')
        .map((n) => n.data.id)
    );
    aretes = aretes.filter(
      (arete) => arete.data.is_curated || reactionsPmeo.has(arete.data.source) || reactionsPmeo.has(arete.data.target)
    );
  }

  const idsActifs = new Set();
  aretes.forEach((arete) => {
    idsActifs.add(arete.data.source);
    idsActifs.add(arete.data.target);
  });
  source.nodes.forEach((noeud) => {
    const pws = noeud.data.pathways || [];
    if (noeud.data.evidence_status === 'curated' && (toutesVoies || voies.some((v) => pws.includes(v)))) {
      idsActifs.add(noeud.data.id);
    }
  });

  let possedeCoordsKegg = false;
  const noeuds = source.nodes
    .filter((noeud) => idsActifs.has(noeud.data.id))
    .map((noeud) => {
      const copie = structuredClone(noeud);
      const posParVoie = copie.data.pos_by_pathway || {};
      if (voieUnique && posParVoie[voieUnique]) {
        copie.position = { x: posParVoie[voieUnique].x, y: posParVoie[voieUnique].y };
        possedeCoordsKegg = true;
      }
      Object.assign(copie.data, {
        viz_color: '#cbd5e1',
        viz_size: 22,
        viz_border_w: 1,
        viz_border_c: '#64748b',
        display_label: copie.data.label && copie.data.label !== 'nan' ? copie.data.label : copie.data.id
      });
      if (copie.data.is_curated) copie.classes = 'curated';
      return copie;
    });

  const aretesClonees = aretes.map((arete) => {
    const copie = structuredClone(arete);
    if (copie.data.is_curated) copie.classes = 'curated';
    return copie;
  });

  return { noeuds, aretes: aretesClonees, possedeCoordsKegg };
}

function optionsDisposition(nomChoisi, possedeCoordsKegg) {
  const nom = nomChoisi === 'preset' && !possedeCoordsKegg ? 'cose' : nomChoisi;
  if (nom === 'cose') {
    return { name: 'cose', animate: false, nodeRepulsion: 9000, idealEdgeLength: 75 };
  }
  if (nom === 'concentric') {
    return {
      name: 'concentric',
      animate: false,
      concentric: (n) => (n.data('betweenness') || 0) * 1000 + (n.data('degree') || 0),
      levelWidth: () => 2
    };
  }
  return { name: nom, animate: false, padding: 30 };
}

export function dessinerGraphe2D() {
  if (!etat2D.grapheKegg || !etat2D.cy) return;

  const { noeuds, aretes, possedeCoordsKegg } = filtrerSousGraphe();
  etat2D.cy.elements().remove();
  etat2D.cy.add(noeuds);
  etat2D.cy.add(aretes);
  appliquerCouleursEtTailles();

  const disposition = optionsDisposition(parId('reseau2d-disposition').value, possedeCoordsKegg);
  etat2D.cy.resize();
  etat2D.cy.layout(disposition).run();
  etat2D.cy.fit(undefined, 35);

  const nbMetabolites = etat2D.cy.nodes('[node_type = "metabolite"]').length;
  const nbReactions = etat2D.cy.nodes('[node_type = "reaction"]').length;
  mettreAJourResume2D(nbMetabolites, nbReactions, aretes.length);
  remplirChoixNoeudsCuration();
  appliquerClassesKnockout();
}

function lienKeggHtml(identifiant) {
  return `<a href="https://www.kegg.jp/entry/${encodeURIComponent(identifiant)}" target="_blank" rel="noopener">${echapperHtml(identifiant)} ↗</a>`;
}

function htmlTableauMultiConditions(parCondition) {
  if (!parCondition || Object.keys(parCondition).length <= 1) return '';
  const lignes = Object.entries(parCondition).map(([nomCond, info]) => {
    const cls = info.significance === 'hausse' || info.significance === 'baisse'
      ? ` class="val-num badge-${info.significance}"`
      : ' class="val-num"';
    return `<tr><td>${echapperHtml(nomCond)}</td><td${cls}>${formaterNombre(info.log2fc, 2)}</td><td class="val-num">${formaterScientifique(info.pvalue)}</td></tr>`;
  }).join('');
  return blocChamp(
    gettext("Profil multi-conditions"),
    `<table class="table-multi-conds"><thead><tr><th>${echapperHtml(gettext("Condition"))}</th><th class="val-num">log2FC</th><th class="val-num">p-value</th></tr></thead><tbody>${lignes}</tbody></table>`
  );
}

function htmlInspecteurMetabolite(donnees) {
  const mesure = donnees.measurement;
  const classeBadge = mesure ? 'net-badge-mesure' : 'net-badge-kegg';
  const statut = mesure ? gettext("mesuré : ") + mesure.significance : gettext("inféré KEGG");
  const blocs = [
    `<span class="badge net-badge ${classeBadge}">${gettext("Métabolite")} (${echapperHtml(statut)})</span>`,
    blocChamp(gettext("ID KEGG"), lienKeggHtml(donnees.id)),
    blocChamp(gettext("Nom"), echapperHtml((mesure && mesure.metabolite_name) || donnees.full_name || donnees.id))
  ];

  if (mesure) {
    const infoMapping = echapperHtml(mesure.mapping_status)
      + (mesure.pathway_label ? ` (${echapperHtml(mesure.pathway_label)})` : '');
    blocs.push(blocChamp(
      `${gettext("Mesures")} (${mesure.condition} vs ${mesure.control_condition})`,
      `${gettext("Abondance")} : <b>${formaterNombre(mesure.value, 1)}</b> (${gettext("ctrl")} : ${formaterNombre(mesure.control_value, 1)})<br>` +
      `Log2FC : <b>${formaterNombre(mesure.log2fc, 3)}</b><br>` +
      `p-value : ${formaterScientifique(mesure.pvalue)} · BH : ${formaterScientifique(mesure.padj_bh)}<br>` +
      `${gettext("Mapping")} : ${infoMapping}`
    ));
    const tableau = htmlTableauMultiConditions(mesure.per_condition);
    if (tableau) blocs.push(tableau);
  }

  blocs.push(
    blocChamp(
      gettext("Topologie NetworkX"),
      `${gettext("Degré")} : ${echapperHtml(donnees.degree)} (in: ${echapperHtml(donnees.in_degree)}, out: ${echapperHtml(donnees.out_degree)}) · ${gettext("Intermédiarité")} : ${echapperHtml(donnees.betweenness)}`
    ),
    blocChamp(`${gettext("Voies KEGG")} (${(donnees.pathways || []).length})`, echapperHtml((donnees.pathways || []).join(', '))),
    htmlBoutonKnockoutInspecteur(donnees),
    htmlCurationInspecteur('node', donnees)
  );
  return blocs.join('');
}

function htmlInspecteurReaction(donnees) {
  const classeBadge = donnees.evidence_source === 'KEGG_pmeo' ? 'net-badge-pmeo' : 'net-badge-kegg';
  return [
    `<span class="badge net-badge ${classeBadge}">${gettext("Réaction")} (${echapperHtml(donnees.evidence_source)})</span>`,
    blocChamp(gettext("ID KEGG"), lienKeggHtml(donnees.id)),
    blocChamp(`${gettext("Gènes pmeo")} (${donnees.gene_count || 0})`, echapperHtml((donnees.genes_pmeo || []).join(', ') || gettext("Aucun détecté"))),
    blocChamp('KO / EC', `KO : ${echapperHtml((donnees.ko_ids || []).join(', ') || '—')}<br>EC : ${echapperHtml((donnees.ec_ids || []).join(', ') || '—')}`),
    blocChamp(gettext("Réversible"), donnees.reversible ? gettext("Oui") : gettext("Non")),
    blocChamp(gettext("Voies KEGG"), echapperHtml((donnees.pathways || []).join(', '))),
    htmlBoutonKnockoutInspecteur(donnees),
    htmlCurationInspecteur('node', donnees)
  ].join('');
}

function htmlInspecteurArete(donnees) {
  return [
    `<span class="badge net-badge net-badge-arete">${gettext("Arête")} (${echapperHtml(donnees.role || gettext("projection monopartite"))})</span>`,
    blocChamp(gettext("Transition"), `${echapperHtml(donnees.source)} → ${echapperHtml(donnees.target)}`),
    blocChamp(gettext("Réactions associées"), echapperHtml((donnees.reactions || []).join(', ') || gettext("Lien direct biparti"))),
    blocChamp(gettext("Gènes pmeo"), echapperHtml((donnees.genes_pmeo || []).join(', ') || '—')),
    blocChamp(gettext("Réversible"), donnees.reversible ? gettext("Oui") : gettext("Non")),
    htmlCurationInspecteur('edge', donnees)
  ].join('');
}

export function brancherClicsCytoscape() {
  etat2D.cy.on('tap', 'node', (evt) => {
    const noeud = evt.target;
    const donnees = noeud.data();

    etat2D.cy.elements().removeClass('highlighted dimmed');
    const voisinage = noeud.closedNeighborhood();
    etat2D.cy.elements().difference(voisinage).addClass('dimmed');
    voisinage.addClass('highlighted');

    parId('reseau2d-details').innerHTML = donnees.node_type === 'metabolite'
      ? htmlInspecteurMetabolite(donnees)
      : htmlInspecteurReaction(donnees);
    brancherBoutonKnockoutInspecteur(donnees);
    brancherFormulaireInspecteur('node', donnees);
  });

  etat2D.cy.on('tap', 'edge', (evt) => {
    const donnees = evt.target.data();
    parId('reseau2d-details').innerHTML = htmlInspecteurArete(donnees);
    brancherFormulaireInspecteur('edge', donnees);
  });

  etat2D.cy.on('tap', (evt) => {
    if (evt.target === etat2D.cy) {
      etat2D.cy.elements().removeClass('highlighted dimmed');
    }
  });
}
