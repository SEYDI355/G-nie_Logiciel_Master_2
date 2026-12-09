/* Réseau métabolique en 3D (tous les métabolites KEGG de Paramacrobiotus metropolitanus).
   - positions 3D calculées à l'avance (scripts/preparer_reseau_3d.py) -> data/reseau_3d.json
   - mesures par condition fournies par /api/jeux/<id>/mesures/ (partie « données » : actif / dormance)
   Dépend de Three.js (r128) et de Plotly (volcano, heatmap), chargés dans le gabarit. */
(function () {
  'use strict';
  var labo = document.getElementById('labo');
  var canvas = document.getElementById('canvas-reseau');
  if (!labo || !canvas) { return; }
  var $ = function (id) { return document.getElementById(id); };
  var message = $('message-scene');
  if (!window.THREE) { message.textContent = gettext('La bibliothèque 3D n’a pas pu être chargée (connexion Internet nécessaire).'); return; }

  var FOND = 0x0f1c19;
  var RAYON_NOEUD = 1.6;
  var COUL = { neutre: '#79b6a3', reaction: '#8da3c8', reactionVive: '#b9ccf0', absent: '#2f423c', mesure: '#6e9488', ref: '#7fcf7a', cond: '#e8a93a', absentVoie: '#6f9488' };
  var ARETE = { normale: [0.30, 0.45, 0.42], dim: [0.11, 0.18, 0.16], vive: [0.72, 0.90, 0.64], fond: [0.059, 0.11, 0.098], voie: [0.42, 0.62, 0.56] };
  var reduit = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true }); }
  catch (e) { message.textContent = gettext('WebGL n’est pas disponible sur ce navigateur : le réseau 3D ne peut pas s’afficher.'); return; }
  renderer.setClearColor(FOND, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(50, 1, 1, 6000);

  /* ---------- état ---------- */
  var S = {
    data: null, graphe: 'mono', noeuds: [], aretes: [], idx: {}, voisins: [], pos: null,
    mesures: null, resume: null, reference: '', condition: '', vue: 'cmp', voie: -1, masquer: false, auto: false,
    selection: -1, survol: -1, st: null, dirty: true, pos0: null, reactionsAvant: false, listeDegre: false, figure: null
  };
  var cacheVoie = {};
  var meshN = null, lignes = null, geoLignes = null;
  var cam = { theta: 0.7, phi: 1.15, dist: 560, cible: new THREE.Vector3() };
  var voulu = { cible: new THREE.Vector3(), dist: 560 };
  var cacheCouleurs = {};
  var couleur = function (hex) { return cacheCouleurs[hex] || (cacheCouleurs[hex] = new THREE.Color(hex)); };
  var fondCouleur = new THREE.Color(FOND);

  /* ---------- utilitaires ---------- */
  function libelle(i) { var n = S.noeuds[i]; return n.nom || n.id; }
  function estReaction(i) { return S.noeuds[i].t === 'r'; }
  function txt(parent, tag, texte, classe) { var e = document.createElement(tag); e.textContent = texte; if (classe) { e.className = classe; } parent.appendChild(e); return e; }
  function fmt(x, d) { return (x === null || x === undefined || isNaN(x)) ? '–' : Number(x).toFixed(d === undefined ? 2 : d).replace('.', ','); }
  function fmtP(x) { return (x === null || x === undefined) ? '–' : (x < 0.001 ? x.toExponential(1).replace('.', ',') : fmt(x, 3)); }
  function nomVoie(k) { return S.data.voies[k].nom; }

  /* ---------- vue « une seule voie » : disposition 3D calculée sur la voie seule (force dirigée) ---------- */
  function disposerVoie() {
    var idx = [], loc = {}, K = 10, i, j, it;
    S.noeuds.forEach(function (n, k) { if (n.v && n.v.indexOf(S.voie) >= 0) { loc[k] = idx.length; idx.push(k); } });
    var n = idx.length, liens = [];
    S.aretes.forEach(function (e) { if (loc[e[0]] !== undefined && loc[e[1]] !== undefined) { liens.push([loc[e[0]], loc[e[1]]]); } });
    var graine = 1234 + S.voie * 7919 + (S.graphe === 'bip' ? 1 : 0);
    function alea() { graine = (graine + 0x6D2B79F5) | 0; var t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    var x = new Float32Array(n * 3), d = new Float32Array(n * 3), R0 = K * Math.cbrt(Math.max(n, 1));
    for (i = 0; i < n; i++) {
      var u = alea() * 2 - 1, th = alea() * 2 * Math.PI, sn = Math.sqrt(1 - u * u), r = R0 * Math.cbrt(alea());
      x[3 * i] = r * sn * Math.cos(th); x[3 * i + 1] = r * u; x[3 * i + 2] = r * sn * Math.sin(th);
    }
    var T = n > 400 ? 150 : 300, t0 = K * 3, t = t0, refroidir = Math.pow(0.05 / t0, 1 / T);
    for (it = 0; it < T; it++) {
      d.fill(0);
      for (i = 0; i < n; i++) {                                   // répulsion entre tous les nœuds
        for (j = i + 1; j < n; j++) {
          var dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
          var f = K * K / (dx * dx + dy * dy + dz * dz + 0.01);
          d[3 * i] += dx * f; d[3 * i + 1] += dy * f; d[3 * i + 2] += dz * f; d[3 * j] -= dx * f; d[3 * j + 1] -= dy * f; d[3 * j + 2] -= dz * f;
        }
      }
      liens.forEach(function (l) {                                // attraction le long des liens
        var a = l[0], b = l[1], dx = x[3 * a] - x[3 * b], dy = x[3 * a + 1] - x[3 * b + 1], dz = x[3 * a + 2] - x[3 * b + 2];
        var f = Math.sqrt(dx * dx + dy * dy + dz * dz) / K;
        d[3 * a] -= dx * f; d[3 * a + 1] -= dy * f; d[3 * a + 2] -= dz * f; d[3 * b] += dx * f; d[3 * b + 1] += dy * f; d[3 * b + 2] += dz * f;
      });
      for (i = 0; i < n; i++) {                                   // légère gravité + déplacement limité par la « température »
        var gx = d[3 * i] - 0.4 * x[3 * i], gy = d[3 * i + 1] - 0.4 * x[3 * i + 1], gz = d[3 * i + 2] - 0.4 * x[3 * i + 2];
        var len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1, pas = Math.min(len, t) / len;
        x[3 * i] += gx * pas; x[3 * i + 1] += gy * pas; x[3 * i + 2] += gz * pas;
      }
      t *= refroidir;
    }
    var cx = 0, cy = 0, cz = 0;
    for (i = 0; i < n; i++) { cx += x[3 * i]; cy += x[3 * i + 1]; cz += x[3 * i + 2]; }
    for (i = 0; i < n; i++) { x[3 * i] -= cx / n; x[3 * i + 1] -= cy / n; x[3 * i + 2] -= cz / n; }
    return { idx: idx, xyz: x };
  }
  function positionsAffichees() {
    var p = new Float32Array(S.pos0);
    if (S.voie < 0) { return p; }
    var cle = S.graphe + ':' + S.voie, l = cacheVoie[cle] || (cacheVoie[cle] = disposerVoie());
    l.idx.forEach(function (i, k) { p[3 * i] = l.xyz[3 * k]; p[3 * i + 1] = l.xyz[3 * k + 1]; p[3 * i + 2] = l.xyz[3 * k + 2]; });
    return p;
  }
  function repositionner() {                                      // met à jour positions des nœuds et des liens après un changement de voie
    S.pos = positionsAffichees();
    var attr = geoLignes.getAttribute('position'), a = attr.array;
    S.aretes.forEach(function (e, k) {
      for (var c = 0; c < 3; c++) { a[6 * k + c] = S.pos[3 * e[0] + c]; a[6 * k + 3 + c] = S.pos[3 * e[1] + c]; }
    });
    attr.needsUpdate = true;
  }

  /* ---------- construction de la scène pour un graphe (« mono » : métabolites ; « bip » : + réactions) ---------- */
  function construire(nom) {
    var ancienId = S.selection >= 0 ? S.noeuds[S.selection].id : null;
    S.graphe = nom;
    var g = S.data[nom];
    S.noeuds = g.noeuds; S.aretes = g.aretes; S.idx = {};
    S.noeuds.forEach(function (n, i) { S.idx[n.id] = i; });
    var N = S.noeuds.length;
    S.pos0 = new Float32Array(N * 3);
    S.noeuds.forEach(function (n, i) { S.pos0[3 * i] = n.x; S.pos0[3 * i + 1] = n.y; S.pos0[3 * i + 2] = n.z; });
    S.pos = positionsAffichees();
    S.voisins = S.noeuds.map(function () { return []; });
    S.aretes.forEach(function (e) { S.voisins[e[0]].push(e[1]); S.voisins[e[1]].push(e[0]); });

    if (meshN) { scene.remove(meshN); meshN.geometry.dispose(); meshN.material.dispose(); }
    if (lignes) { scene.remove(lignes); geoLignes.dispose(); lignes.material.dispose(); }

    meshN = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    meshN.frustumCulled = false;
    scene.add(meshN);

    var E = S.aretes.length, p = new Float32Array(E * 6);
    S.aretes.forEach(function (e, k) {
      for (var c = 0; c < 3; c++) { p[6 * k + c] = S.pos[3 * e[0] + c]; p[6 * k + 3 + c] = S.pos[3 * e[1] + c]; }
    });
    geoLignes = new THREE.BufferGeometry();
    geoLignes.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geoLignes.setAttribute('color', new THREE.BufferAttribute(new Float32Array(E * 6), 3));
    lignes = new THREE.LineSegments(geoLignes, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }));
    lignes.frustumCulled = false;
    scene.add(lignes);

    S.selection = ancienId !== null && S.idx[ancienId] !== undefined ? S.idx[ancienId] : -1;
    S.survol = -1;
    remplirRecherche();
    var nbReactions = S.noeuds.filter(function (n) { return n.t === 'r'; }).length;
    $('info-reseau').textContent = (N - nbReactions) + gettext(' métabolites') + (nbReactions ? ', ' + nbReactions + gettext(' réactions') : '') + ', ' + E + ' liens';
    appliquer();
  }

  /* ---------- styles (couleur, taille, visibilité) selon condition, voie et options ---------- */
  function concerne(m) {
    if (S.vue === 'ref') { return m.significance === 'baisse'; }
    if (S.vue === 'cond') { return m.significance === 'hausse'; }
    return m.significance === 'hausse' || m.significance === 'baisse';
  }
  function calculer() {
    var N = S.noeuds.length, vis = new Array(N), sc = new Array(N), col = new Array(N), role = new Array(N), i;
    var donnees = !!S.mesures;
    var membre = function (k) { return S.voie < 0 || (S.noeuds[k].v || []).indexOf(S.voie) >= 0; };
    for (i = 0; i < N; i++) {
      var n = S.noeuds[i];
      if (n.t === 'r') { continue; }
      var m = donnees ? S.mesures[n.id] : null, c, s, r;
      if (!donnees) { r = 'neutre'; c = COUL.neutre; s = 1 + Math.min(n.d, 12) * 0.05; }
      else if (!m) { r = 'absent'; c = S.voie >= 0 ? COUL.absentVoie : COUL.absent; s = S.voie >= 0 ? 0.9 : 0.6; }
      else if (!concerne(m)) { r = 'mesure'; c = COUL.mesure; s = 0.9; }
      else { r = 'concerne'; c = (m.log2fc > 0) ? COUL.cond : COUL.ref; s = 1.4 + 0.5 * Math.min(Math.abs(m.log2fc || 0), 4); }
      var dans = membre(i), col1 = couleur(c).clone();
      if (!dans) { col1.lerp(fondCouleur, 0.8); s *= 0.7; }
      role[i] = r; sc[i] = s; col[i] = col1;
      vis[i] = (S.voie < 0 || dans) && !(S.masquer && (!dans || (donnees && r !== 'concerne')));
    }
    for (i = 0; i < N; i++) {                              // réactions (graphe « bip »)
      if (S.noeuds[i].t !== 'r') { continue; }
      var touche = donnees && S.voisins[i].some(function (j) { return role[j] === 'concerne'; });
      var d2 = membre(i), c2 = couleur(touche ? COUL.reactionVive : COUL.reaction).clone(), s2 = touche ? 0.95 : (S.voie >= 0 ? 0.75 : 0.6);
      if (donnees && !touche) { c2.lerp(fondCouleur, S.voie >= 0 ? 0.2 : 0.6); }
      if (!d2) { c2.lerp(fondCouleur, 0.8); s2 *= 0.7; }
      role[i] = touche ? 'concerne' : 'reaction'; sc[i] = s2; col[i] = c2;
      vis[i] = (S.voie < 0 || d2) && !(S.masquer && (!d2 || (donnees && !touche)));
    }
    return { vis: vis, sc: sc, col: col, role: role, donnees: donnees };
  }
  function appliquer() {
    var st = S.st = calculer(), N = S.noeuds.length, i;
    var m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3();
    for (i = 0; i < N; i++) {
      var s = st.vis[i] ? st.sc[i] * RAYON_NOEUD : 0;
      p.set(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]); v.set(s, s, s);
      m4.compose(p, q, v);
      meshN.setMatrixAt(i, m4); meshN.setColorAt(i, st.col[i]);
    }
    meshN.instanceMatrix.needsUpdate = true;
    if (meshN.instanceColor) { meshN.instanceColor.needsUpdate = true; }

    var cols = geoLignes.getAttribute('color'), a = cols.array;
    S.aretes.forEach(function (e, k) {
      var x = e[0], y = e[1], c;
      if (!st.vis[x] || !st.vis[y]) { c = ARETE.fond; }
      else if (st.donnees) { var n = (st.role[x] === 'concerne' ? 1 : 0) + (st.role[y] === 'concerne' ? 1 : 0); c = n === 2 ? ARETE.vive : (n === 1 ? ARETE.normale : (S.voie >= 0 ? ARETE.voie : ARETE.dim)); }
      else if (S.voie >= 0) { c = ARETE.voie; }
      else { c = ARETE.normale; }
      for (var j = 0; j < 2; j++) { a[6 * k + 3 * j] = c[0]; a[6 * k + 3 * j + 1] = c[1]; a[6 * k + 3 * j + 2] = c[2]; }
    });
    cols.needsUpdate = true;
    majListes(); majLegende(); majInfo(); S.dirty = true;
  }

  /* ---------- caméra : rotation, zoom, déplacement ---------- */
  function majCamera() {
    cam.phi = Math.max(0.05, Math.min(Math.PI - 0.05, cam.phi));
    camera.position.set(cam.cible.x + cam.dist * Math.sin(cam.phi) * Math.cos(cam.theta), cam.cible.y + cam.dist * Math.cos(cam.phi),
                        cam.cible.z + cam.dist * Math.sin(cam.phi) * Math.sin(cam.theta));
    camera.lookAt(cam.cible);
    camera.updateMatrixWorld();
  }
  function centrerSur(indices, distMin) {
    if (!indices.length) { voulu.cible.set(0, 0, 0); voulu.dist = 560; return; }
    var cx = 0, cy = 0, cz = 0;
    indices.forEach(function (i) { cx += S.pos[3 * i]; cy += S.pos[3 * i + 1]; cz += S.pos[3 * i + 2]; });
    cx /= indices.length; cy /= indices.length; cz /= indices.length;
    var r = 0;
    indices.forEach(function (i) { r = Math.max(r, Math.hypot(S.pos[3 * i] - cx, S.pos[3 * i + 1] - cy, S.pos[3 * i + 2] - cz)); });
    voulu.cible.set(cx, cy, cz); voulu.dist = Math.max(distMin || 60, r * 2.6);
    S.dirty = true;
  }
  function recentrer() {
    if (S.voie >= 0 && S.st) {                                 // vue « une voie » : cadre toute la voie
      var tous = []; S.noeuds.forEach(function (n, i) { if (S.st.vis[i]) { tous.push(i); } });
      if (tous.length) { centrerSur(tous, 60); return; }
    }
    if (S.st && S.st.donnees) {
      var c = []; S.noeuds.forEach(function (n, i) { if (S.st.vis[i] && S.st.role[i] === 'concerne' && n.t !== 'r') { c.push(i); } });
      if (c.length > 1) { centrerSur(c, 80); return; }
    }
    voulu.cible.set(0, 0, 0); voulu.dist = 560; S.dirty = true;
  }

  /* ---------- sélection et détails ---------- */
  function selectionner(i) {
    S.selection = i; S.dirty = true;
    afficherDetail(i);
    if (i >= 0) { voulu.cible.set(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]); voulu.dist = Math.min(cam.dist, 150); }
  }
  function selectionnerParId(id) {
    if (S.idx[id] === undefined) { return false; }
    selectionner(S.idx[id]); return true;
  }
  function afficherDetail(i) {
    var z = $('detail-contenu'); z.replaceChildren();
    if (i < 0) { txt(z, 'p', gettext('Cliquez sur un point du réseau.'), 'muted'); return; }
    var n = S.noeuds[i];
    if (n.t === 'r') {
      txt(z, 'h3', gettext('Réaction ') + n.id);
      txt(z, 'p', (n.g || 0) + gettext(' gène(s) associé(s)') + ((n.ec && n.ec.length) ? ', EC ' + n.ec.join(', ') : '') + '.');
    } else {
      txt(z, 'h3', libelle(i));
      var p = txt(z, 'p', 'Identifiant KEGG : ');
      if (/^C\d{5}$/.test(n.id)) { var a = txt(p, 'a', n.id); a.href = 'https://www.kegg.jp/entry/' + n.id; a.target = '_blank'; a.rel = 'noopener'; } else { p.appendChild(document.createTextNode(n.id)); }
      var m = S.mesures ? S.mesures[n.id] : null;
      if (S.mesures && !m) { txt(z, 'p', gettext('Non mesuré dans ce jeu de données.'), 'muted'); }
      if (m) {
        var etiquette = { hausse: gettext('plus abondant en ') + S.condition, baisse: gettext('plus abondant en ') + S.reference, ns: gettext('pas de différence significative') }[m.significance] || m.significance;
        var b = txt(z, 'p', ''); txt(b, 'span', etiquette, 'badge-sig badge-' + m.significance);
        txt(z, 'p', gettext('log2 fold change') + ' (' + S.condition + ' / ' + S.reference + ') : ' + fmt(m.log2fc));
        txt(z, 'p', gettext('Abondance moyenne') + ' : ' + fmt(m.control_value, 0) + ' (' + S.reference + ') ' + gettext('contre') + ' ' + fmt(m.value, 0) + ' (' + S.condition + ')');
        txt(z, 'p', 'p-value : ' + fmtP(m.pvalue) + gettext(', ajustée (BH) : ') + fmtP(m.padj_bh));
      }
    }
    txt(z, 'p', 'Connexions : ' + n.d + (n.b ? gettext(', centralité : ') + fmt(n.b, 3) : ''));
    if (n.v && n.v.length) {
      txt(z, 'p', gettext('Voies métaboliques (') + n.v.length + ') :');
      var ul = document.createElement('ul'); n.v.slice(0, 8).forEach(function (k) { txt(ul, 'li', nomVoie(k)); });
      if (n.v.length > 8) { txt(ul, 'li', '… et ' + (n.v.length - 8) + ' autres'); }
      z.appendChild(ul);
    }
  }

  /* ---------- listes, légende, recherche ---------- */
  function topIndices() {
    var st = S.st, liste = [];
    S.listeDegre = false;
    if (st && st.donnees) {
      S.noeuds.forEach(function (n, i) { if (n.t !== 'r' && st.vis[i] && st.role[i] === 'concerne') { liste.push(i); } });
      liste.sort(function (a, b) { return Math.abs(S.mesures[S.noeuds[b].id].log2fc) - Math.abs(S.mesures[S.noeuds[a].id].log2fc); });
      if (!liste.length && S.voie >= 0) {                       // aucun métabolite concerné dans cette voie : repli sur les plus connectés
        S.listeDegre = true;
        S.noeuds.forEach(function (n, i) { if (n.t !== 'r' && st.vis[i]) { liste.push(i); } });
        liste.sort(function (a, b) { return S.noeuds[b].d - S.noeuds[a].d; });
      }
    } else {
      S.noeuds.forEach(function (n, i) { if (n.t !== 'r' && (!st || st.vis[i]) && (S.voie < 0 || n.v.indexOf(S.voie) >= 0)) { liste.push(i); } });
      liste.sort(function (a, b) { return S.noeuds[b].d - S.noeuds[a].d; });
    }
    return liste.slice(0, 12);
  }
  function majListes() {
    var ol = $('top-liste'); ol.replaceChildren();
    var tops = topIndices();
    var avec = !!(S.st && S.st.donnees) && !S.listeDegre;
    $('titre-top').textContent = avec ? gettext('Métabolites concernés') : (S.voie >= 0 ? gettext('Les plus connectés de cette voie') : gettext('Les plus connectés'));
    tops.forEach(function (i) {
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.className = 'lien-noeud';
      txt(b, 'span', libelle(i));
      txt(b, 'span', avec ? (S.mesures[S.noeuds[i].id].log2fc > 0 ? '+' : '−') + fmt(Math.abs(S.mesures[S.noeuds[i].id].log2fc)) : String(S.noeuds[i].d), 'val');
      b.addEventListener('click', function () { selectionner(i); });
      li.appendChild(b); ol.appendChild(li);
    });
  }
  function majInfo() {
    var nm = 0, nr = 0, nl = 0;
    S.noeuds.forEach(function (n, i) { if (!S.st || S.st.vis[i]) { if (n.t === 'r') { nr++; } else { nm++; } } });
    if (S.voie < 0) { nm = S.noeuds.length; nr = 0; S.noeuds.forEach(function (n) { if (n.t === 'r') { nr++; } }); nm -= nr; nl = S.aretes.length; }
    else { S.aretes.forEach(function (e) { if (!S.st || (S.st.vis[e[0]] && S.st.vis[e[1]])) { nl++; } }); }
    $('info-reseau').textContent = (S.voie >= 0 ? nomVoie(S.voie) + ' : ' : '') + nm + gettext(' métabolites') + (nr ? ', ' + nr + gettext(' réactions') : '') + ', ' + nl + ' liens';
  }
  function majLegende() {
    var z = $('legende'); z.replaceChildren();
    var ul = document.createElement('ul');
    var ligne = function (hex, texte) { var li = document.createElement('li'); var p = document.createElement('i'); p.className = 'pastille'; p.style.background = hex; li.appendChild(p); li.appendChild(document.createTextNode(texte)); ul.appendChild(li); };
    if (S.mesures) {
      ligne(COUL.ref, gettext('Plus abondant en ') + S.reference); ligne(COUL.cond, gettext('Plus abondant en ') + S.condition);
      ligne(COUL.mesure, gettext('Mesuré, sans différence nette')); ligne(S.voie >= 0 ? COUL.absentVoie : COUL.absent, gettext('Non mesuré dans ce jeu'));
      txt(z, 'p', gettext('La taille d’un point suit |log2FC|.'));
    } else { ligne(COUL.neutre, gettext('Métabolite')); txt(z, 'p', gettext('Chargez un jeu de données pour colorer le réseau selon la condition.')); }
    if (S.graphe === 'bip') { ligne(COUL.reaction, gettext('Réaction (enzyme)')); }
    z.appendChild(ul);
  }
  function remplirRecherche() {
    var dl = $('liste-metabolites'); dl.replaceChildren();
    S.noeuds.forEach(function (n) { if (n.t !== 'r' && n.nom) { var o = document.createElement('option'); o.value = n.nom; dl.appendChild(o); } });
  }
  function chercher(valeur) {
    var v = (valeur || '').trim().toLowerCase(); if (!v) { return; }
    var trouve = -1;
    S.noeuds.forEach(function (n, i) { if (trouve < 0 && n.t !== 'r' && (n.id.toLowerCase() === v || (n.nom && n.nom.toLowerCase() === v))) { trouve = i; } });
    if (trouve < 0) { S.noeuds.forEach(function (n, i) { if (trouve < 0 && n.t !== 'r' && ((n.nom && n.nom.toLowerCase().indexOf(v) >= 0) || n.id.toLowerCase().indexOf(v) >= 0)) { trouve = i; } }); }
    if (trouve < 0) { message.textContent = gettext('Aucun métabolite ne correspond à « ') + valeur + ' ».'; return; }
    message.textContent = ''; selectionner(trouve);
  }

  /* ---------- étiquettes HTML posées sur la scène ---------- */
  var zoneEtiq = $('etiquettes'), etiqs = {}, vec = new THREE.Vector3();
  function indicesEtiquetes() {
    var l = []; if (S.selection >= 0) { l.push(S.selection); } if (S.survol >= 0 && S.survol !== S.selection) { l.push(S.survol); }
    if (S.voie >= 0 && S.st) {                               // vue « une voie » : jusqu'à 40 noms (concernés, puis mesurés, puis les plus connectés)
      var cand = [];
      S.noeuds.forEach(function (n, i) { if (n.t !== 'r' && S.st.vis[i] && l.indexOf(i) < 0) { cand.push(i); } });
      var poids = function (i) { return (S.st.role[i] === 'concerne' ? 1e6 : 0) + (S.mesures && S.mesures[S.noeuds[i].id] ? 1e3 : 0) + S.noeuds[i].d; };
      cand.sort(function (a, b) { return poids(b) - poids(a); });
      cand.slice(0, 40).forEach(function (i) { l.push(i); });
    } else if (S.selection < 0) { topIndices().slice(0, 8).forEach(function (i) { if (l.indexOf(i) < 0) { l.push(i); } }); }
    return l;
  }
  function majEtiquettes() {
    var W = canvas.clientWidth, H = canvas.clientHeight, utiles = indicesEtiquetes(), vus = {};
    utiles.forEach(function (i) {
      vec.set(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]).project(camera);
      var e = etiqs[i]; if (!e) { e = etiqs[i] = document.createElement('span'); zoneEtiq.appendChild(e); }
      e.textContent = libelle(i); e.className = 'etiquette' + (i === S.selection ? ' choisie' : '');
      e.style.display = vec.z < 1 && (!S.st || S.st.vis[i]) ? '' : 'none';
      e.style.left = ((vec.x * 0.5 + 0.5) * W) + 'px'; e.style.top = ((-vec.y * 0.5 + 0.5) * H) + 'px'; vus[i] = true;
    });
    Object.keys(etiqs).forEach(function (k) { if (!vus[k]) { etiqs[k].remove(); delete etiqs[k]; } });
  }

  /* ---------- sélection à la souris (projection écran) ---------- */
  function pointer(clientX, clientY) {
    var r = canvas.getBoundingClientRect(), mx = clientX - r.left, my = clientY - r.top, W = r.width, H = r.height;
    var meilleur = -1, zMin = 2, fov = camera.fov * Math.PI / 180;
    for (var i = 0; i < S.noeuds.length; i++) {
      if (S.st && !S.st.vis[i]) { continue; }
      vec.set(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]);
      var dist = camera.position.distanceTo(vec);
      vec.project(camera); if (vec.z > 1) { continue; }
      var dx = (vec.x * 0.5 + 0.5) * W - mx, dy = (-vec.y * 0.5 + 0.5) * H - my;
      var rpx = (S.st ? S.st.sc[i] : 1) * RAYON_NOEUD * H / (2 * Math.tan(fov / 2) * dist);
      var seuil = Math.max(8, rpx + 3);
      if (dx * dx + dy * dy < seuil * seuil && vec.z < zMin) { zMin = vec.z; meilleur = i; }
    }
    return meilleur;
  }

  var drag = null, pointeurs = {}, pincement = 0;
  canvas.addEventListener('pointerdown', function (e) {
    canvas.setPointerCapture(e.pointerId); pointeurs[e.pointerId] = { x: e.clientX, y: e.clientY };
    drag = { x: e.clientX, y: e.clientY, depart: { x: e.clientX, y: e.clientY }, deplace: false, pan: e.shiftKey || e.button === 2 };
    canvas.classList.add('saisi'); canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', function (e) {
    pointeurs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(pointeurs);
    if (ids.length === 2) {                                           // pincement tactile : zoom
      var a = pointeurs[ids[0]], b = pointeurs[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pincement) { cam.dist = Math.max(25, Math.min(1500, cam.dist * pincement / d)); voulu.dist = cam.dist; S.dirty = true; }
      pincement = d; return;
    }
    if (!drag) { var h = pointer(e.clientX, e.clientY); if (h !== S.survol) { S.survol = h; S.dirty = true; canvas.style.cursor = h >= 0 ? 'pointer' : ''; } return; }
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (Math.abs(e.clientX - drag.depart.x) + Math.abs(e.clientY - drag.depart.y) > 4) { drag.deplace = true; }
    if (drag.pan) {
      var k = cam.dist * 0.0016, droite = new THREE.Vector3(), haut = new THREE.Vector3();
      droite.setFromMatrixColumn(camera.matrixWorld, 0); haut.setFromMatrixColumn(camera.matrixWorld, 1);
      cam.cible.addScaledVector(droite, -dx * k).addScaledVector(haut, dy * k); voulu.cible.copy(cam.cible);
    } else { cam.theta -= dx * 0.006; cam.phi -= dy * 0.006; }
    S.dirty = true;
  });
  function lacher(e) {
    delete pointeurs[e.pointerId]; pincement = 0; canvas.classList.remove('saisi');
    if (drag && !drag.deplace && Object.keys(pointeurs).length === 0) { var h = pointer(e.clientX, e.clientY); selectionner(h); }
    drag = null;
  }
  canvas.addEventListener('pointerup', lacher); canvas.addEventListener('pointercancel', lacher);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault(); cam.dist = Math.max(25, Math.min(1500, cam.dist * Math.exp(e.deltaY * 0.0012))); voulu.dist = cam.dist; S.dirty = true;
  }, { passive: false });
  canvas.addEventListener('keydown', function (e) {
    var pas = 0.12, ok = true;
    if (e.key === 'ArrowLeft') { cam.theta += pas; } else if (e.key === 'ArrowRight') { cam.theta -= pas; }
    else if (e.key === 'ArrowUp') { cam.phi += pas; } else if (e.key === 'ArrowDown') { cam.phi -= pas; }
    else if (e.key === '+' || e.key === '=') { cam.dist *= 0.88; voulu.dist = cam.dist; } else if (e.key === '-') { cam.dist *= 1.14; voulu.dist = cam.dist; }
    else { ok = false; }
    if (ok) { e.preventDefault(); S.dirty = true; }
  });

  /* ---------- boucle de rendu ---------- */
  function ajuster() {
    var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) { return; }
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); S.dirty = true;
  }
  if (window.ResizeObserver) { new ResizeObserver(ajuster).observe($('scene')); } else { window.addEventListener('resize', ajuster); }
  var dernier = performance.now();
  function boucle(t) {
    var dt = Math.min((t - dernier) / 1000, 0.1); dernier = t;
    if (S.auto && !drag) { cam.theta += dt * 0.12; S.dirty = true; }
    var dd = voulu.dist - cam.dist, dc = cam.cible.distanceTo(voulu.cible);
    if (Math.abs(dd) > 0.5 || dc > 0.3) {
      var k = reduit ? 1 : 1 - Math.exp(-dt * 6);
      cam.dist += dd * k; cam.cible.lerp(voulu.cible, k); S.dirty = true;
    }
    if (S.dirty && S.data && !$('scene').hidden) { majCamera(); renderer.render(scene, camera); majEtiquettes(); S.dirty = false; }
    requestAnimationFrame(boucle);
  }

  /* ---------- données par condition (partie « données ») ---------- */
  function chargerMesures(condition) {
    if (!labo.dataset.mesures) { return Promise.resolve(); }
    $('aide-condition').textContent = gettext('Chargement des mesures…');
    return fetch(labo.dataset.mesures + (condition ? '?condition=' + encodeURIComponent(condition) : ''), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) { throw new Error(d.error || 'Erreur serveur'); } return d; }); })
      .then(function (d) {
        var sm = d.summary;
        S.mesures = d.measurements; S.reference = sm.control_condition; S.condition = sm.selected_condition; S.resume = sm;
        var sel = $('cond-comparee'); sel.replaceChildren();
        sm.conditions.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; o.selected = c === sm.selected_condition; sel.appendChild(o); });
        sel.hidden = sm.conditions.length <= 1;                   // une seule condition à comparer : rien à choisir, on masque la liste
        $('lib-ref').textContent = 'En ' + sm.control_condition + gettext(' (référence)');
        $('lib-cond').textContent = 'En ' + sm.selected_condition;
        $('aide-condition').textContent = gettext('Les métabolites concernés sont ceux dont l’abondance diffère significativement (p < 0,05 et |log2FC| > 1).');
        var dl = $('resume'); dl.replaceChildren();
        [[gettext('Conditions'), sm.control_condition + ' / ' + sm.selected_condition], [gettext('Métabolites comparés'), sm.total_rows], [gettext('Retrouvés dans le réseau'), sm.in_graph_count],
         [gettext('Significatifs'), sm.significant_count]].forEach(function (p) { txt(dl, 'dt', p[0]); txt(dl, 'dd', String(p[1])); });
        if (sm.unmapped_examples && sm.unmapped_examples.length) { txt(dl, 'dt', 'Non reconnus'); txt(dl, 'dd', sm.unmapped_examples.slice(0, 4).join(', ')); }
        appliquer(); if (S.selection >= 0) { afficherDetail(S.selection); }
        recentrer();
      })
      .catch(function (e) { S.mesures = null; $('aide-condition').textContent = 'Mesures indisponibles : ' + e.message; appliquer(); });
  }

  /* ---------- volcano plot et heatmap (Plotly) ---------- */
  function fermerFigure() {
    S.figure = null; $('vue-figure').hidden = true; $('scene').hidden = false; ajuster(); S.dirty = true;
    document.querySelectorAll('.outil').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.outil === 'reseau')); });
  }
  function ouvrirFigure(type) {
    var url = labo.dataset[type];
    if (!url || !window.Plotly) { message.textContent = !window.Plotly ? gettext('Plotly n’a pas pu être chargé (connexion Internet nécessaire).') : ''; return; }
    S.figure = type;
    $('scene').hidden = true; $('vue-figure').hidden = false;
    var zone = $('graphe-plotly'); zone.replaceChildren(); zone.classList.remove('volcano-sombre'); txt(zone, 'p', 'Calcul de la figure…', 'muted');
    var enVoie = S.voie >= 0, suffixe = enVoie ? gettext(' — voie : ') + nomVoie(S.voie) : '';
    $('titre-figure').textContent = (type === 'volcano' ? gettext('Volcano plot') : (enVoie ? gettext('Heatmap des métabolites : ') : gettext('Heatmap des métabolites les plus changés : ')) + S.reference + ' ' + gettext('et') + ' ' + S.condition) + suffixe;
    var q = '?condition=' + encodeURIComponent(S.condition);
    if (enVoie) {                                              // la figure ne porte que sur les métabolites de la voie choisie
      var ids = []; S.noeuds.forEach(function (n) { if (n.t !== 'r' && n.v && n.v.indexOf(S.voie) >= 0) { ids.push(n.id); } });
      q += '&ids=' + encodeURIComponent(ids.join(','));
    }
    if (type === 'heatmap') { q += '&n=' + (enVoie ? 150 : 40); }
    fetch(url + q)
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) { throw new Error(d.error || 'Erreur serveur'); } return d; }); })
      .then(function (d) {
        zone.replaceChildren();
        if (type === 'volcano' && !d.ids.length) { txt(zone, 'p', gettext('Aucun métabolite de cette voie n’est mesuré dans ce jeu de données.'), 'muted'); return; }
        (type === 'volcano' ? tracerVolcano : tracerHeatmap)(zone, d);
      })
      .catch(function (e) { zone.replaceChildren(); txt(zone, 'p', 'Figure indisponible : ' + e.message, 'error'); });
  }
  var POLICE = { family: 'Atkinson Hyperlegible, system-ui, sans-serif', color: '#15231f' };
  /* Volcano plot au style de la maquette : carte sombre, légende en haut (points puis lignes de seuil),
     lignes de seuil pointillées avec un rond à chaque extrémité, étiquettes « Nom (x, y) » placées sans se chevaucher. */
  var POS_ETIQUETTE = ['top right', 'top left', 'bottom right', 'bottom left', 'middle right', 'middle left', 'top center', 'bottom center'];
  function rectEtiquette(pos, px, py, w, h) {
    var m = pos.split(' '), x0, y0;
    x0 = m[1] === 'right' ? px + 7 : (m[1] === 'left' ? px - 7 - w : px - w / 2);
    y0 = m[0] === 'top' ? py - 7 - h : (m[0] === 'bottom' ? py + 7 : py - h / 2);
    return { x0: x0, y0: y0, x1: x0 + w, y1: y0 + h };
  }
  function chevauche(a, b) { return !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0); }
  function placerEtiquettes(candidats, pts, plotW, plotH) {      // choisit pour chaque nom une position libre ; sinon le nom n'est pas écrit (il reste au survol)
    var pris = [], res = {}, H = 16;
    candidats.forEach(function (i) {
      var w = pts[i].larg, choix = null;
      for (var k = 0; k < POS_ETIQUETTE.length && !choix; k++) {
        var r = rectEtiquette(POS_ETIQUETTE[k], pts[i].x, pts[i].y, w, H);
        if (r.x0 < 0 || r.x1 > plotW || r.y0 < 0 || r.y1 > plotH) { continue; }
        if (pris.some(function (q) { return chevauche(r, q); })) { continue; }
        if (pts.some(function (q, j) { return j !== i && chevauche(r, { x0: q.x - 6, x1: q.x + 6, y0: q.y - 6, y1: q.y + 6 }); })) { continue; }
        choix = POS_ETIQUETTE[k]; pris.push(r);
      }
      if (choix) { res[i] = choix; }
    });
    return res;
  }
  function tracerVolcano(zone, d) {
    var C = { baisse: '#648cff', hausse: '#ffbd78', ns: '#ff5ac8', texte: '#c9ced6', axe: '#aeb4bd', grille: '#33363b', titre: '#e8eaed', etiquette: '#aeb4bd',
              seuilGauche: '#ff9ccf', seuilDroite: '#a9b8ff', seuilP: '#ffe8d4' };
    zone.classList.add('volcano-sombre');
    var n = d.noms.length, absMax = d.log2fc.reduce(function (m, v) { return Math.max(m, Math.abs(v)); }, d.seuil_lfc);
    var seuilY = -Math.log10(d.seuil_p), yMaxDonnees = d.neg_log10_p.reduce(function (m, v) { return Math.max(m, v); }, seuilY);
    var xmax = Math.max(2, Math.ceil(absMax + 0.5)), ymax = Math.max(2, Math.ceil(yMaxDonnees + 0.5));
    var HAUT = 640, MG = { l: 70, r: 40, t: 140, b: 130 };
    var plotW = Math.max(300, (zone.clientWidth || 900) - 20 - MG.l - MG.r), plotH = HAUT - MG.t - MG.b;
    var sx = plotW / (2 * xmax), sy = plotH / ymax;
    var pts = d.noms.map(function (nom, i) {
      var etiq = nom + ' (' + d.log2fc[i].toFixed(1) + ', ' + d.neg_log10_p[i].toFixed(1) + ')';
      return { etiq: etiq, larg: etiq.length * 6.4 + 6, x: (d.log2fc[i] + xmax) * sx, y: plotH - d.neg_log10_p[i] * sy, sig: d.significance[i] !== 'ns' };
    });
    var ordre = d.noms.map(function (_, i) { return i; }).sort(function (a, b) { return (pts[b].sig - pts[a].sig) || (d.neg_log10_p[b] - d.neg_log10_p[a]); });
    var variantes = { sig: placerEtiquettes(ordre.filter(function (i) { return pts[i].sig; }), pts, plotW, plotH), all: placerEtiquettes(ordre, pts, plotW, plotH), none: {} };
    var groupes = [['baisse', gettext('Sous-exprimés significatifs'), C.baisse], ['hausse', gettext('Sur-exprimés significatifs'), C.hausse], ['ns', gettext('Non significatifs'), C.ns]];
    var indices = groupes.map(function (g) { var k = []; d.significance.forEach(function (s, i) { if (s === g[0]) { k.push(i); } }); return k; });
    function textes(v) { return indices.map(function (k) { return k.map(function (i) { return variantes[v][i] ? pts[i].etiq : ''; }); }); }
    function positions(v) { return indices.map(function (k) { return k.map(function (i) { return variantes[v][i] || 'top right'; }); }); }
    var depart = n <= 30 ? 'all' : 'sig';                       // peu de points (une voie) : tous les noms ; sinon seulement les significatifs
    var traces = groupes.map(function (g, t) {
      var k = indices[t];
      return { type: 'scatter', mode: 'markers+text', name: g[1], x: k.map(function (i) { return d.log2fc[i]; }), y: k.map(function (i) { return d.neg_log10_p[i]; }),
               text: textes(depart)[t], textposition: positions(depart)[t], textfont: { size: 12, color: C.etiquette }, cliponaxis: false,
               hovertext: k.map(function (i) { return d.noms[i]; }), customdata: k.map(function (i) { return d.ids[i]; }),
               hovertemplate: '%{hovertext}<br>log2FC : %{x:.2f}<br>-log10(p) : %{y:.2f}<extra></extra>', marker: { color: g[2], size: 9 } };
    });
    function seuil(nom, x, y, couleur) {
      return { type: 'scatter', mode: 'lines+markers', name: nom, x: x, y: y, hoverinfo: 'skip', cliponaxis: false, line: { color: couleur, width: 2, dash: 'dash' }, marker: { color: couleur, size: 9 } };
    }
    traces.push(seuil('Seuil Fold Change (x = -' + d.seuil_lfc + ')', [-d.seuil_lfc, -d.seuil_lfc], [0, ymax], C.seuilGauche));
    traces.push(seuil('Seuil Fold Change (x = ' + d.seuil_lfc + ')', [d.seuil_lfc, d.seuil_lfc], [0, ymax], C.seuilDroite));
    traces.push(seuil('Seuil p-value (y = ' + seuilY.toFixed(1) + ')', [-xmax, xmax], [seuilY, seuilY], C.seuilP));
    var bouton = function (libelle, v) { return { label: libelle, method: 'restyle', args: [{ text: textes(v), textposition: positions(v) }, [0, 1, 2]] }; };
    var axe = { gridcolor: C.grille, zeroline: false, linecolor: '#4a4e55', ticks: 'outside', tickcolor: '#4a4e55', tickfont: { color: C.axe } };
    Plotly.newPlot(zone, traces, {
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { family: 'Roboto, Atkinson Hyperlegible, system-ui, sans-serif', color: C.texte, size: 13 },
      height: HAUT, margin: MG,
      title: { text: gettext('Volcano Plot des Métabolites') + ' (' + d.condition + ' vs ' + d.reference + ')', x: 0.01, xanchor: 'left', y: 0.97, yanchor: 'top', font: { size: 19, color: C.titre } },
      xaxis: Object.assign({ title: { text: gettext('log2(Fold Change)'), standoff: 10 }, range: [-xmax, xmax], dtick: xmax <= 5 ? 0.5 : 1 }, axe),
      yaxis: Object.assign({ title: { text: gettext('-log10(p-value)'), standoff: 10 }, range: [0, ymax], dtick: 1 }, axe),
      legend: { orientation: 'h', x: 0, xanchor: 'left', y: 1.02, yanchor: 'bottom', font: { color: C.texte, size: 13 }, itemsizing: 'constant' },
      hoverlabel: { bgcolor: '#2c2f34', bordercolor: '#4b4f55', font: { color: C.titre } },
      updatemenus: [{ type: 'buttons', direction: 'right', x: 0.5, xanchor: 'center', y: -0.23, yanchor: 'top', active: depart === 'all' ? 1 : 0,
                      bgcolor: '#2c2f34', bordercolor: '#4b4f55', font: { color: C.texte, size: 12 }, pad: { t: 0, b: 0, l: 4, r: 4 },
                      buttons: [bouton('Noms des significatifs', 'sig'), bouton('Tous les noms', 'all'), bouton('Aucun nom', 'none')] }]
    }, { responsive: true, displaylogo: false });
    zone.on('plotly_click', function (ev) { var id = ev.points[0].customdata; if (id) { fermerFigure(); if (!selectionnerParId(id)) { message.textContent = gettext('Ce métabolite n’est pas dans le réseau affiché.'); } } });
  }
  function tracerHeatmap(zone, d) {
    var shapes = [], notes = [], debut = 0;
    d.conditions.forEach(function (c, i) {
      if (i === d.conditions.length - 1 || d.conditions[i + 1] !== c) {
        var col = c === d.reference ? COUL.ref : COUL.cond;
        shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: debut - 0.5, x1: i + 0.5, y0: 1.005, y1: 1.03, fillcolor: col, line: { width: 0 } });
        notes.push({ x: (debut + i) / 2, xref: 'x', y: 1.06, yref: 'paper', text: c, showarrow: false, font: { size: 13 } }); debut = i + 1;
      }
    });
    Plotly.newPlot(zone, [{ type: 'heatmap', z: d.z, x: d.samples, y: d.metabolites, zmid: 0, colorscale: [[0, '#59a6e0'], [0.5, '#f6f4ee'], [1, '#e8a93a']], colorbar: { title: 'z-score' },
      hovertemplate: '%{y}<br>%{x}<br>z = %{z:.2f}<extra></extra>' }], { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: POLICE,
      height: Math.max(460, 22 * d.metabolites.length + 150), margin: { l: 130, r: 20, t: 70, b: 60 }, yaxis: { autorange: 'reversed', automargin: true }, shapes: shapes, annotations: notes },
      { responsive: true, displaylogo: false });
  }

  /* ---------- passerelle avec la vue 2D (reseau2d.js) : voie courante, en identifiant KEGG pmeoXXXXX ---------- */
  window.TBM3D = {
    voieId: function () { return S.data && S.voie >= 0 ? S.data.voies[S.voie].id : null; },
    voieIndex: function (id) { if (!S.data) { return null; } var k = S.data.voies.findIndex(function (v) { return v.id === id; }); return k < 0 ? null : k; },
    choisirVoie: function (k) { if (S.data && k !== S.voie) { choisirVoie(k); } }
  };

  /* ---------- branchement de l'interface ---------- */
  document.querySelectorAll('.outil').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.outil === 'reseau') { fermerFigure(); return; }
      document.querySelectorAll('.outil').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      ouvrirFigure(b.dataset.outil);
    });
  });
  $('fermer-figure').addEventListener('click', fermerFigure);
  document.querySelectorAll('input[name=vue]').forEach(function (r) { r.addEventListener('change', function () { S.vue = r.value; appliquer(); recentrer(); }); });
  $('cond-comparee').addEventListener('change', function () { chargerMesures(this.value); });
  function choisirVoie(k) {
    var avant = S.voie; S.voie = k; $('filtre-voie').value = String(k);
    S.selection = -1; afficherDetail(-1);
    if (S.voie >= 0 && avant < 0) {                            // entrée dans une voie : on montre toute la voie (réactions incluses, rien de masqué)
      S.reactionsAvant = $('opt-reactions').checked; S.masquerAvant = S.masquer;
      S.masquer = false; $('opt-masquer').checked = false;
    } else if (S.voie < 0 && avant >= 0 && S.masquerAvant !== undefined) {
      S.masquer = S.masquerAvant; $('opt-masquer').checked = S.masquerAvant; S.masquerAvant = undefined;
    }
    if (S.voie >= 0 && S.graphe !== 'bip') { $('opt-reactions').checked = true; construire('bip'); }     // une voie s'affiche avec toutes ses réactions
    else if (S.voie < 0 && avant >= 0 && !S.reactionsAvant && S.graphe === 'bip') { $('opt-reactions').checked = false; construire('mono'); }
    else { repositionner(); appliquer(); }
    recentrer();
    if (S.figure && !$('vue-figure').hidden) { ouvrirFigure(S.figure); }      // volcano / heatmap ouverts : suivent la voie choisie
  }
  $('filtre-voie').addEventListener('change', function () { choisirVoie(Number(this.value)); });
  $('opt-masquer').addEventListener('change', function () { S.masquer = this.checked; appliquer(); });
  $('opt-rotation').addEventListener('change', function () { S.auto = this.checked && !reduit; if (this.checked && reduit) { this.checked = false; message.textContent = gettext('La rotation automatique est désactivée par vos réglages « réduire les animations ».'); } });
  $('opt-reactions').addEventListener('change', function () { construire(this.checked ? 'bip' : 'mono'); if (S.voie >= 0) { recentrer(); } });
  $('recentrer').addEventListener('click', recentrer);
  $('recherche').addEventListener('change', function () { chercher(this.value); });
  $('recherche').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); chercher(this.value); } });

  /* ---------- démarrage ---------- */
  function appliquerNomsKegg() {                                // remplace les « C00xxx » par les noms KEGG (téléchargés une fois par le serveur)
    if (!labo.dataset.noms || !S.data) { return Promise.resolve(); }
    return fetch(labo.dataset.noms, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (noms) {
        ['mono', 'bip'].forEach(function (g) { S.data[g].noeuds.forEach(function (n) { if (n.t !== 'r' && !n.nom && noms[n.id]) { n.nom = noms[n.id]; } }); });
        remplirRecherche(); majListes(); S.dirty = true;
      })
      .catch(function () { /* hors connexion : les identifiants restent affichés */ });
  }
  fetch(labo.dataset.reseau)
    .then(function (r) { if (!r.ok) { throw new Error(gettext('réseau introuvable (') + r.status + ')'); } return r.json(); })
    .then(function (data) {
      S.data = data;
      var sel = $('filtre-voie');
      data.voies.forEach(function (v, k) { var o = document.createElement('option'); o.value = String(k); o.textContent = v.nom; sel.appendChild(o); });
      construire('mono'); ajuster(); majCamera();
      message.textContent = '';
      afficherDetail(-1);
      return chargerMesures(null);
    })
    .then(function () { appliquerNomsKegg(); })
    .then(function () { cam.dist = voulu.dist; cam.cible.copy(voulu.cible); S.dirty = true; })
    .catch(function (e) { message.textContent = gettext('Le réseau n’a pas pu être chargé : ') + e.message; });
  requestAnimationFrame(boucle);
})();
