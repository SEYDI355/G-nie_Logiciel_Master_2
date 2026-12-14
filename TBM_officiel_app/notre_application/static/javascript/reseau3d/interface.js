/* Interface de la vue 3D : sélection via THREE.Raycaster, étiquettes flottantes,
   recherche de métabolite, légende, panneau de détails à droite et boucle d'animation. */
import {
  COULEURS_3D, ajouterElement, animationReduite, estDansVoiesActives, estReaction,
  etat3D, formaterNombre, formaterPvalue, libelleNoeud, nomVoie,
  obtenirMaillageNoeuds, parId, scene3D, viserCamera
} from './scene.js';

let zoneEtiquettes = null;
let etiquettesParIndex = {};
let vecteurProjection = null;
let raycaster = null;
let coordSouris = null;
let dernierTemps = 0;

export function selectionnerNoeud(index) {
  etat3D.selection = index;
  etat3D.doitRedessiner = true;
  afficherDetails3D(index);
  if (index >= 0) {
    const cible = new THREE.Vector3(
      etat3D.positions[3 * index],
      etat3D.positions[3 * index + 1],
      etat3D.positions[3 * index + 2]
    );
    const distanceActuelle = scene3D.controls
      ? scene3D.camera.position.distanceTo(scene3D.controls.target)
      : 200;
    viserCamera(cible, Math.min(distanceActuelle, 150));
  }
}

export function selectionnerParId(identifiant) {
  if (etat3D.indexParId[identifiant] === undefined) return false;
  selectionnerNoeud(etat3D.indexParId[identifiant]);
  return true;
}

export function afficherDetails3D(index) {
  const zone = parId('detail-contenu');
  zone.replaceChildren();
  if (index < 0) {
    ajouterElement(zone, 'p', gettext('Cliquez sur un point du réseau.'), 'muted');
    return;
  }

  const noeud = etat3D.noeuds[index];
  if (estReaction(noeud)) {
    ajouterElement(zone, 'h3', gettext('Réaction ') + noeud.id);
    const ecTexte = noeud.ec && noeud.ec.length ? `, EC ${noeud.ec.join(', ')}` : '';
    ajouterElement(zone, 'p', `${noeud.g || 0}${gettext(' gène(s) associé(s)')}${ecTexte}.`);
  } else {
    ajouterElement(zone, 'h3', libelleNoeud(index));
    const paraId = ajouterElement(zone, 'p', 'Identifiant KEGG : ');
    if (/^C\d{5}$/.test(noeud.id)) {
      const lien = ajouterElement(paraId, 'a', noeud.id);
      lien.href = `https://www.kegg.jp/entry/${noeud.id}`;
      lien.target = '_blank';
      lien.rel = 'noopener';
    } else {
      paraId.appendChild(document.createTextNode(noeud.id));
    }

    const mesure = etat3D.mesures ? etat3D.mesures[noeud.id] : null;
    if (etat3D.mesures && !mesure) {
      ajouterElement(zone, 'p', gettext('Non mesuré dans ce jeu de données.'), 'muted');
    }
    if (mesure) {
      const condMesure = mesure.condition || etat3D.conditionActive;
      const libellesSig = {
        hausse: gettext('plus abondant en ') + condMesure,
        baisse: gettext('plus abondant en ') + etat3D.conditionRef,
        ns: gettext('pas de différence significative')
      };
      const paraBadge = ajouterElement(zone, 'p', '');
      ajouterElement(paraBadge, 'span', libellesSig[mesure.significance] || mesure.significance, `badge-sig badge-${mesure.significance}`);
      ajouterElement(zone, 'p', `${gettext('log2 fold change')} (${condMesure} / ${etat3D.conditionRef}) : ${formaterNombre(mesure.log2fc)}`);
      ajouterElement(
        zone,
        'p',
        `${gettext('Abondance moyenne')} : ${formaterNombre(mesure.control_value, 0)} (${etat3D.conditionRef}) ${gettext('contre')} ${formaterNombre(mesure.value, 0)} (${condMesure})`
      );
      ajouterElement(zone, 'p', `p-value : ${formaterPvalue(mesure.pvalue)}${gettext(', ajustée (BH) : ')}${formaterPvalue(mesure.padj_bh)}`);

      if (mesure.per_condition && Object.keys(mesure.per_condition).length > 1) {
        const table = document.createElement('table');
        table.className = 'table-multi-conds';
        const thead = document.createElement('thead');
        const trH = document.createElement('tr');
        ajouterElement(trH, 'th', gettext('Condition'));
        ajouterElement(trH, 'th', 'log2FC', 'val-num');
        ajouterElement(trH, 'th', 'p-value', 'val-num');
        thead.appendChild(trH);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        Object.entries(mesure.per_condition).forEach(([nomCond, info]) => {
          const tr = document.createElement('tr');
          ajouterElement(tr, 'td', nomCond);
          const tdLfc = ajouterElement(tr, 'td', formaterNombre(info.log2fc), 'val-num');
          if (info.significance === 'hausse' || info.significance === 'baisse') {
            tdLfc.className += ` badge-${info.significance}`;
          }
          ajouterElement(tr, 'td', formaterPvalue(info.pvalue), 'val-num');
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        zone.appendChild(table);
      }
    }
  }

  const centralite = noeud.b ? gettext(', centralité : ') + formaterNombre(noeud.b, 3) : '';
  ajouterElement(zone, 'p', `Connexions : ${noeud.d}${centralite}`);

  if (noeud.v && noeud.v.length) {
    ajouterElement(zone, 'p', `${gettext('Voies métaboliques (')}${noeud.v.length}) :`);
    const listeVoies = document.createElement('ul');
    noeud.v.slice(0, 8).forEach((idxVoie) => ajouterElement(listeVoies, 'li', nomVoie(idxVoie)));
    if (noeud.v.length > 8) ajouterElement(listeVoies, 'li', `… et ${noeud.v.length - 8} autres`);
    zone.appendChild(listeVoies);
  }
}

function calculerTopIndices() {
  const styles = etat3D.styles;
  const indices = [];
  etat3D.topParDegre = false;

  if (styles && styles.avecDonnees) {
    etat3D.noeuds.forEach((noeud, i) => {
      if (!estReaction(noeud) && styles.visibles[i] && styles.roles[i] === 'concerne') indices.push(i);
    });
    indices.sort((a, b) => Math.abs(etat3D.mesures[etat3D.noeuds[b].id].log2fc) - Math.abs(etat3D.mesures[etat3D.noeuds[a].id].log2fc));

    if (!indices.length && etat3D.voiePrincipale >= 0) {
      etat3D.topParDegre = true;
      etat3D.noeuds.forEach((noeud, i) => {
        if (!estReaction(noeud) && styles.visibles[i]) indices.push(i);
      });
      indices.sort((a, b) => etat3D.noeuds[b].d - etat3D.noeuds[a].d);
    }
  } else {
    etat3D.noeuds.forEach((noeud, i) => {
      if (!estReaction(noeud) && (!styles || styles.visibles[i]) && estDansVoiesActives(noeud)) indices.push(i);
    });
    indices.sort((a, b) => etat3D.noeuds[b].d - etat3D.noeuds[a].d);
  }
  return indices.slice(0, 12);
}

export function mettreAJourTopListe() {
  const liste = parId('top-liste');
  liste.replaceChildren();
  const tops = calculerTopIndices();
  const modeLog2fc = !!(etat3D.styles && etat3D.styles.avecDonnees) && !etat3D.topParDegre;

  parId('titre-top').textContent = modeLog2fc
    ? gettext('Métabolites concernés')
    : (etat3D.voiePrincipale >= 0 ? gettext('Les plus connectés de cette voie') : gettext('Les plus connectés'));

  tops.forEach((index) => {
    const item = document.createElement('li');
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'lien-noeud';
    ajouterElement(bouton, 'span', libelleNoeud(index));
    const valeurTexte = modeLog2fc
      ? (etat3D.mesures[etat3D.noeuds[index].id].log2fc > 0 ? '+' : '−') + formaterNombre(Math.abs(etat3D.mesures[etat3D.noeuds[index].id].log2fc))
      : String(etat3D.noeuds[index].d);
    ajouterElement(bouton, 'span', valeurTexte, 'val');
    bouton.addEventListener('click', () => selectionnerNoeud(index));
    item.appendChild(bouton);
    liste.appendChild(item);
  });
}

export function mettreAJourResumeReseau() {
  let nbMetabolites = 0;
  let nbReactions = 0;
  let nbLiens = 0;
  const styles = etat3D.styles;

  if (etat3D.voiePrincipale < 0) {
    etat3D.noeuds.forEach((noeud) => {
      if (estReaction(noeud)) nbReactions++;
      else nbMetabolites++;
    });
    nbLiens = etat3D.aretes.length;
  } else {
    etat3D.noeuds.forEach((noeud, i) => {
      if (!styles || styles.visibles[i]) {
        if (estReaction(noeud)) nbReactions++;
        else nbMetabolites++;
      }
    });
    etat3D.aretes.forEach(([a, b]) => {
      if (!styles || (styles.visibles[a] && styles.visibles[b])) nbLiens++;
    });
  }

  const prefixeVoie = etat3D.voiePrincipale >= 0 ? `${nomVoie(etat3D.voiePrincipale)} : ` : '';
  const texteReactions = nbReactions ? `, ${nbReactions}${gettext(' réactions')}` : '';
  parId('info-reseau').textContent = `${prefixeVoie}${nbMetabolites}${gettext(' métabolites')}${texteReactions}, ${nbLiens} liens`;
}

export function mettreAJourLegende3D() {
  const zone = parId('legende');
  zone.replaceChildren();
  const liste = document.createElement('ul');
  const ajouterLigne = (hex, texte) => {
    const item = document.createElement('li');
    const pastille = document.createElement('i');
    pastille.className = 'pastille';
    pastille.style.background = hex;
    item.appendChild(pastille);
    item.appendChild(document.createTextNode(texte));
    liste.appendChild(item);
  };

  if (etat3D.mesures) {
    ajouterLigne(COULEURS_3D.ref, gettext('Plus abondant en ') + etat3D.conditionRef);
    ajouterLigne(COULEURS_3D.cond, gettext('Plus abondant en ') + etat3D.conditionActive);
    ajouterLigne(COULEURS_3D.mesure, gettext('Mesuré, sans différence nette'));
    ajouterLigne(
      etat3D.voiePrincipale >= 0 ? COULEURS_3D.absentVoie : COULEURS_3D.absent,
      gettext('Non mesuré dans ce jeu')
    );
    ajouterElement(zone, 'p', gettext('La taille d’un point suit |log2FC|.'));
  } else {
    ajouterLigne(COULEURS_3D.neutre, gettext('Métabolite'));
    ajouterElement(zone, 'p', gettext('Chargez un jeu de données pour colorer le réseau selon la condition.'));
  }

  if (etat3D.typeGraphe === 'bip') {
    ajouterLigne(COULEURS_3D.reaction, gettext('Réaction (enzyme)'));
  }
  zone.appendChild(liste);
}

export function remplirRecherche3D() {
  const datalist = parId('liste-metabolites');
  datalist.replaceChildren();
  etat3D.noeuds.forEach((noeud) => {
    if (!estReaction(noeud) && noeud.nom) {
      const option = document.createElement('option');
      option.value = noeud.nom;
      datalist.appendChild(option);
    }
  });
}

export function chercherMetabolite3D(requete) {
  const texte = (requete || '').trim().toLowerCase();
  if (!texte) return;

  let trouve = etat3D.noeuds.findIndex(
    (noeud) => !estReaction(noeud) && (noeud.id.toLowerCase() === texte || (noeud.nom && noeud.nom.toLowerCase() === texte))
  );
  if (trouve < 0) {
    trouve = etat3D.noeuds.findIndex(
      (noeud) => !estReaction(noeud) && ((noeud.nom && noeud.nom.toLowerCase().includes(texte)) || noeud.id.toLowerCase().includes(texte))
    );
  }
  if (trouve < 0) {
    scene3D.message.textContent = `${gettext('Aucun métabolite ne correspond à « ')}${requete} ».`;
    return;
  }
  scene3D.message.textContent = '';
  selectionnerNoeud(trouve);
}

function indicesEtiquettesAffichees() {
  const liste = [];
  if (etat3D.selection >= 0) liste.push(etat3D.selection);
  if (etat3D.survol >= 0 && etat3D.survol !== etat3D.selection) liste.push(etat3D.survol);

  if (etat3D.voiePrincipale >= 0 && etat3D.styles) {
    const candidats = [];
    etat3D.noeuds.forEach((noeud, i) => {
      if (!estReaction(noeud) && etat3D.styles.visibles[i] && !liste.includes(i)) candidats.push(i);
    });
    const priorite = (i) =>
      (etat3D.styles.roles[i] === 'concerne' ? 1e6 : 0) +
      (etat3D.mesures && etat3D.mesures[etat3D.noeuds[i].id] ? 1e3 : 0) +
      etat3D.noeuds[i].d;
    candidats.sort((a, b) => priorite(b) - priorite(a));
    candidats.slice(0, 40).forEach((i) => liste.push(i));
  } else if (etat3D.selection < 0) {
    calculerTopIndices().slice(0, 8).forEach((i) => {
      if (!liste.includes(i)) liste.push(i);
    });
  }
  return liste;
}

function mettreAJourEtiquettes() {
  const largeur = scene3D.canvas.clientWidth;
  const hauteur = scene3D.canvas.clientHeight;
  const actives = {};

  indicesEtiquettesAffichees().forEach((i) => {
    vecteurProjection.set(
      etat3D.positions[3 * i],
      etat3D.positions[3 * i + 1],
      etat3D.positions[3 * i + 2]
    ).project(scene3D.camera);

    let etiq = etiquettesParIndex[i];
    if (!etiq) {
      etiq = etiquettesParIndex[i] = document.createElement('span');
      zoneEtiquettes.appendChild(etiq);
    }
    etiq.textContent = libelleNoeud(i);
    etiq.className = i === etat3D.selection ? 'etiquette choisie' : 'etiquette';
    etiq.style.display = vecteurProjection.z < 1 && (!etat3D.styles || etat3D.styles.visibles[i]) ? '' : 'none';
    etiq.style.left = `${(vecteurProjection.x * 0.5 + 0.5) * largeur}px`;
    etiq.style.top = `${(-vecteurProjection.y * 0.5 + 0.5) * hauteur}px`;
    actives[i] = true;
  });

  Object.keys(etiquettesParIndex).forEach((cle) => {
    if (!actives[cle]) {
      etiquettesParIndex[cle].remove();
      delete etiquettesParIndex[cle];
    }
  });
}

function detecterNoeudSousCurseur(clientX, clientY) {
  const maillage = obtenirMaillageNoeuds();
  if (!maillage) return -1;
  const rect = scene3D.canvas.getBoundingClientRect();
  coordSouris.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(coordSouris, scene3D.camera);
  const touche = raycaster.intersectObject(maillage).find(
    (hit) => hit.instanceId !== undefined && (!etat3D.styles || etat3D.styles.visibles[hit.instanceId])
  );
  return touche ? touche.instanceId : -1;
}

export function ajusterTailleScene() {
  const largeur = scene3D.canvas.clientWidth;
  const hauteur = scene3D.canvas.clientHeight;
  if (!largeur || !hauteur) return;
  scene3D.renderer.setSize(largeur, hauteur, false);
  scene3D.camera.aspect = largeur / hauteur;
  scene3D.camera.updateProjectionMatrix();
  etat3D.doitRedessiner = true;
}

export function boucleRendu3D(temps) {
  const dt = Math.min((temps - dernierTemps) / 1000, 0.1);
  dernierTemps = temps;

  if (scene3D.cameraVoulue) {
    const facteur = animationReduite ? 1 : 1 - Math.exp(-dt * 6);
    scene3D.camera.position.lerp(scene3D.cameraVoulue.pos, facteur);
    if (scene3D.controls) scene3D.controls.target.lerp(scene3D.cameraVoulue.target, facteur);
    else scene3D.camera.lookAt(scene3D.cameraVoulue.target);
    if (scene3D.camera.position.distanceTo(scene3D.cameraVoulue.pos) < 0.5) {
      scene3D.cameraVoulue = null;
    }
    etat3D.doitRedessiner = true;
  }

  if (scene3D.controls) {
    scene3D.controls.autoRotate = etat3D.rotationAuto;
    if (scene3D.controls.update()) etat3D.doitRedessiner = true;
  }

  if (etat3D.doitRedessiner && etat3D.donnees && !parId('scene').hidden) {
    scene3D.renderer.render(scene3D.scene, scene3D.camera);
    mettreAJourEtiquettes();
    etat3D.doitRedessiner = false;
  }
  requestAnimationFrame(boucleRendu3D);
}

export function brancherInteractions3D() {
  zoneEtiquettes = parId('etiquettes');
  vecteurProjection = new THREE.Vector3();
  raycaster = new THREE.Raycaster();
  coordSouris = new THREE.Vector2();
  dernierTemps = performance.now();

  let clicDepart = null;
  scene3D.canvas.addEventListener('pointerdown', (e) => {
    clicDepart = { x: e.clientX, y: e.clientY };
  });
  scene3D.canvas.addEventListener('pointerup', (e) => {
    if (clicDepart && Math.hypot(e.clientX - clicDepart.x, e.clientY - clicDepart.y) <= 4) {
      selectionnerNoeud(detecterNoeudSousCurseur(e.clientX, e.clientY));
    }
    clicDepart = null;
  });
  scene3D.canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    const survole = detecterNoeudSousCurseur(e.clientX, e.clientY);
    if (survole !== etat3D.survol) {
      etat3D.survol = survole;
      etat3D.doitRedessiner = true;
      scene3D.canvas.style.cursor = survole >= 0 ? 'pointer' : '';
    }
  });

  if (window.ResizeObserver) {
    new ResizeObserver(ajusterTailleScene).observe(parId('scene'));
  } else {
    window.addEventListener('resize', ajusterTailleScene);
  }
}
