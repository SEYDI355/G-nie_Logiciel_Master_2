/* Construction du corps 3D du tardigrade (enveloppe, pattes, cellules internes et cellule vedette). */
export function buildCorps(scene, cfg, alea) {
    var matCoque = new THREE.MeshStandardMaterial({ color: cfg.couleur, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.45, depthWrite: false });
    var matGriffe = new THREE.MeshStandardMaterial({ color: 0xe6eee3, roughness: 0.6 });
    var matSombre = new THREE.MeshStandardMaterial({ color: 0x15231f, roughness: 0.4 });
    var matMembrane = new THREE.MeshStandardMaterial({ color: 0xdff0d8, roughness: 0.3, emissive: 0x3e7b45, emissiveIntensity: 0.15, transparent: true, opacity: 0.3, depthWrite: false });
    var matNoyau = new THREE.MeshStandardMaterial({ color: 0x2f5e6b, roughness: 0.5, transparent: true, opacity: 0.8 });
    var matMiniLigne = new THREE.LineBasicMaterial({ color: 0x2f5e33, transparent: true, opacity: 0 });
    var matMiniPoint = new THREE.PointsMaterial({ color: 0xc98b1d, size: 0.035, transparent: true, opacity: 0, depthWrite: false });
    var matVedette = new THREE.MeshStandardMaterial({ color: 0xd5ecd0, roughness: 0.25, emissive: 0x3e7b45, emissiveIntensity: 0.2, transparent: true, opacity: 0.4, depthWrite: false });

    var tardi = new THREE.Group();
    scene.add(tardi);
    var coque = new THREE.Group();
    tardi.add(coque);

    function rayonLocal(t) { return 0.55 + 0.45 * Math.sin(Math.PI * (0.15 + 0.7 * t)); }

    var segments = [];
    var N = cfg.nbSegments || 8;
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

    var groupeCellules = new THREE.Group();
    tardi.add(groupeCellules);
    var VEDETTE_POS = new THREE.Vector3(0.2, 0, 0);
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

    var vedette = new THREE.Group();
    vedette.position.copy(VEDETTE_POS);
    tardi.add(vedette);
    var membraneV = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), matVedette);
    membraneV.scale.setScalar(VEDETTE_R);
    vedette.add(membraneV);
    tardi.rotation.z = 0.12;

    return {
      tardi: tardi,
      coque: coque,
      segments: segments,
      pattes: pattes,
      cellules: cellules,
      vedette: vedette,
      mats: {
        coque: matCoque,
        membrane: matMembrane,
        noyau: matNoyau,
        miniLigne: matMiniLigne,
        miniPoint: matMiniPoint,
        vedette: matVedette
      }
    };
}
