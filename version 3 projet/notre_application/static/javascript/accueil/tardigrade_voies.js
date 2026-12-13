/* Schéma illustratif des voies métaboliques 3D à l'intérieur de la cellule vedette. */
export function buildVoies(vedette, alea) {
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
    ['Citrate', 'α-KG', 'Succinate', 'Fumarate', 'Malate', 'OAA'].forEach(function (nom, i) {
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
      { nom: gettext('Stress oxydatif'), couleur: 0xb79af0,
        noeuds: ['NADPH', 'GSH', 'GSSG'],
        reactions: [['6-PG', 'NADPH'], ['NADPH', 'GSH'], ['GSSG', 'GSH']] }
    ];
    var CLES = ['Glucose', 'Pyruvate', 'Trehalose', 'Citrate', 'NADPH'];
    var ETIQUETTES = ['Glucose', 'G6P', 'PEP', 'Pyruvate', 'Acetyl-CoA', 'Citrate', 'OAA', 'UDP-glucose', 'Trehalose', 'R5P', 'NADPH', 'GSH'];

    var matsVoies = [];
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
        for (var k = 0; k < 2; k++) {
          var pm = new THREE.Mesh(geoParticule, mPart);
          voies.add(pm);
          particules.push({ mesh: pm, a: a, b: b, v: 0.25 + 0.2 * alea(), off: k * 0.5 + alea() * 0.2 });
        }
      });
    });

    return { voies: voies, matsVoies: matsVoies, particules: particules, VOIES: VOIES };
}
