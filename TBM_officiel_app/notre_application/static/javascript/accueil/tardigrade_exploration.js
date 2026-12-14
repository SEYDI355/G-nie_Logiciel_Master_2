/* Mode exploration plein écran du tardigrade 3D (niveaux, textes, interactions pointeur). */
export function initExploration(ctx) {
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

    ctx.VOIES.forEach(function (v) {
      var li = document.createElement('li');
      var pastille = document.createElement('span');
      pastille.className = 'pastille';
      pastille.style.background = '#' + v.couleur.toString(16).padStart(6, '0');
      li.appendChild(pastille);
      li.appendChild(document.createTextNode(v.nom));
      legende.appendChild(li);
    });

    function definirNiveau(n) {
      ctx.setNiveau(n);
      boutonsNiveau.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.niveau) === n)); });
      titre.textContent = TEXTES[n][0];
      texte.textContent = TEXTES[n][1];
      legende.hidden = n !== 2;
      if (ctx.reduit) { ctx.rafraichir(); }
    }

    function ouvrirExploration() {
      ctx.setExplore(true);
      ctx.clearZoomTimer();
      if (ctx.cadre) {
        ctx.canvas.classList.add('zoom-3d');
        ctx.canvas.style.left = '0px';
        ctx.canvas.style.top = '0px';
        ctx.canvas.style.width = '100vw';
        ctx.canvas.style.height = '100vh';
        ctx.canvas.style.borderRadius = '0px';
        ctx.setZoomTimer(setTimeout(function () {
          if (ctx.getExplore()) { ctx.canvas.classList.remove('zoom-3d'); ctx.syncTaille(); }
        }, 480));
      }
      document.body.classList.add('explorer');
      panneau.hidden = false;
      definirNiveau(0);
      boutonsNiveau[0].focus();
    }

    function fermerExploration() {
      ctx.setExplore(false);
      ctx.setNiveau(0);
      ctx.clearZoomTimer();
      document.body.classList.remove('explorer');
      panneau.hidden = true;
      if (ctx.cadre) {
        ctx.canvas.classList.add('zoom-3d');
        ctx.placerSurCadre();
        ctx.setZoomTimer(setTimeout(function () {
          if (!ctx.getExplore()) { ctx.canvas.classList.remove('zoom-3d'); ctx.ajuster(); }
        }, 480));
      }
      if (ouvrir) { ouvrir.focus(); }
      if (ctx.reduit) { ctx.rafraichir(); }
    }

    boutonsNiveau.forEach(function (b) { b.addEventListener('click', function () { definirNiveau(Number(b.dataset.niveau)); }); });
    if (ouvrir) { ouvrir.addEventListener('click', ouvrirExploration); }
    quitter.addEventListener('click', fermerExploration);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ctx.getExplore()) { fermerExploration(); } });

    ctx.canvas.addEventListener('pointerdown', function (e) {
      if (!ctx.getExplore()) { return; }
      ctx.setGlisse({ x: e.clientX, y: e.clientY });
      ctx.canvas.setPointerCapture(e.pointerId);
      ctx.canvas.classList.add('saisi');
    });
    ctx.canvas.addEventListener('pointermove', function (e) {
      var glisse = ctx.getGlisse();
      if (!glisse) { return; }
      var dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
      ctx.setGlisse({ x: e.clientX, y: e.clientY });
      var cibleDrag = ctx.getNiveau() === 2 ? ctx.voies : ctx.tardi;
      cibleDrag.rotation.y += dx * 0.008;
      cibleDrag.rotation.x = Math.max(-0.9, Math.min(0.9, cibleDrag.rotation.x + dy * 0.006));
      if (ctx.reduit) { ctx.rafraichir(); }
    });
    function relacher() { ctx.setGlisse(null); ctx.canvas.classList.remove('saisi'); }
    ctx.canvas.addEventListener('pointerup', relacher);
    ctx.canvas.addEventListener('pointercancel', relacher);
}
