/* Tardigrade 3D : en fond de page, puis en mode « exploration » :
   organisme -> cellules -> voies métaboliques d'une cellule.
   Les voies et leurs positions sont un SCHÉMA ILLUSTRATIF, pas une mesure.
   Réglages simples dans REGLAGES. Dépend de Three.js (chargé dans base.html). */
(function () {
  var racine = document.documentElement;
  var canvas = document.getElementById('fond-3d');
  if (!canvas || !window.THREE) { racine.classList.add('sans-3d'); return; }

  var REGLAGES = {
    couleur: 0x7fae7a,     // couleur du corps
    vitesseRotation: 0.35, // rotation du tardigrade (radians par seconde)
    vitesseMarche: 3.2,    // rythme des pattes
    taille: 1              // 1 = taille normale
  };

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
  } catch (e) { racine.classList.add('sans-3d'); return; }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8fb08c, 0.95));
  var soleil = new THREE.DirectionalLight(0xffffff, 0.85);
  soleil.position.set(3, 5, 4);
  scene.add(soleil);

  var graine = 7;                                        // aléatoire reproductible
  function alea() { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; }

  /* ---------- Matériaux (les opacités sont animées selon le niveau) ---------- */
  var matCoque = new THREE.MeshStandardMaterial({ color: REGLAGES.couleur, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.45, depthWrite: false });
  var matGriffe = new THREE.MeshStandardMaterial({ color: 0xe6eee3, roughness: 0.6 });
  var matSombre = new THREE.MeshStandardMaterial({ color: 0x15231f, roughness: 0.4 });
  var matMembrane = new THREE.MeshStandardMaterial({ color: 0xdff0d8, roughness: 0.3, emissive: 0x3e7b45, emissiveIntensity: 0.15, transparent: true, opacity: 0.3, depthWrite: false });
  var matNoyau = new THREE.MeshStandardMaterial({ color: 0x2f5e6b, roughness: 0.5, transparent: true, opacity: 0.8 });
  var matMiniLigne = new THREE.LineBasicMaterial({ color: 0x2f5e33, transparent: true, opacity: 0 });
  var matMiniPoint = new THREE.PointsMaterial({ color: 0xc98b1d, size: 0.035, transparent: true, opacity: 0, depthWrite: false });
  var matVedette = new THREE.MeshStandardMaterial({ color: 0xd5ecd0, roughness: 0.25, emissive: 0x3e7b45, emissiveIntensity: 0.2, transparent: true, opacity: 0.4, depthWrite: false });

  var tardi = new THREE.Group();
  scene.add(tardi);
  var coque = new THREE.Group();              // enveloppe : corps, tête, pattes
  tardi.add(coque);

  /* ---------- Enveloppe du tardigrade (il regarde vers +x) ---------- */
  function rayonLocal(t) { return 0.55 + 0.45 * Math.sin(Math.PI * (0.15 + 0.7 * t)); }

  var segments = [];
  var N = 8;
  for (var i = 0; i < N; i++) {
    var t = i / (N - 1);
    var r = rayonLocal(t);
    var seg = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), matCoque);
    seg.scale.set(r * 0.95, r * 0.85, r);
    seg.position.set(-2.1 + 4.0 * t, 0, 0);
    coque.add(seg);
    segments.push(seg);
  }
  var tete = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), matCoque);
  tete.scale.set(0.62, 0.55, 0.55);
  tete.position.set(2.4, 0.05, 0);
  coque.add(tete);

  var bouche = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.25, 16), matSombre);
  bouche.rotation.z = Math.PI / 2;
  bouche.position.set(2.95, 0.03, 0);
  coque.add(bouche);
  [-1, 1].forEach(function (cote) {
    var oeil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), matSombre);
    oeil.position.set(2.55, 0.3, cote * 0.3);
    coque.add(oeil);
  });

  var pattes = [];
  [-1.4, -0.45, 0.5, 1.4].forEach(function (x, paire) {
    [-1, 1].forEach(function (cote) {
      var pivot = new THREE.Group();
      pivot.position.set(x, -0.5, cote * 0.62);
      pivot.rotation.x = cote * -0.55;
      var cuisse = new THREE.CylinderGeometry(0.2, 0.15, 0.7, 14);
      cuisse.translate(0, -0.35, 0);
      pivot.add(new THREE.Mesh(cuisse, matCoque));
      var pied = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), matCoque);
      pied.scale.set(1, 0.8, 1.2);
      pied.position.set(0, -0.72, 0);
      pivot.add(pied);
      [-1, 0, 1].forEach(function (k) {
        var griffe = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), matGriffe);
        griffe.position.set(0.08, -0.86, k * 0.09);
        griffe.rotation.z = Math.PI + 0.35;
        pivot.add(griffe);
      });
      coque.add(pivot);
      pattes.push({ pivot: pivot, phase: paire * 0.9 + (cote > 0 ? Math.PI : 0) });
    });
  });

  /* ---------- Cellules à l'intérieur du corps ---------- */
  var groupeCellules = new THREE.Group();
  tardi.add(groupeCellules);
  var VEDETTE_POS = new THREE.Vector3(0.2, 0, 0);   // la cellule dont on voit les voies
  var VEDETTE_R = 0.62;
  var cellules = [];
  var essais = 0;
  while (cellules.length < 26 && essais < 1000) {
    essais++;
    var x = -2.2 + 4.2 * alea();
    var tt = Math.min(1, Math.max(0, (x + 2.1) / 4.0));
    var ra = 0.13 + 0.1 * alea();
    var lim = Math.max(0.12, rayonLocal(tt) * 0.8 - ra);
    var ang = alea() * Math.PI * 2;
    var rad = Math.sqrt(alea()) * lim;
    var p = new THREE.Vector3(x, Math.sin(ang) * rad * 0.85, Math.cos(ang) * rad);
    if (p.distanceTo(VEDETTE_POS) < VEDETTE_R + ra + 0.05) { continue; }
    var libre = cellules.every(function (c) { return c.pos.distanceTo(p) > c.r + ra + 0.04; });
    if (!libre) { continue; }

    var g = new THREE.Group();
    g.position.copy(p);
    var membrane = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), matMembrane);
    membrane.scale.setScalar(ra);
    g.add(membrane);
    var noyau = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), matNoyau);
    noyau.scale.setScalar(ra * 0.34);
    noyau.position.set((alea() - 0.5) * ra * 0.5, (alea() - 0.5) * ra * 0.5, (alea() - 0.5) * ra * 0.5);
    g.add(noyau);

    // petit réseau de réactions dans chaque cellule
    var pts = [];
    for (var j = 0; j < 6; j++) {
      pts.push(new THREE.Vector3(alea() - 0.5, alea() - 0.5, alea() - 0.5).normalize().multiplyScalar(ra * (0.35 + 0.3 * alea())));
    }
    var seg6 = [], flat = [];
    for (j = 0; j < 6; j++) { flat.push(pts[j].x, pts[j].y, pts[j].z); }
    [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]].forEach(function (e) {
      seg6.push(pts[e[0]].x, pts[e[0]].y, pts[e[0]].z, pts[e[1]].x, pts[e[1]].y, pts[e[1]].z);
    });
    var geoL = new THREE.BufferGeometry();
    geoL.setAttribute('position', new THREE.Float32BufferAttribute(seg6, 3));
    var geoP = new THREE.BufferGeometry();
    geoP.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    var mini = new THREE.Group();
    mini.add(new THREE.LineSegments(geoL, matMiniLigne));
    mini.add(new THREE.Points(geoP, matMiniPoint));
    g.add(mini);

    groupeCellules.add(g);
    cellules.push({ g: g, mini: mini, pos: p.clone(), r: ra, phase: alea() * 6.28 });
  }

  /* ---------- La cellule « vedette » et ses voies métaboliques ---------- */
  var vedette = new THREE.Group();
  vedette.position.copy(VEDETTE_POS);
  tardi.add(vedette);
  var membraneV = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), matVedette);
  membraneV.scale.setScalar(VEDETTE_R);
  vedette.add(membraneV);

  var voies = new THREE.Group();
  voies.scale.setScalar(0.5);
  voies.visible = false;
  vedette.add(voies);

  var POS = {
    'Glucose': [-0.72, 0.42, 0.12], 'G6P': [-0.50, 0.50, 0.28], 'F6P': [-0.22, 0.38, 0.40], 'F1,6BP': [0.00, 0.20, 0.45],
    'G3P': [0.22, 0.05, 0.45], '3PG': [0.40, -0.10, 0.35], 'PEP': [0.52, -0.22, 0.20], 'Pyruvate': [0.58, -0.30, 0.05],
    'Acetyl-CoA': [0.52, -0.38, -0.08],
    'G1P': [-0.45, 0.68, -0.12], 'UDP-glucose': [-0.10, 0.72, -0.30], 'Tre6P': [0.25, 0.62, -0.42], 'Trehalose': [0.58, 0.45, -0.45],
    '6-PG': [-0.62, 0.20, -0.30], 'Ru5P': [-0.55, -0.10, -0.52], 'R5P': [-0.35, -0.38, -0.62],
    'NADPH': [-0.72, -0.05, -0.12], 'GSH': [-0.62, -0.45, 0.10], 'GSSG': [-0.25, -0.65, 0.25]
  };
  var vecteurs = {};
  Object.keys(POS).forEach(function (n) { vecteurs[n] = new THREE.Vector3(POS[n][0], POS[n][1], POS[n][2]); });
  ['Citrate', 'α-KG', 'Succinate', 'Fumarate', 'Malate', 'OAA'].forEach(function (nom, i) {   // cycle de Krebs en anneau incliné
    var a = Math.PI / 2 + i * Math.PI / 3;
    vecteurs[nom] = new THREE.Vector3(0.30 + 0.28 * Math.cos(a), -0.50 + 0.28 * Math.sin(a) * 0.825, -0.30 + 0.28 * Math.sin(a) * 0.565);
  });

  var VOIES = [
    { nom: gettext('Glycolyse'), couleur: 0xe0a83a,
      noeuds: ['Glucose', 'G6P', 'F6P', 'F1,6BP', 'G3P', '3PG', 'PEP', 'Pyruvate'],
      reactions: [['Glucose', 'G6P'], ['G6P', 'F6P'], ['F6P', 'F1,6BP'], ['F1,6BP', 'G3P'], ['G3P', '3PG'], ['3PG', 'PEP'], ['PEP', 'Pyruvate']] },
    { nom: gettext('Voie des pentoses phosphates'), couleur: 0x5aa3d0,
      noeuds: ['6-PG', 'Ru5P', 'R5P'],
      reactions: [['G6P', '6-PG'], ['6-PG', 'Ru5P'], ['Ru5P', 'R5P']] },
    { nom: gettext('Synthèse du tréhalose'), couleur: 0xec6f8f,
      noeuds: ['G1P', 'UDP-glucose', 'Tre6P', 'Trehalose'],
      reactions: [['G6P', 'G1P'], ['G1P', 'UDP-glucose'], ['UDP-glucose', 'Tre6P'], ['G6P', 'Tre6P'], ['Tre6P', 'Trehalose']] },
    { nom: gettext('Cycle de Krebs'), couleur: 0x8fd16a,
      noeuds: ['Acetyl-CoA', 'Citrate', 'α-KG', 'Succinate', 'Fumarate', 'Malate', 'OAA'],
      reactions: [['Pyruvate', 'Acetyl-CoA'], ['Acetyl-CoA', 'Citrate'], ['Citrate', 'α-KG'], ['α-KG', 'Succinate'], ['Succinate', 'Fumarate'], ['Fumarate', 'Malate'], ['Malate', 'OAA'], ['OAA', 'Citrate']] },
    { nom: 'Stress oxydatif', couleur: 0xb79af0,
      noeuds: ['NADPH', 'GSH', 'GSSG'],
      reactions: [['6-PG', 'NADPH'], ['NADPH', 'GSH'], ['GSSG', 'GSH']] }
  ];
  var CLES = ['Glucose', 'Pyruvate', 'Trehalose', 'Citrate', 'NADPH'];                       // nœuds plus gros
  var ETIQUETTES = ['Glucose', 'G6P', 'PEP', 'Pyruvate', 'Acetyl-CoA', 'Citrate', 'OAA', 'UDP-glucose', 'Trehalose', 'R5P', 'NADPH', 'GSH'];

  var matsVoies = [];     // { mat, base } : opacité = base × niveau d'apparition
  var particules = [];
  var geoNoeud = new THREE.SphereGeometry(1, 16, 12);
  var geoParticule = new THREE.SphereGeometry(0.018, 8, 6);
  var AXE = new THREE.Vector3(0, 1, 0);

  function matVoie(mat, base) { matsVoies.push({ mat: mat, base: base }); return mat; }

  function etiquette(texte) {
    var c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    var g2 = c.getContext('2d');
    g2.font = 'bold 30px "Atkinson Hyperlegible", system-ui, sans-serif';
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.lineWidth = 6; g2.strokeStyle = 'rgba(15,28,25,0.9)'; g2.strokeText(texte, 128, 32);
    g2.fillStyle = '#ffffff'; g2.fillText(texte, 128, 32);
    var sm = matVoie(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, opacity: 0 }), 1);
    var sp = new THREE.Sprite(sm);
    sp.scale.set(0.6, 0.15, 1);
    sp.renderOrder = 10;
    return sp;
  }

  VOIES.forEach(function (v) {
    var mNoeud = matVoie(new THREE.MeshStandardMaterial({ color: v.couleur, emissive: v.couleur, emissiveIntensity: 0.45, roughness: 0.4, transparent: true, opacity: 0 }), 1);
    var mTube = matVoie(new THREE.MeshBasicMaterial({ color: v.couleur, transparent: true, opacity: 0 }), 0.55);
    var mPart = matVoie(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }), 1);

    v.noeuds.forEach(function (nom) {
      var m = new THREE.Mesh(geoNoeud, mNoeud);
      m.scale.setScalar(CLES.indexOf(nom) >= 0 ? 0.065 : 0.045);
      m.position.copy(vecteurs[nom]);
      voies.add(m);
      if (ETIQUETTES.indexOf(nom) >= 0) {
        var sp = etiquette(nom);
        sp.position.copy(vecteurs[nom]).add(new THREE.Vector3(0, 0.1, 0));
        voies.add(sp);
      }
    });

    v.reactions.forEach(function (re) {
      var a = vecteurs[re[0]], b = vecteurs[re[1]];
      var dir = new THREE.Vector3().subVectors(b, a);
      var len = dir.length();
      dir.normalize();
      var q = new THREE.Quaternion().setFromUnitVectors(AXE, dir);
      var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 6), mTube);
      tube.position.copy(a).addScaledVector(dir, len / 2);
      tube.quaternion.copy(q);
      voies.add(tube);
      var fleche = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.07, 8), mTube);
      fleche.position.copy(b).addScaledVector(dir, -0.08);
      fleche.quaternion.copy(q);
      voies.add(fleche);
      for (var k = 0; k < 2; k++) {                 // « réactions » : des particules qui circulent
        var pm = new THREE.Mesh(geoParticule, mPart);
        voies.add(pm);
        particules.push({ mesh: pm, a: a, b: b, v: 0.25 + 0.2 * alea(), off: k * 0.5 + alea() * 0.2 });
      }
    });
  });

  tardi.rotation.z = 0.12;

  /* ---------- Niveaux : organisme (0), cellules (1), voies métaboliques (2) ---------- */
  var NIVEAUX = [
    { coque: 0.45, cellules: 0.30, vedette: 0.40, voies: 0, mini: 0 },
    { coque: 0.12, cellules: 0.85, vedette: 0.90, voies: 0, mini: 0.9 },
    { coque: 0,    cellules: 0.10, vedette: 0.10, voies: 1, mini: 0 }
  ];
  var etat = { coque: 0.45, cellules: 0.30, vedette: 0.40, voies: 0, mini: 0 };
  var niveau = 0;
  var explore = false;
  var glisse = null;
  var reduit = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var camPos = new THREE.Vector3(0, 1.4, 9), camLook = new THREE.Vector3(0, 0, 0);
  var camCible = new THREE.Vector3(), lookCible = new THREE.Vector3(), mondeV = new THREE.Vector3();

  var cadre = document.getElementById('cadre-3d');
  var derniereL = 0, derniereH = 0, finZoomTimer = null;

  function placerSurCadre() {
    if (!cadre || explore) { return; }
    var rect = cadre.getBoundingClientRect();
    canvas.style.left = rect.left + 'px';
    canvas.style.top = rect.top + 'px';
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    canvas.style.borderRadius = getComputedStyle(cadre).borderRadius || '0px';
  }
  if (cadre) {
    canvas.classList.add('cadre-actif');
    placerSurCadre();
  }

  function ratio() {
    if (cadre && derniereL > 0 && derniereH > 0) { return derniereL / derniereH; }
    return window.innerWidth / Math.max(1, window.innerHeight);
  }
  function decalageX() { return (explore || cadre) ? 0 : (ratio() > 1.2 ? -0.8 : 0); }

  function viserCamera() {
    var r = ratio();
    var d0 = r < 1 ? Math.max(8.5, 9.4 / r) : (cadre && !explore ? 8.0 : 9);
    if (niveau === 0) { camCible.set(0, 1.4, d0); lookCible.set(0, 0, 0); }
    else if (niveau === 1) { camCible.set(0, 0.7, d0 * 0.6); lookCible.set(0, 0, 0); }
    else {
      vedette.getWorldPosition(mondeV);
      camCible.set(mondeV.x, mondeV.y + 0.1, mondeV.z + Math.max(2.4, 1.9 / r));
      lookCible.copy(mondeV);
    }
  }

  function avancer(dt, t, anime) {
    var k = 1 - Math.exp(-dt * 3.5);
    var kc = 1 - Math.exp(-dt * 2.5);
    var cible = NIVEAUX[niveau];
    Object.keys(etat).forEach(function (c) { etat[c] += (cible[c] - etat[c]) * k; });

    matCoque.opacity = etat.coque;            coque.visible = etat.coque > 0.01;
    matMembrane.opacity = etat.cellules;      matNoyau.opacity = Math.min(1, etat.cellules + 0.1);
    groupeCellules.visible = etat.cellules > 0.01;
    matMiniLigne.opacity = etat.mini;         matMiniPoint.opacity = etat.mini;
    matVedette.opacity = etat.vedette;
    voies.visible = etat.voies > 0.01;
    matsVoies.forEach(function (m) { m.mat.opacity = m.base * etat.voies; });

    var pleinAir = 1 - etat.voies;
    if (niveau === 2) {
      var cibleY = Math.round(tardi.rotation.y / (2 * Math.PI)) * 2 * Math.PI;
      tardi.rotation.y += (cibleY - tardi.rotation.y) * k;
      tardi.rotation.x += (0 - tardi.rotation.x) * k;
    } else {
      if (anime && !glisse) { tardi.rotation.y += dt * REGLAGES.vitesseRotation; }
      if (!glisse) { tardi.rotation.x += (0 - tardi.rotation.x) * kc * 0.3; }
    }
    tardi.rotation.z = 0.12 * pleinAir;
    tardi.position.y = Math.sin(t * 1.3) * 0.12 * pleinAir;
    tardi.position.x += (decalageX() - tardi.position.x) * k;
    tardi.scale.setScalar(REGLAGES.taille);

    segments.forEach(function (s, i) { s.position.y = Math.sin(t * 2.2 - i * 0.7) * 0.05; });
    pattes.forEach(function (pa) { pa.pivot.rotation.z = Math.sin(t * REGLAGES.vitesseMarche + pa.phase) * 0.45; });
    cellules.forEach(function (c) {
      c.g.position.y = c.pos.y + Math.sin(t * 0.9 + c.phase) * 0.03;
      if (anime) { c.mini.rotation.y += dt * 0.6; }
    });
    if (voies.visible) {
      if (anime && niveau === 2 && !glisse) { voies.rotation.y += dt * 0.2; }
      particules.forEach(function (pt) {
        var u = (t * pt.v + pt.off) % 1;
        pt.mesh.position.set(pt.a.x + (pt.b.x - pt.a.x) * u, pt.a.y + (pt.b.y - pt.a.y) * u, pt.a.z + (pt.b.z - pt.a.z) * u);
      });
    }

    viserCamera();
    camPos.lerp(camCible, kc);
    camLook.lerp(lookCible, kc);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  function syncTaille() {
    var l = cadre ? Math.max(1, Math.round(canvas.clientWidth)) : window.innerWidth;
    var h = cadre ? Math.max(1, Math.round(canvas.clientHeight)) : window.innerHeight;
    if (l === derniereL && h === derniereH) { return; }
    derniereL = l; derniereH = h;
    renderer.setSize(l, h, false);
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
  }

  function ajuster() {
    placerSurCadre();
    syncTaille();
    if (reduit) { rafraichir(); }
  }
  function rafraichir() { syncTaille(); avancer(10, 0, false); renderer.render(scene, camera); }

  window.addEventListener('resize', ajuster);
  if (cadre) {
    window.addEventListener('scroll', placerSurCadre, { passive: true });
    if (window.ResizeObserver) { new ResizeObserver(ajuster).observe(cadre); }
  }
  ajuster();
  if (reduit) { rafraichir(); }
  else {
    var horloge = new THREE.Clock();
    var boucle = function () {
      var dt = Math.min(horloge.getDelta(), 0.1);
      syncTaille();
      avancer(dt, horloge.elapsedTime, true);
      renderer.render(scene, camera);
      requestAnimationFrame(boucle);
    };
    boucle();
  }

  /* ---------- Mode exploration : boutons, texte, glisser pour tourner ---------- */
  var panneau = document.getElementById('panneau-3d');
  if (!panneau) { return; }
  var boutonsNiveau = panneau.querySelectorAll('[data-niveau]');
  var titre = document.getElementById('titre-niveau');
  var texte = document.getElementById('texte-niveau');
  var legende = document.getElementById('legende-voies');
  var ouvrir = document.getElementById('ouvrir-3d');
  var quitter = document.getElementById('quitter-3d');

  var TEXTES = [
    [gettext('Organisme'), gettext('Un tardigrade entier, avec son enveloppe translucide. On devine déjà les cellules à l’intérieur.')],
    [gettext('Cellules'), gettext('À l’intérieur du corps : les cellules, avec leur noyau. Chacune abrite un petit réseau de réactions métaboliques.')],
    [gettext('Voies métaboliques'), gettext('Zoom dans une cellule. Chaque point est un métabolite, chaque flèche une réaction, et les particules en mouvement figurent le flux. Schéma illustratif, pas une mesure.')]
  ];

  legende.replaceChildren();
  VOIES.forEach(function (v) {
    var li = document.createElement('li');
    var pastille = document.createElement('i');
    pastille.className = 'pastille';
    pastille.style.background = '#' + ('000000' + v.couleur.toString(16)).slice(-6);
    li.appendChild(pastille);
    li.appendChild(document.createTextNode(v.nom));
    legende.appendChild(li);
  });

  function definirNiveau(n) {
    niveau = n;
    titre.textContent = TEXTES[n][0];
    texte.textContent = TEXTES[n][1];
    legende.hidden = n !== 2;
    boutonsNiveau.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.niveau) === n)); });
    if (reduit) { rafraichir(); }
  }
  function ouvrirExploration() {
    explore = true;
    clearTimeout(finZoomTimer);
    if (cadre) {
      placerSurCadre();
      void canvas.offsetWidth;
      canvas.classList.add('zoom-3d');
      canvas.style.left = '0px';
      canvas.style.top = '0px';
      canvas.style.width = '100vw';
      canvas.style.height = '100vh';
      canvas.style.borderRadius = '0px';
      finZoomTimer = setTimeout(function () {
        if (explore) { canvas.classList.remove('zoom-3d'); syncTaille(); }
      }, 480);
    }
    document.body.classList.add('explorer');
    panneau.hidden = false;
    definirNiveau(0);
    boutonsNiveau[0].focus();
  }
  function fermerExploration() {
    explore = false;
    niveau = 0;
    clearTimeout(finZoomTimer);
    document.body.classList.remove('explorer');
    panneau.hidden = true;
    if (cadre) {
      canvas.classList.add('zoom-3d');
      placerSurCadre();
      finZoomTimer = setTimeout(function () {
        if (!explore) { canvas.classList.remove('zoom-3d'); ajuster(); }
      }, 480);
    }
    if (ouvrir) { ouvrir.focus(); }
    if (reduit) { rafraichir(); }
  }

  boutonsNiveau.forEach(function (b) { b.addEventListener('click', function () { definirNiveau(Number(b.dataset.niveau)); }); });
  if (ouvrir) { ouvrir.addEventListener('click', ouvrirExploration); }
  quitter.addEventListener('click', fermerExploration);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && explore) { fermerExploration(); } });

  canvas.addEventListener('pointerdown', function (e) {
    if (!explore) { return; }
    glisse = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('saisi');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!glisse) { return; }
    var dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
    glisse = { x: e.clientX, y: e.clientY };
    var cibleDrag = niveau === 2 ? voies : tardi;
    cibleDrag.rotation.y += dx * 0.008;
    cibleDrag.rotation.x = Math.max(-0.9, Math.min(0.9, cibleDrag.rotation.x + dy * 0.006));
    if (reduit) { rafraichir(); }
  });
  function relacher() { glisse = null; canvas.classList.remove('saisi'); }
  canvas.addEventListener('pointerup', relacher);
  canvas.addEventListener('pointercancel', relacher);
})();
