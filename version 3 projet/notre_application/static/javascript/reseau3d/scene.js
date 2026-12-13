/* Scène 3D Three.js du réseau métabolique :
   état partagé (etat3D), contexte WebGL/OrbitControls (scene3D),
   construction des sphères/arêtes, coloration et cadrage caméra. */
import { TBM_CONFIG } from '../config.js';

export const parId = (id) => document.getElementById(id);

const config3D = TBM_CONFIG.reseau3d;
export const COULEURS_3D = config3D.couleurs;
const RAYON_NOEUD = config3D.rayonNoeud;
const COULEURS_ARETES = config3D.aretes;
export const animationReduite = !!(
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

export const etat3D = {
  donnees: null,
  typeGraphe: 'mono',
  noeuds: [],
  aretes: [],
  indexParId: {},
  voisins: [],
  positionsBase: null,
  positions: null,
  mesures: null,
  resume: null,
  conditionRef: '',
  conditionActive: '',
  conditionsActives: [],
  modeMultiConditions: false,
  modeVue: 'cmp',
  voiePrincipale: -1,
  masquerNonConcernes: false,
  rotationAuto: false,
  selection: -1,
  survol: -1,
  styles: null,
  doitRedessiner: true,
  reactionsAvantVoie: false,
  masquerAvantVoie: undefined,
  topParDegre: false,
  figureActive: null
};

export const scene3D = {
  labo: null,
  canvas: null,
  message: null,
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  cameraVoulue: null
};

const cacheCouleurs = {};
const cacheVoies = {};
let maillageNoeuds = null;
let maillageAretes = null;
let geometrieAretes = null;
let couleurFond = null;
let rappelsInterface = {};

export const obtenirMaillageNoeuds = () => maillageNoeuds;

export function definirRappelsInterface(rappels) {
  rappelsInterface = rappels || {};
}

export function initialiserScene3D() {
  const labo = parId('labo');
  const canvas = parId('canvas-reseau');
  if (!labo || !canvas) return false;

  const message = parId('message-scene');
  if (!window.THREE) {
    message.textContent = gettext('La bibliothèque 3D n’a pas pu être chargée (connexion Internet nécessaire).');
    return false;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (err) {
    message.textContent = gettext('WebGL n’est pas disponible sur ce navigateur : le réseau 3D ne peut pas s’afficher.');
    return false;
  }

  renderer.setClearColor(config3D.fond, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  couleurFond = new THREE.Color(config3D.fond);

  const camera = new THREE.PerspectiveCamera(50, 1, 1, 6000);
  camera.position.set(390, 230, 320);

  let controls = null;
  if (typeof THREE.OrbitControls === 'function') {
    controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = !animationReduite;
    controls.dampingFactor = 0.08;
    controls.minDistance = 25;
    controls.maxDistance = 1500;
    controls.autoRotateSpeed = 1.0;
    controls.addEventListener('change', () => { etat3D.doitRedessiner = true; });
    controls.addEventListener('start', () => { scene3D.cameraVoulue = null; });
  } else {
    camera.lookAt(0, 0, 0);
  }

  Object.assign(scene3D, {
    labo,
    canvas,
    message,
    renderer,
    scene: new THREE.Scene(),
    camera,
    controls,
    cameraVoulue: null
  });
  return true;
}

const couleurThree = (hex) => cacheCouleurs[hex] || (cacheCouleurs[hex] = new THREE.Color(hex));

export const estReaction = (noeud) => noeud.t === 'r';
export const libelleNoeud = (index) => etat3D.noeuds[index].nom || etat3D.noeuds[index].id;
export const nomVoie = (indexVoie) => etat3D.donnees.voies[indexVoie].nom;

export function ajouterElement(parent, balise, texte, classe) {
  const elem = document.createElement(balise);
  elem.textContent = texte;
  if (classe) elem.className = classe;
  parent.appendChild(elem);
  return elem;
}

export function formaterNombre(valeur, decimales = 2) {
  if (valeur === null || valeur === undefined || isNaN(valeur)) return '–';
  return Number(valeur).toFixed(decimales).replace('.', ',');
}

export function formaterPvalue(valeur) {
  if (valeur === null || valeur === undefined) return '–';
  if (valeur < 0.001) return valeur.toExponential(1).replace('.', ',');
  return formaterNombre(valeur, 3);
}

export function estDansVoiesActives(noeud) {
  if (etat3D.voiePrincipale < 0) return true;
  return !!(noeud.v && noeud.v.includes(etat3D.voiePrincipale));
}

export const nomVoiesActives = () => (etat3D.voiePrincipale >= 0 ? nomVoie(etat3D.voiePrincipale) : '');

/* Disposition 3D locale (force dirigée) identique à la version 2 lorsqu'une voie est choisie. */
function disposerVoieActive() {
  const indices = [];
  const localParGlobal = {};
  const K = 10;

  etat3D.noeuds.forEach((noeud, idx) => {
    if (estDansVoiesActives(noeud)) {
      localParGlobal[idx] = indices.length;
      indices.push(idx);
    }
  });

  const n = indices.length;
  const liens = [];
  etat3D.aretes.forEach(([a, b]) => {
    if (localParGlobal[a] !== undefined && localParGlobal[b] !== undefined) {
      liens.push([localParGlobal[a], localParGlobal[b]]);
    }
  });

  let graine = 1234 + etat3D.voiePrincipale * 7919 + (etat3D.typeGraphe === 'bip' ? 1 : 0);
  const alea = () => {
    graine = (graine + 0x6D2B79F5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const coords = new Float32Array(n * 3);
  const forces = new Float32Array(n * 3);
  const rayonInit = K * Math.cbrt(Math.max(n, 1));
  for (let i = 0; i < n; i++) {
    const u = alea() * 2 - 1;
    const th = alea() * 2 * Math.PI;
    const sn = Math.sqrt(1 - u * u);
    const r = rayonInit * Math.cbrt(alea());
    coords[3 * i] = r * sn * Math.cos(th);
    coords[3 * i + 1] = r * u;
    coords[3 * i + 2] = r * sn * Math.sin(th);
  }

  const iterations = n > 400 ? 150 : 300;
  const t0 = K * 3;
  let temp = t0;
  const refroidir = Math.pow(0.05 / t0, 1 / iterations);

  for (let it = 0; it < iterations; it++) {
    forces.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = coords[3 * i] - coords[3 * j];
        const dy = coords[3 * i + 1] - coords[3 * j + 1];
        const dz = coords[3 * i + 2] - coords[3 * j + 2];
        const f = (K * K) / (dx * dx + dy * dy + dz * dz + 0.01);
        forces[3 * i] += dx * f;
        forces[3 * i + 1] += dy * f;
        forces[3 * i + 2] += dz * f;
        forces[3 * j] -= dx * f;
        forces[3 * j + 1] -= dy * f;
        forces[3 * j + 2] -= dz * f;
      }
    }
    liens.forEach(([a, b]) => {
      const dx = coords[3 * a] - coords[3 * b];
      const dy = coords[3 * a + 1] - coords[3 * b + 1];
      const dz = coords[3 * a + 2] - coords[3 * b + 2];
      const f = Math.sqrt(dx * dx + dy * dy + dz * dz) / K;
      forces[3 * a] -= dx * f;
      forces[3 * a + 1] -= dy * f;
      forces[3 * a + 2] -= dz * f;
      forces[3 * b] += dx * f;
      forces[3 * b + 1] += dy * f;
      forces[3 * b + 2] += dz * f;
    });
    for (let i = 0; i < n; i++) {
      const gx = forces[3 * i] - 0.4 * coords[3 * i];
      const gy = forces[3 * i + 1] - 0.4 * coords[3 * i + 1];
      const gz = forces[3 * i + 2] - 0.4 * coords[3 * i + 2];
      const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      const pas = Math.min(len, temp) / len;
      coords[3 * i] += gx * pas;
      coords[3 * i + 1] += gy * pas;
      coords[3 * i + 2] += gz * pas;
    }
    temp *= refroidir;
  }

  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += coords[3 * i];
    cy += coords[3 * i + 1];
    cz += coords[3 * i + 2];
  }
  if (n > 0) {
    for (let i = 0; i < n; i++) {
      coords[3 * i] -= cx / n;
      coords[3 * i + 1] -= cy / n;
      coords[3 * i + 2] -= cz / n;
    }
  }
  return { indices, coords };
}

function calculerPositionsAffichees() {
  const pos = new Float32Array(etat3D.positionsBase);
  if (etat3D.voiePrincipale < 0) return pos;
  const cle = `${etat3D.typeGraphe}:${etat3D.voiePrincipale}`;
  const layout = cacheVoies[cle] || (cacheVoies[cle] = disposerVoieActive());
  layout.indices.forEach((idxGlobal, k) => {
    pos[3 * idxGlobal] = layout.coords[3 * k];
    pos[3 * idxGlobal + 1] = layout.coords[3 * k + 1];
    pos[3 * idxGlobal + 2] = layout.coords[3 * k + 2];
  });
  return pos;
}

export function repositionnerGraphe3D() {
  if (!etat3D.positionsBase || !geometrieAretes) return;
  etat3D.positions = calculerPositionsAffichees();
  const attr = geometrieAretes.getAttribute('position');
  const tableau = attr.array;
  etat3D.aretes.forEach(([a, b], k) => {
    for (let axe = 0; axe < 3; axe++) {
      tableau[6 * k + axe] = etat3D.positions[3 * a + axe];
      tableau[6 * k + 3 + axe] = etat3D.positions[3 * b + axe];
    }
  });
  attr.needsUpdate = true;
}

export function construireGraphe3D(typeGraphe) {
  const ancienId = etat3D.selection >= 0 ? etat3D.noeuds[etat3D.selection].id : null;
  etat3D.typeGraphe = typeGraphe;

  const graphe = etat3D.donnees[typeGraphe];
  etat3D.noeuds = graphe.noeuds;
  etat3D.aretes = graphe.aretes;
  etat3D.indexParId = {};
  etat3D.noeuds.forEach((noeud, i) => { etat3D.indexParId[noeud.id] = i; });

  const nbNoeuds = etat3D.noeuds.length;
  etat3D.positionsBase = new Float32Array(nbNoeuds * 3);
  etat3D.noeuds.forEach((noeud, i) => {
    etat3D.positionsBase[3 * i] = noeud.x;
    etat3D.positionsBase[3 * i + 1] = noeud.y;
    etat3D.positionsBase[3 * i + 2] = noeud.z;
  });
  etat3D.positions = calculerPositionsAffichees();

  etat3D.voisins = etat3D.noeuds.map(() => []);
  etat3D.aretes.forEach(([a, b]) => {
    etat3D.voisins[a].push(b);
    etat3D.voisins[b].push(a);
  });

  if (maillageNoeuds) {
    scene3D.scene.remove(maillageNoeuds);
    maillageNoeuds.geometry.dispose();
    maillageNoeuds.material.dispose();
  }
  if (maillageAretes) {
    scene3D.scene.remove(maillageAretes);
    geometrieAretes.dispose();
    maillageAretes.material.dispose();
  }

  maillageNoeuds = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    nbNoeuds
  );
  maillageNoeuds.frustumCulled = false;
  scene3D.scene.add(maillageNoeuds);

  const nbAretes = etat3D.aretes.length;
  const coordsAretes = new Float32Array(nbAretes * 6);
  etat3D.aretes.forEach(([a, b], k) => {
    for (let axe = 0; axe < 3; axe++) {
      coordsAretes[6 * k + axe] = etat3D.positions[3 * a + axe];
      coordsAretes[6 * k + 3 + axe] = etat3D.positions[3 * b + axe];
    }
  });

  geometrieAretes = new THREE.BufferGeometry();
  geometrieAretes.setAttribute('position', new THREE.BufferAttribute(coordsAretes, 3));
  geometrieAretes.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nbAretes * 6), 3));
  maillageAretes = new THREE.LineSegments(
    geometrieAretes,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 })
  );
  maillageAretes.frustumCulled = false;
  scene3D.scene.add(maillageAretes);

  etat3D.selection = ancienId !== null && etat3D.indexParId[ancienId] !== undefined
    ? etat3D.indexParId[ancienId]
    : -1;
  etat3D.survol = -1;

  if (rappelsInterface.remplirRecherche3D) rappelsInterface.remplirRecherche3D();
  const nbReactions = etat3D.noeuds.filter(estReaction).length;
  parId('info-reseau').textContent =
    `${nbNoeuds - nbReactions}${gettext(' métabolites')}` +
    `${nbReactions ? `, ${nbReactions}${gettext(' réactions')}` : ''}, ` +
    `${nbAretes}${gettext(' liens')}`;

  appliquerStyles3D();
}

function estMesureConcernee(mesure) {
  if (etat3D.modeVue === 'ref') return mesure.significance === 'baisse';
  if (etat3D.modeVue === 'cond') return mesure.significance === 'hausse';
  return mesure.significance === 'hausse' || mesure.significance === 'baisse';
}

function calculerStylesNoeuds() {
  const nbNoeuds = etat3D.noeuds.length;
  const visibles = new Array(nbNoeuds);
  const tailles = new Array(nbNoeuds);
  const couleurs = new Array(nbNoeuds);
  const roles = new Array(nbNoeuds);
  const avecDonnees = !!etat3D.mesures;
  const enVoie = etat3D.voiePrincipale >= 0;

  // 1. Style des métabolites
  for (let i = 0; i < nbNoeuds; i++) {
    const noeud = etat3D.noeuds[i];
    if (estReaction(noeud)) continue;

    const mesure = avecDonnees ? etat3D.mesures[noeud.id] : null;
    let hex, taille, role;
    if (!avecDonnees) {
      role = 'neutre';
      hex = COULEURS_3D.neutre;
      taille = 1 + Math.min(noeud.d, 12) * 0.05;
    } else if (!mesure) {
      role = 'absent';
      hex = enVoie ? COULEURS_3D.absentVoie : COULEURS_3D.absent;
      taille = enVoie ? 0.9 : 0.6;
    } else if (!estMesureConcernee(mesure)) {
      role = 'mesure';
      hex = COULEURS_3D.mesure;
      taille = 0.9;
    } else {
      role = 'concerne';
      hex = mesure.log2fc > 0 ? COULEURS_3D.cond : COULEURS_3D.ref;
      taille = 1.4 + 0.5 * Math.min(Math.abs(mesure.log2fc || 0), 4);
    }

    const dansVoie = estDansVoiesActives(noeud);
    const col = couleurThree(hex).clone();
    if (!dansVoie) {
      col.lerp(couleurFond, 0.8);
      taille *= 0.7;
    }
    roles[i] = role;
    tailles[i] = taille;
    couleurs[i] = col;
    visibles[i] = (!enVoie || dansVoie) && !(etat3D.masquerNonConcernes && (!dansVoie || (avecDonnees && role !== 'concerne')));
  }

  // 2. Style des réactions (dépendant des métabolites voisins)
  for (let i = 0; i < nbNoeuds; i++) {
    const noeud = etat3D.noeuds[i];
    if (!estReaction(noeud)) continue;

    const toucheConcerne = avecDonnees && etat3D.voisins[i].some((voisin) => roles[voisin] === 'concerne');
    const dansVoie = estDansVoiesActives(noeud);
    const col = couleurThree(toucheConcerne ? COULEURS_3D.reactionVive : COULEURS_3D.reaction).clone();
    let taille = toucheConcerne ? 0.95 : (enVoie ? 0.75 : 0.6);

    if (avecDonnees && !toucheConcerne) col.lerp(couleurFond, enVoie ? 0.2 : 0.6);
    if (!dansVoie) {
      col.lerp(couleurFond, 0.8);
      taille *= 0.7;
    }
    roles[i] = toucheConcerne ? 'concerne' : 'reaction';
    tailles[i] = taille;
    couleurs[i] = col;
    visibles[i] = (!enVoie || dansVoie) && !(etat3D.masquerNonConcernes && (!dansVoie || (avecDonnees && !toucheConcerne)));
  }

  return { visibles, tailles, couleurs, roles, avecDonnees };
}

export function appliquerStyles3D() {
  const styles = etat3D.styles = calculerStylesNoeuds();
  const nbNoeuds = etat3D.noeuds.length;
  const matrice = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const echelle = new THREE.Vector3();

  for (let i = 0; i < nbNoeuds; i++) {
    const rayon = styles.visibles[i] ? styles.tailles[i] * RAYON_NOEUD : 0;
    position.set(etat3D.positions[3 * i], etat3D.positions[3 * i + 1], etat3D.positions[3 * i + 2]);
    echelle.set(rayon, rayon, rayon);
    matrice.compose(position, rotation, echelle);
    maillageNoeuds.setMatrixAt(i, matrice);
    maillageNoeuds.setColorAt(i, styles.couleurs[i]);
  }
  maillageNoeuds.instanceMatrix.needsUpdate = true;
  if (maillageNoeuds.instanceColor) maillageNoeuds.instanceColor.needsUpdate = true;

  const couleursAttr = geometrieAretes.getAttribute('color');
  const tableau = couleursAttr.array;
  const enVoie = etat3D.voiePrincipale >= 0;

  etat3D.aretes.forEach(([a, b], k) => {
    let rgb;
    if (!styles.visibles[a] || !styles.visibles[b]) {
      rgb = COULEURS_ARETES.fond;
    } else if (styles.avecDonnees) {
      const nbConcernes = (styles.roles[a] === 'concerne' ? 1 : 0) + (styles.roles[b] === 'concerne' ? 1 : 0);
      if (nbConcernes === 2) rgb = COULEURS_ARETES.vive;
      else if (nbConcernes === 1) rgb = COULEURS_ARETES.normale;
      else rgb = enVoie ? COULEURS_ARETES.voie : COULEURS_ARETES.dim;
    } else {
      rgb = enVoie ? COULEURS_ARETES.voie : COULEURS_ARETES.normale;
    }
    for (let bout = 0; bout < 2; bout++) {
      tableau[6 * k + 3 * bout] = rgb[0];
      tableau[6 * k + 3 * bout + 1] = rgb[1];
      tableau[6 * k + 3 * bout + 2] = rgb[2];
    }
  });
  couleursAttr.needsUpdate = true;

  if (rappelsInterface.mettreAJourTopListe) rappelsInterface.mettreAJourTopListe();
  if (rappelsInterface.mettreAJourLegende3D) rappelsInterface.mettreAJourLegende3D();
  if (rappelsInterface.mettreAJourResumeReseau) rappelsInterface.mettreAJourResumeReseau();
  etat3D.doitRedessiner = true;
}

export function viserCamera(cible, distance, immediat = false) {
  const cibleActuelle = scene3D.controls ? scene3D.controls.target : new THREE.Vector3();
  const direction = scene3D.camera.position.clone().sub(cibleActuelle);
  if (direction.lengthSq() < 1e-4) direction.set(0.7, 0.4, 0.6);
  direction.normalize().multiplyScalar(distance);

  const nouvellePosition = cible.clone().add(direction);
  if (immediat || animationReduite) {
    scene3D.camera.position.copy(nouvellePosition);
    if (scene3D.controls) {
      scene3D.controls.target.copy(cible);
      scene3D.controls.update();
    } else {
      scene3D.camera.lookAt(cible);
    }
    scene3D.cameraVoulue = null;
  } else {
    scene3D.cameraVoulue = { target: cible, pos: nouvellePosition };
  }
  etat3D.doitRedessiner = true;
}

export function centrerSurNoeuds(indices, distanceMin = 60, immediat = false) {
  if (!indices.length) {
    viserCamera(new THREE.Vector3(), 560, immediat);
    return;
  }
  let cx = 0, cy = 0, cz = 0;
  indices.forEach((i) => {
    cx += etat3D.positions[3 * i];
    cy += etat3D.positions[3 * i + 1];
    cz += etat3D.positions[3 * i + 2];
  });
  cx /= indices.length;
  cy /= indices.length;
  cz /= indices.length;

  let rayonMax = 0;
  indices.forEach((i) => {
    const dist = Math.hypot(
      etat3D.positions[3 * i] - cx,
      etat3D.positions[3 * i + 1] - cy,
      etat3D.positions[3 * i + 2] - cz
    );
    rayonMax = Math.max(rayonMax, dist);
  });
  viserCamera(new THREE.Vector3(cx, cy, cz), Math.max(distanceMin, rayonMax * 2.6), immediat);
}

export function recentrerVue3D(immediat = false) {
  const styles = etat3D.styles;
  if (etat3D.voiePrincipale >= 0 && styles) {
    const visiblesVoie = [];
    etat3D.noeuds.forEach((_n, i) => { if (styles.visibles[i]) visiblesVoie.push(i); });
    if (visiblesVoie.length) {
      centrerSurNoeuds(visiblesVoie, 60, immediat);
      return;
    }
  }
  if (styles && styles.avecDonnees) {
    const concernes = [];
    etat3D.noeuds.forEach((noeud, i) => {
      if (styles.visibles[i] && styles.roles[i] === 'concerne' && !estReaction(noeud)) {
        concernes.push(i);
      }
    });
    if (concernes.length > 1) {
      centrerSurNoeuds(concernes, 80, immediat);
      return;
    }
  }
  viserCamera(new THREE.Vector3(), 560, immediat);
}
