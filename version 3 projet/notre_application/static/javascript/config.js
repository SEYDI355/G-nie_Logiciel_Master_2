/* Configuration JavaScript centralisée (Tardigrade Biological Mapping).
   Module ES natif importé par accueil/, reseau2d/ et reseau3d/. */
export const TBM_CONFIG = {
  tardigrade: {
    couleur: 0x7fae7a,
    vitesseRotation: 0.35,
    vitesseMarche: 3.2,
    taille: 1,
    graine: 7,
    nbSegments: 8,
    niveaux: [
      { coque: 0.45, cellules: 0.30, vedette: 0.40, voies: 0, mini: 0 },
      { coque: 0.12, cellules: 0.85, vedette: 0.90, voies: 0, mini: 0.9 },
      { coque: 0,    cellules: 0.10, vedette: 0.10, voies: 1, mini: 0 }
    ]
  },
  reseau2d: {
    defaultPathwayId: "pmeo00500",
    colors: {
      measured: "#f97316",
      inferred: "#cbd5e1",
      unmeasured: "#e2e8f0",
      borderMeasured: "#15231f",
      borderInferred: "#64748b",
      down: "#2563eb",
      up: "#dc2626",
      pmeoRxn: "#16a34a"
    }
  },
  reseau3d: {
    fond: 0x0f1c19,
    rayonNoeud: 1.6,
    couleurs: {
      neutre: "#79b6a3",
      reaction: "#8da3c8",
      reactionVive: "#b9ccf0",
      absent: "#2f423c",
      mesure: "#6e9488",
      ref: "#7fcf7a",
      cond: "#e8a93a",
      absentVoie: "#6f9488"
    },
    aretes: {
      normale: [0.30, 0.45, 0.42],
      dim: [0.11, 0.18, 0.16],
      vive: [0.72, 0.90, 0.64],
      fond: [0.059, 0.11, 0.098],
      voie: [0.42, 0.62, 0.56]
    }
  }
};

/* Feuille de styles Cytoscape.js du réseau 2D (séparée de la logique dans reseau2d/rendu.js). */
export const STYLES_CYTOSCAPE = [
  {
    selector: 'node[node_type = "metabolite"]',
    style: {
      'background-color': 'data(viz_color)',
      'width': 'data(viz_size)',
      'height': 'data(viz_size)',
      'border-width': 'data(viz_border_w)',
      'border-color': 'data(viz_border_c)',
      'label': 'data(display_label)',
      'font-size': '10px',
      'color': '#15231f',
      'text-valign': 'bottom',
      'text-margin-y': 4,
      'text-background-color': '#ffffff',
      'text-background-opacity': 0.8,
      'text-background-padding': '2px'
    }
  },
  {
    selector: 'node[node_type = "reaction"]',
    style: {
      'shape': 'round-rectangle',
      'background-color': '#94a3b8',
      'label': 'data(label)',
      'font-size': '9px',
      'color': '#ffffff',
      'text-valign': 'center',
      'text-halign': 'center',
      'width': 48,
      'height': 20
    }
  },
  { selector: 'node[evidence_source = "KEGG_pmeo"]', style: { 'background-color': '#16a34a' } },
  {
    selector: 'edge',
    style: {
      'width': 1.6,
      'line-color': '#94a3b8',
      'target-arrow-color': '#94a3b8',
      'target-arrow-shape': 'triangle',
      'curve-style': 'bezier',
      'arrow-scale': 0.85
    }
  },
  {
    selector: 'edge[evidence_source = "KEGG_pmeo"]',
    style: { 'line-color': '#16a34a', 'target-arrow-color': '#16a34a', 'source-arrow-color': '#16a34a' }
  },
  { selector: 'edge[?reversible]', style: { 'source-arrow-shape': 'triangle', 'source-arrow-color': '#94a3b8' } },
  {
    selector: '.curated',
    style: {
      'border-width': 3,
      'border-color': '#7c3aed',
      'border-style': 'dashed',
      'line-color': '#7c3aed',
      'line-style': 'dashed',
      'target-arrow-color': '#7c3aed',
      'source-arrow-color': '#7c3aed'
    }
  },
  {
    selector: '.highlighted',
    style: {
      'border-width': 3.5,
      'border-color': '#2563eb',
      'line-color': '#2563eb',
      'target-arrow-color': '#2563eb',
      'source-arrow-color': '#2563eb',
      'z-index': 999
    }
  },
  {
    selector: '.path-hit',
    style: {
      'border-width': 4,
      'border-color': '#059669',
      'line-color': '#059669',
      'line-width': 3.5,
      'target-arrow-color': '#059669',
      'source-arrow-color': '#059669',
      'z-index': 1000
    }
  },
  {
    selector: '.ko-node',
    style: { 'background-color': '#fee2e2', 'border-width': 3, 'border-color': '#dc2626', 'border-style': 'dashed', 'opacity': 0.55 }
  },
  { selector: '.dimmed', style: { 'opacity': 0.16 } }
];
