/* Réseau métabolique 2D (Cytoscape.js) dans la page Fonctionnalités.
   cytoscape_network.js (fourni par l'équipe) assure l'affichage du réseau, sans modification.
   Ce fichier ne fait que :
     - brancher le bouton « Réseau 2D » (afficher / masquer le panneau) ;
     - garder la même voie métabolique entre la 2D (« Voie KEGG ») et la 3D (« Voie métabolique »),
       ce qui permet au volcano plot et à la heatmap de suivre la voie affichée ;
     - appliquer à la 2D le choix « Condition étudiée » (référence / condition / comparaison), comme la 3D :
       le serveur ne renvoie à la 2D que les métabolites « concernés » (voir kegg_network.build_dataset_network_payload) ;
     - masquer le choix de condition quand il n'y a qu'une seule condition à comparer (liste de un seul élément). */
(function () {
  'use strict';
  var labo = document.getElementById('labo');
  var bouton = document.getElementById('ouvrir-2d');
  var panneau = document.getElementById('tab-network');
  if (!labo || !bouton || !panneau) { return; }

  var scene = document.getElementById('scene');
  var figure = document.getElementById('vue-figure');
  var barre = document.querySelector('.barre-reseau');
  var autresOutils = document.querySelectorAll('.outil');     // Réseau 3D, Volcano plot, Heatmap
  var selVoie2D = document.getElementById('netPathwaySelect');
  var selVoie3D = document.getElementById('filtre-voie');
  var selCond2D = document.getElementById('netConditionSelect');
  var infoVue = document.getElementById('info-vue-2d');
  var radiosVue = document.querySelectorAll('input[name="vue"]');

  /* ----- « Condition étudiée » : la vue choisie (ref / cond / cmp) est ajoutée aux requêtes de mesures de la 2D ----- */
  function vueCourante() {
    var coche = document.querySelector('input[name="vue"]:checked');
    return coche ? coche.value : 'cmp';
  }
  var urlMesures2D = panneau.dataset.measurementsUrl;
  var fetchOrigine = window.fetch.bind(window);
  window.fetch = function (url, options) {                   // seules les requêtes de la 2D (adresse propre) sont complétées
    if (typeof url === 'string' && urlMesures2D && url.indexOf(urlMesures2D) === 0) {
      url += (url.indexOf('?') < 0 ? '?' : '&') + 'vue=' + vueCourante();
    }
    return fetchOrigine(url, options);
  };
  function texteVue() {
    var v = vueCourante();
    if (v === 'cmp') { return gettext('Comparaison des deux conditions : tous les métabolites mesurés, colorés selon leur log2FC.'); }
    var nom = document.getElementById(v === 'ref' ? 'lib-ref' : 'lib-cond');
    return (nom ? nom.textContent : '') + ' : seuls les métabolites significativement plus abondants dans cette condition sont colorés.';
  }
  function rafraichir2D() {
    if (infoVue) { infoVue.textContent = texteVue(); }
    if (selCond2D && selCond2D.options.length && selCond2D.value) {   // 2D déjà chargée : on relit les mesures avec la nouvelle vue
      selCond2D.dispatchEvent(new Event('change'));
    }                                                                   // sinon, le premier chargement utilisera déjà la vue choisie
  }
  radiosVue.forEach(function (r) { r.addEventListener('change', rafraichir2D); });

  /* ----- un seul choix possible : le sélecteur de condition de la 2D est inutile, on le masque ----- */
  if (selCond2D && selCond2D.closest('label')) {
    var etiquetteCond = selCond2D.closest('label');
    new MutationObserver(function () { etiquetteCond.hidden = selCond2D.options.length <= 1; }).observe(selCond2D, { childList: true });
  }

  /* ----- synchronisation de la voie ----- */
  function de2DVers3D() {                                     // la voie choisie en 2D devient la voie de la 3D et des figures
    if (!window.TBM3D || !selVoie2D.options.length) { return; }
    var v = selVoie2D.value;
    if (v === 'ALL') { window.TBM3D.choisirVoie(-1); return; }
    var k = window.TBM3D.voieIndex(v);
    if (k !== null) { window.TBM3D.choisirVoie(k); }
  }
  function de3DVers2D() {                                     // la voie choisie en 3D est aussi affichée en 2D (si elle y est déjà chargée)
    if (!window.TBM3D || !selVoie2D.options.length) { return; }
    var id = window.TBM3D.voieId();
    if (!id || selVoie2D.value === id) { return; }
    var existe = Array.prototype.some.call(selVoie2D.options, function (o) { return o.value === id; });
    if (!existe) { return; }
    selVoie2D.value = id;
    selVoie2D.dispatchEvent(new Event('change'));             // cytoscape_network.js redessine le graphe
  }
  function aligner2DSur3D() {                                 // à l'ouverture : attend que la 2D ait chargé ses voies, puis reprend celle de la 3D
    if (!window.TBM3D || !window.TBM3D.voieId()) { return; }
    var essais = 0;
    (function attendre() {
      if (selVoie2D.options.length) { de3DVers2D(); }
      else if (++essais < 60) { setTimeout(attendre, 150); }
    })();
  }
  selVoie2D.addEventListener('change', de2DVers3D);
  selVoie3D.addEventListener('change', de3DVers2D);
  /* Avant que le volcano plot / la heatmap ne se calculent, on reprend la voie affichée en 2D. */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.outil[data-outil="volcano"], .outil[data-outil="heatmap"]');
    if (b && !panneau.hidden) { de2DVers3D(); }
  }, true);

  /* ----- affichage du panneau 2D ----- */
  function ouvrir() {
    if (typeof window.cytoscape !== 'function') {
      var info = document.getElementById('info-reseau');
      if (info) { info.textContent = gettext('Cytoscape.js n’a pas pu être chargé (connexion Internet nécessaire).'); }
      return;
    }
    scene.hidden = true; figure.hidden = true; barre.hidden = true;
    panneau.hidden = false;
    labo.classList.add('mode-2d');
    autresOutils.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    bouton.setAttribute('aria-pressed', 'true');
    if (window.TardigradeNetwork) { window.TardigradeNetwork.onTabShown(); }   // panneau visible avant l'init de Cytoscape
    aligner2DSur3D();
    if (infoVue) { infoVue.textContent = texteVue(); }
  }

  function fermer() {
    panneau.hidden = true; barre.hidden = false;
    labo.classList.remove('mode-2d');
    bouton.setAttribute('aria-pressed', 'false');
  }

  bouton.addEventListener('click', ouvrir);

  /* Un clic sur Réseau 3D / Volcano / Heatmap ferme la vue 2D (reseau3d.js gère ensuite la vue choisie). */
  autresOutils.forEach(function (b) {
    b.addEventListener('click', function () {
      if (panneau.hidden) { return; }
      fermer();
      if (b.dataset.outil === 'reseau') { scene.hidden = false; figure.hidden = true; }
    });
  });

  document.getElementById('fermer-2d').addEventListener('click', function () {
    var retour = document.querySelector('.outil[data-outil="reseau"]');
    if (retour) { retour.click(); } else { fermer(); scene.hidden = false; }
  });
})();
