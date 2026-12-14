/* Gestion de la curation chercheur en 2D : notes, ajouts et masquages.
   Envoie chaque action à l'API Django puis recharge le graphe fusionné calculé côté serveur. */
import { fetchJson } from '../http.js';
import {
  afficherMessageCuration, echapperHtml, etat2D, parId, voiePrincipale
} from './rendu.js';

export function synchroniserInterfaceCuration() {
  afficherListeCurations();
}

export function rechargerGrapheCure() {
  return fetchJson(etat2D.urlGraphe).then((graphe) => {
    etat2D.grapheKegg = graphe;
    synchroniserInterfaceCuration();
    etat2D.redessiner();
    return graphe;
  });
}

function enregistrerCuration(donnees) {
  return fetchJson(etat2D.urlCuration, { method: 'POST', body: donnees })
    .then((reponse) => {
      etat2D.curations = reponse.curations || [];
      return rechargerGrapheCure().then(() => {
        afficherMessageCuration(gettext("Curation enregistrée et tracée dans le suivi."), false);
        return reponse;
      });
    })
    .catch((err) => {
      afficherMessageCuration(err.message, true);
    });
}

function supprimerCuration(idCuration) {
  return fetchJson(`${etat2D.urlCuration}${idCuration}/supprimer/`, { method: 'POST' })
    .then((reponse) => {
      etat2D.curations = reponse.curations || [];
      return rechargerGrapheCure().then(() => {
        afficherMessageCuration(gettext("Curation annulée."), false);
      });
    })
    .catch((err) => {
      afficherMessageCuration(err.message, true);
    });
}

function afficherListeCurations() {
  const listeEl = parId('curation-liste');
  const compteur = parId('curation-compteur');
  const curations = etat2D.curations || [];
  if (compteur) compteur.textContent = String(curations.length);
  if (!listeEl) return;

  if (!curations.length) {
    listeEl.innerHTML = `<li class="muted">${echapperHtml(gettext("Aucune curation active sur le squelette KEGG."))}</li>`;
    return;
  }

  listeEl.innerHTML = curations.map((curation) => {
    const cible = curation.action === 'add_edge'
      ? `${curation.source_id} → ${curation.target_id}`
      : curation.element_id;
    const details = [curation.label, curation.note, curation.auteur].filter(Boolean).join(' · ');
    const detailsHtml = details ? ` <small class="muted">(${echapperHtml(details)})</small>` : '';
    return `<li class="net-curation-item">` +
      `<span><strong>${echapperHtml(curation.action_label)}</strong> · ${echapperHtml(cible)}${detailsHtml}</span>` +
      `<button type="button" class="btn btn-secondaire btn-xs" data-del-cur="${curation.id}">${echapperHtml(gettext("Annuler"))}</button>` +
      `</li>`;
  }).join('');

  listeEl.querySelectorAll('[data-del-cur]').forEach((bouton) => {
    bouton.addEventListener('click', () => supprimerCuration(bouton.dataset.delCur));
  });
}

export function htmlCurationInspecteur(typeCible, donnees) {
  const notes = donnees.curation_notes || [];
  const notesHtml = notes.length
    ? `<ul class="net-curation-notes">${notes.map((curation) => {
        const libelle = curation.label ? `<b>${echapperHtml(curation.label)}</b> — ` : '';
        const auteur = curation.auteur ? ` <small class="muted">(${echapperHtml(curation.auteur)})</small>` : '';
        return `<li>${libelle}${echapperHtml(curation.note || curation.action_label)}${auteur} ` +
          `<button type="button" class="btn-lien" data-undo-cur="${curation.id}">${echapperHtml(gettext("Annuler"))}</button></li>`;
      }).join('')}</ul>`
    : '';

  const champNom = typeCible === 'node'
    ? `<input type="text" name="label" placeholder="${echapperHtml(gettext("Nouveau nom (facultatif)"))}">`
    : '';

  return `
    <div class="net-curation-box">
      <h4>${echapperHtml(gettext("Curation chercheur"))}</h4>
      ${notesHtml}
      <form id="curation-form-inspecteur" class="net-curation-form">
        ${champNom}
        <textarea name="note" rows="2" placeholder="${echapperHtml(gettext("Note, PMID ou justification…"))}"></textarea>
        <input type="text" name="auteur" placeholder="${echapperHtml(gettext("Votre nom (facultatif)"))}">
        <div class="net-actions">
          <button type="submit" class="btn btn-sm">${echapperHtml(gettext("Enregistrer"))}</button>
          <button type="button" id="curation-btn-masquer" class="btn btn-secondaire btn-sm">${echapperHtml(gettext("Masquer du graphe"))}</button>
        </div>
      </form>
    </div>`;
}

export function brancherFormulaireInspecteur(typeCible, donnees) {
  const zoneDetails = parId('reseau2d-details');
  if (!zoneDetails) return;

  zoneDetails.querySelectorAll('[data-undo-cur]').forEach((bouton) => {
    bouton.addEventListener('click', () => supprimerCuration(bouton.dataset.undoCur));
  });

  const formulaire = parId('curation-form-inspecteur');
  if (formulaire) {
    formulaire.addEventListener('submit', (e) => {
      e.preventDefault();
      enregistrerCuration({
        action: 'annotate',
        target_type: typeCible,
        element_id: donnees.id,
        label: formulaire.label ? formulaire.label.value : '',
        note: formulaire.note.value,
        auteur: formulaire.auteur.value,
        pathway_id: voiePrincipale()
      });
    });
  }

  const boutonMasquer = parId('curation-btn-masquer');
  if (boutonMasquer) {
    boutonMasquer.addEventListener('click', () => {
      enregistrerCuration({
        action: 'hide',
        target_type: typeCible,
        element_id: donnees.id,
        note: formulaire ? formulaire.note.value : '',
        auteur: formulaire ? formulaire.auteur.value : '',
        pathway_id: voiePrincipale()
      }).then((succes) => {
        if (succes) {
          zoneDetails.innerHTML = `<p class="muted">${echapperHtml(gettext("Élément masqué du graphe (annulable dans « Curations actives »)."))}</p>`;
        }
      });
    });
  }
}

function remplirListeOptions(conteneur, choix, modeDatalist) {
  if (!conteneur) return;
  conteneur.innerHTML = '';
  choix.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    if (modeDatalist) option.label = item.texte;
    else option.textContent = item.texte;
    conteneur.appendChild(option);
  });
}

export function remplirChoixNoeudsCuration() {
  const selectLiens = parId('curation-liens-noeud');
  const listeSuggestions = parId('curation-liste-noeuds');
  if (!etat2D.cy || (!selectLiens && !listeSuggestions)) return;

  const choix = [];
  etat2D.cy.nodes().forEach((noeud) => {
    const nom = noeud.data('display_label') || noeud.data('full_name') || noeud.id();
    choix.push({ id: noeud.id(), texte: nom === noeud.id() ? noeud.id() : `${nom} (${noeud.id()})` });
  });
  choix.sort((a, b) => a.texte.localeCompare(b.texte));

  remplirListeOptions(selectLiens, choix, false);
  remplirListeOptions(listeSuggestions, choix, true);
}

export function brancherBarreCuration() {
  const formNoeud = parId('curation-form-noeud');
  if (formNoeud) {
    formNoeud.addEventListener('submit', (e) => {
      e.preventDefault();
      const idsLies = formNoeud.linked_ids
        ? Array.from(formNoeud.linked_ids.options)
            .filter((option) => option.selected)
            .map((option) => option.value)
        : [];
      enregistrerCuration({
        action: 'add_node',
        target_type: 'node',
        element_id: formNoeud.element_id.value,
        label: formNoeud.label.value,
        note: formNoeud.note.value,
        auteur: formNoeud.auteur.value,
        pathway_id: voiePrincipale(),
        linked_ids: idsLies
      }).then((succes) => {
        if (succes) formNoeud.reset();
      });
    });
  }

  const formArete = parId('curation-form-arete');
  if (formArete) {
    formArete.addEventListener('submit', (e) => {
      e.preventDefault();
      enregistrerCuration({
        action: 'add_edge',
        target_type: 'edge',
        source_id: formArete.source_id.value,
        target_id: formArete.target_id.value,
        label: formArete.label.value,
        note: formArete.note.value,
        auteur: formArete.auteur.value,
        pathway_id: voiePrincipale()
      }).then((succes) => {
        if (succes) formArete.reset();
      });
    });
  }
}
