import { describe, expect, it } from 'vitest';
import { aSaPlaceDOrigine, ajoutesDeLaReserve, categorieChangee, jumelleDe, modelesVivants, profilDuModele, refusModeleBiblio, type Bibliotheque, type ModeleEnBase } from './modelesMail';
import { changeDeCote, retirerAvantChangementDeCote } from './chainesRelances';
import { alignerChainesDuSuivi, modelesPermisChaine, reglagesParDefaut, relancesDuSuivi } from './reglagesSuivis';
import { configDeDepart } from './categoriesSuivi';
import { permisAvecCategorie, phraseApercuCategorie, realignerSaisie, versSaisieChaine, type PermisChaine } from '../../(admin)/admin/(protected)/location/ChainesRelances';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LA CATÉGORIE D'UN MODÈLE D'ORIGINE SE CHANGE. PUR. ══════════════════════════════════════════════════════════════════════════════
 * « Changer la catégorie le fait entrer ou sortir de la chaîne aussitôt, avec le même aperçu avant « Enregistrer » ; les menus de la fenêtre d'écriture suivent
 * la nouvelle catégorie. »
 */
const ligne = (cle: string, reserve: ModeleEnBase['reserve'], id = 1): ModeleEnBase => ({ id, cle, nom: cle, reserve, origine: 'systeme', objet: null, corps: null, supprime: false });
const B = (suivi: Bibliotheque['suivi'], ...modeles: ModeleEnBase[]): Bibliotheque => ({ suivi, modeles });
const modeles = (ch: { etapes: { modele: string; envois: number | null }[] }) => ch.etapes.map((e) => `${e.modele}:${e.envois}`);

describe('la catégorie ACTUELLE d’un modèle d’origine', () => {
  it('sa ligne en base fait foi (égale à celle du code tant qu’on n’y touche pas) ; la liste, le profil (pastille) la suivent', () => {
    const b = B('assurance_locataire', ligne('appel_echange', 'rappel'), ligne('relance', 'rappel', 2));
    expect([categorieChangee('assurance_locataire', 'appel_echange', b), categorieChangee('assurance_locataire', 'relance', b)]).toEqual([true, false]);
    expect(modelesVivants('assurance_locataire', b).find((m) => m.cle === 'appel_echange')?.reserve).toBe('rappel');
    expect(profilDuModele('assurance_locataire', 'appel_echange', b)).toEqual({ reserve: 'rappel', pour: 'locataire' });
    expect(profilDuModele('assurance_locataire', 'appel_echange', null)).toEqual({ reserve: 'appel', pour: 'locataire' });
  });
});

describe('les menus de la fenêtre d’écriture suivent la nouvelle catégorie', () => {
  it('suivi annuel : il quitte son groupe d’origine et entre dans sa nouvelle catégorie', () => {
    const b = B('assurance_locataire', ligne('appel_echange', 'urgence'));
    expect(aSaPlaceDOrigine('assurance_locataire', 'appel_echange', b)).toBe(false);
    expect(aSaPlaceDOrigine('assurance_locataire', 'appel_message', b)).toBe(true);
    expect(ajoutesDeLaReserve(b, ['urgence'], 'locataire').map((m) => m.cle)).toEqual(['appel_echange']);
    expect(ajoutesDeLaReserve(b, ['appel'], 'locataire')).toEqual([]);
    // le serveur refuse l'envoi hors de sa catégorie DU MOMENT (avant la date : « Avant date anniversaire » seulement)
    expect(refusModeleBiblio('assurance_locataire', 'appel_echange', { categorieSuivi: 'alerte' }, b)).toContain('ne convient plus');
    expect(refusModeleBiblio('assurance_locataire', 'appel_echange', { categorieSuivi: 'depasse' }, b)).toBeNull();
  });
  it('Entretiens : chaque version dans le menu de SON destinataire ; un modèle au propriétaire seul aussi', () => {
    const b = B('entretiens', ligne('relance', 'appel'), ligne('p_relance', 'appel', 2), ligne('p_info_echange', 'rappel', 3));
    expect(ajoutesDeLaReserve(b, ['appel'], 'locataire').map((m) => m.cle)).toEqual(['relance']);
    expect(ajoutesDeLaReserve(b, ['appel'], 'proprietaire').map((m) => m.cle)).toEqual(['p_relance']);
    expect(ajoutesDeLaReserve(b, ['rappel'], 'proprietaire').map((m) => m.cle)).toEqual(['p_info_echange']);
    expect(refusModeleBiblio('entretiens', 'relance', { reserveEntretien: 'urgence', pour: 'locataire' }, b)).toBeNull(); // « Suite à un appel » : toujours permis
    expect(refusModeleBiblio('entretiens', 'p_info_echange', { reserveEntretien: 'urgence', pour: 'proprietaire' }, b)).toContain('ne convient plus');
  });
  it('la version jumelle : les deux versions d’un modèle d’origine des Entretiens, et rien ailleurs', () => {
    expect([jumelleDe('entretiens', 'relance'), jumelleDe('entretiens', 'p_depasse_n'), jumelleDe('entretiens', 'p_info_echange'), jumelleDe('entretiens', 'perso_4'), jumelleDe('assurance_pno', 'p_relance')])
      .toEqual(['p_relance', 'depasse_n', undefined, undefined, undefined]);
  });
});

describe('la chaîne suit la catégorie', () => {
  const r = reglagesParDefaut('assurance_locataire');
  const config = configDeDepart('assurance_locataire');
  it('« Suite à un appel » → relance : il entre (fin de son côté du mur) ; relance → « Suite à un appel » : il sort', () => {
    const entre = alignerChainesDuSuivi('assurance_locataire', r.chaines, r, config, B('assurance_locataire', ligne('appel_echange', 'rappel')));
    expect(modeles(entre[0])).toEqual(['rappel:1', 'relance:1', 'appel_echange:1', 'depasse:1', 'depasse_2:1', 'depasse_n:3']);
    const sort = alignerChainesDuSuivi('assurance_locataire', r.chaines, r, config, B('assurance_locataire', ligne('depasse_n', 'appel')));
    expect(modeles(sort[0])).toEqual(['rappel:1', 'relance:1', 'depasse:1', 'depasse_2:3']);
  });
  it('changer de côté du mur : retiré de sa place puis rajouté à la fin du nouveau côté ; la répétition suit le dernier', () => {
    expect([changeDeCote('rappel', 'urgence'), changeDeCote('urgence', 'rappel'), changeDeCote('appel', 'rappel'), changeDeCote('rappel', 'rappel')]).toEqual([true, true, false, false]);
    const b = B('assurance_locataire', ligne('relance', 'urgence'));
    const ch = alignerChainesDuSuivi('assurance_locataire', [retirerAvantChangementDeCote(r.chaines[0], 'relance')], r, config, b)[0];
    expect(ch.etapes.map((e) => `${e.modele}:${e.delaiJours}:${e.envois}:${e.categorie}`)).toEqual(['rappel:15:1:alerte', 'depasse:1:1:depasse', 'depasse_2:15:1:depasse', 'depasse_n:15:1:depasse', 'relance:15:3:depasse']);
    // le dernier qui passe AVANT la date : le précédent reprend sa répétition
    const b2 = B('assurance_locataire', ligne('depasse_n', 'rappel'));
    const ch2 = alignerChainesDuSuivi('assurance_locataire', [retirerAvantChangementDeCote(r.chaines[0], 'depasse_n')], r, config, b2)[0];
    expect(modeles(ch2)).toEqual(['rappel:1', 'relance:1', 'depasse_n:1', 'depasse:1', 'depasse_2:3']);
  });
  it('les modèles permis suivent aussi (« Avant date anniversaire » ou « Après »)', () => {
    const b = B('assurance_locataire', ligne('appel_message', 'urgence'));
    expect(modelesPermisChaine('assurance_locataire', 'locataire', b).apres).toContain('appel_message');
    expect(relancesDuSuivi('assurance_locataire', 'locataire', 'rappel', b).at(-1)).toEqual({ cle: 'appel_message', cote: 'apres' });
  });
});

describe('🔴 l’aperçu avant « Enregistrer » (la même règle que le serveur)', () => {
  const r = reglagesParDefaut('assurance_locataire');
  const config = configDeDepart('assurance_locataire');
  const lib = (l: readonly string[]) => l.map((cle) => ({ cle, libelle: cle }));
  const p0 = modelesPermisChaine('assurance_locataire', 'locataire', B('assurance_locataire'));
  const permis: PermisChaine[] = [{ pour: 'locataire', avant: lib(p0.avant), apres: lib(p0.apres), relances: relancesDuSuivi('assurance_locataire', 'locataire', '', B('assurance_locataire')) }];
  const premier = { modelePremier: r.modelePremier, joursAvant: String(r.joursAvant) };
  const s = versSaisieChaine(r.chaines[0]);
  it('la chaîne montrée : le modèle entre ; la phrase le dit (mail n sur N)', () => {
    const p = permisAvecCategorie('assurance_locataire', permis, B('assurance_locataire'), { cle: 'appel_echange', reserve: 'rappel' });
    const montree = realignerSaisie(s, premier, p, config);
    expect(montree.etapes.map((e) => e.modele)).toEqual(['rappel', 'relance', 'appel_echange', 'depasse', 'depasse_2', 'depasse_n']);
    expect(phraseApercuCategorie('assurance_locataire', 'appel_echange', [s], [montree])).toBe('Aperçu (non enregistré) : ce modèle entre dans la chaîne de relances — mail 3 sur 6. Voir la carte 2 « Relances automatiques ».');
  });
  it('il sort (le dernier : le précédent reprend la répétition) ; il change de côté ; il reste hors chaîne', () => {
    const sortie = realignerSaisie(s, premier, permisAvecCategorie('assurance_locataire', permis, B('assurance_locataire'), { cle: 'depasse_n', reserve: 'appel' }), config);
    expect(sortie.etapes.map((e) => `${e.modele}:${e.envois}`)).toEqual(['rappel:1', 'relance:1', 'depasse:1', 'depasse_2:3']);
    expect(phraseApercuCategorie('assurance_locataire', 'depasse_n', [s], [sortie])).toContain('sort de la chaîne de relances (envoi manuel uniquement) ; le mail précédent devient le dernier');
    const cote = realignerSaisie(s, premier, permisAvecCategorie('assurance_locataire', permis, B('assurance_locataire'), { cle: 'relance', reserve: 'urgence' }), config, 'relance');
    expect(cote.etapes.map((e) => `${e.modele}:${e.envois}`)).toEqual(['rappel:1', 'depasse:1', 'depasse_2:1', 'depasse_n:1', 'relance:3']);
    expect(phraseApercuCategorie('assurance_locataire', 'relance', [s], [cote])).toContain('change de côté de la date — mail 2 → mail 5 sur 5, le dernier : il reprend la répétition');
    expect(phraseApercuCategorie('assurance_locataire', 'appel_echange', [s], [s])).toContain('reste hors de la chaîne');
  });
  it('sans bibliothèque lue : aucun aperçu (les modèles permis du serveur)', () => {
    expect(permisAvecCategorie('assurance_locataire', permis, null, { cle: 'relance', reserve: 'appel' })).toEqual(permis);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) la Taxe foncière parle d’ÉCHÉANCE : « Avant l’échéance » / « Après l’échéance » — affichage seulement', () => {
  it('une seule source (bibliothèque, fenêtre d’écriture, chaîne) ; les autres suivis gardent « date anniversaire » ; les identifiants ne changent pas', async () => {
    const { nomCategorie, pastilleDeCategorie, NOMS_CATEGORIE } = await import('./modelesMail');
    expect(['rappel', 'urgence', 'demande', 'appel'].map((r) => nomCategorie(r as never, 'taxe_fonciere'))).toEqual(['Avant l’échéance', 'Après l’échéance', 'Demande initiale', 'Suite à un appel']);
    for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', undefined] as const) {
      expect([nomCategorie('rappel', c), nomCategorie('urgence', c)]).toEqual(['Avant date anniversaire', 'Après date anniversaire']);
    }
    // mêmes couleurs ; le nom seul change
    const tf = pastilleDeCategorie('urgence', 'taxe_fonciere'); const al = pastilleDeCategorie('urgence', 'assurance_locataire');
    expect([tf.nom, tf.fond, tf.bord]).toEqual(['Après l’échéance', al.fond, al.bord]);
    expect(NOMS_CATEGORIE.rappel).toBe('Avant date anniversaire');
  });
});
