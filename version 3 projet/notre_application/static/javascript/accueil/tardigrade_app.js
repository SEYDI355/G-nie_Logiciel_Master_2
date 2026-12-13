/* Point d'entrée ES de la scène 3D du tardigrade (caméra, animation, redimensionnement). */
import { TBM_CONFIG } from '../config.js';
import { buildCorps } from './tardigrade_corps.js';
import { buildVoies } from './tardigrade_voies.js';
import { initExploration } from './tardigrade_exploration.js';

(function () {
  var racine = document.documentElement;
  var canvas = document.getElementById('fond-3d');
  if (!canvas || !window.THREE) { racine.classList.add('sans-3d'); return; }

  var cfg = TBM_CONFIG.tardigrade;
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

  var graine = cfg.graine;
  function alea() { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; }

  var corps = buildCorps(scene, cfg, alea);
  var voiesData = buildVoies(corps.vedette, alea);

  var NIVEAUX = cfg.niveaux;
  var etat = { coque: 0.45, cellules: 0.30, vedette: 0.40, voies: 0, mini: 0 };
  var niveau = 0, explore = false, glisse = null;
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
  if (cadre) { canvas.classList.add('cadre-actif'); placerSurCadre(); }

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
      corps.vedette.getWorldPosition(mondeV);
      camCible.set(mondeV.x, mondeV.y + 0.1, mondeV.z + Math.max(2.4, 1.9 / r));
      lookCible.copy(mondeV);
    }
  }

  function avancer(dt, t, anime) {
    var cible = NIVEAUX[niveau];
    var k = anime ? 1 - Math.exp(-5 * dt) : 1;
    Object.keys(etat).forEach(function (c) { etat[c] += (cible[c] - etat[c]) * k; });

    corps.mats.coque.opacity = etat.coque;
    corps.coque.visible = etat.coque > 0.02;
    corps.mats.membrane.opacity = etat.cellules;
    corps.mats.noyau.opacity = Math.min(1, etat.cellules * 1.1 + 0.25);
    corps.mats.vedette.opacity = etat.vedette;
    corps.mats.miniLigne.opacity = etat.mini * 0.55;
    corps.mats.miniPoint.opacity = etat.mini;
    voiesData.matsVoies.forEach(function (m) { m.mat.opacity = m.base * etat.voies; });
    voiesData.voies.visible = etat.voies > 0.02;

    if (!explore) {
      corps.tardi.rotation.x += (0 - corps.tardi.rotation.x) * k;
      corps.tardi.rotation.y = anime ? corps.tardi.rotation.y + cfg.vitesseRotation * dt : 0.6;
    } else if (!glisse) {
      if (niveau < 2) { corps.tardi.rotation.y += 0.12 * dt; }
      else { voiesData.voies.rotation.y += 0.18 * dt; }
    }
    var tx = decalageX();
    corps.tardi.position.x += (tx - corps.tardi.position.x) * k;
    corps.tardi.position.y = anime && niveau < 2 ? Math.sin(t * 1.4) * 0.1 : 0;
    corps.tardi.scale.setScalar(cfg.taille * (ratio() < 0.75 ? 0.85 : 1));

    corps.segments.forEach(function (s, i) { s.position.y = Math.sin(t * 2.2 - i * 0.7) * 0.05; });
    corps.pattes.forEach(function (pa) { pa.pivot.rotation.z = Math.sin(t * cfg.vitesseMarche + pa.phase) * 0.45; });
    corps.cellules.forEach(function (c) {
      c.g.position.y = c.pos.y + Math.sin(t * 1.1 + c.phase) * 0.015;
      c.mini.visible = etat.mini > 0.02;
      if (c.mini.visible) { c.mini.rotation.y = t * 0.4 + c.phase; }
    });
    if (voiesData.voies.visible) {
      voiesData.particules.forEach(function (pt) {
        var u = ((anime ? t : 0.3) * pt.v + pt.off) % 1;
        pt.mesh.position.lerpVectors(pt.a, pt.b, u);
      });
    }

    corps.tardi.updateMatrixWorld();
    viserCamera();
    camPos.lerp(camCible, k);
    camLook.lerp(lookCible, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  function syncTaille() {
    var rect = canvas.getBoundingClientRect();
    var l = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    if (l === derniereL && h === derniereH) { return; }
    derniereL = l; derniereH = h;
    renderer.setSize(l, h, false);
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
  }
  function ajuster() { placerSurCadre(); syncTaille(); if (reduit) { rafraichir(); } }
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
    (function boucle() {
      var dt = Math.min(horloge.getDelta(), 0.1);
      syncTaille();
      avancer(dt, horloge.elapsedTime, true);
      renderer.render(scene, camera);
      requestAnimationFrame(boucle);
    })();
  }

  initExploration({
    canvas: canvas, cadre: cadre, reduit: reduit,
    tardi: corps.tardi, voies: voiesData.voies, VOIES: voiesData.VOIES,
    getNiveau: function () { return niveau; },
    setNiveau: function (n) { niveau = n; },
    getExplore: function () { return explore; },
    setExplore: function (v) { explore = v; },
    getGlisse: function () { return glisse; },
    setGlisse: function (v) { glisse = v; },
    clearZoomTimer: function () { clearTimeout(finZoomTimer); },
    setZoomTimer: function (id) { finZoomTimer = id; },
    placerSurCadre: placerSurCadre, syncTaille: syncTaille, ajuster: ajuster, rafraichir: rafraichir
  });
})();
