import { describe, expect, it } from 'vitest';
import { classerVingtPourcent, type GroupeManquant, type LigneVingtPourcent, type MailVingtEnvoye, type SuiviVingtLu } from './vingtPourcent';
import { dernierMailParti, destinataireDuMail, locatairesDesGroupes, phraseDernierMail, repartirManquantes, SOUS_CATEGORIES_MANQUANTES, sousCategorieDeLaLigne,
  sousCategoriesOuvertesPourRecherche } from './vingtSousCategories';

/**
 * 🔴🔴 Arno (16/12/2026, 11h08) — « Dans la catégorie "Dates / copropriétés manquantes" […] 2 sous-catégories […] "Aucune demande en cours" […] et "Mail
 * envoyé, demande en cours" […]. Chaque ligne locataire doit être obligatoirement dans une seule de ces 2 catégories. » La règle PURE : `mails` (les mails
 * RÉELLEMENT partis du module de la ligne, lus par le serveur — un envoi en file, en échec, annulé ou simulé n'y est jamais : `mailVingtPourcent.test.ts`,
 * « mailsEnvoyesDesSorties », et l'épreuve sur base `vingtSousCategories.itest.ts`).
 */
const mail = (le: string, a: string[], modele: string | null = null): MailVingtEnvoye => ({ le, a, copies: 0, modele, lien: null });
const personne = (nom: string, email: string, prenom: string | null = null, nomSepare: string | null = null) => ({ nom, email, telephone: null, prenom, nomSepare });
const ligne = (sortieId: number, x: Partial<LigneVingtPourcent> = {}): LigneVingtPourcent => ({
  sortieId, lotId: 100 + sortieId, locataires: [`LOCATAIRE ${sortieId}`], logement: `${sortieId} rue _TEST`, dateSortie: `2026-10-${String(10 + sortieId).padStart(2, '0')}`,
  valideLe: '2026-10-20', copropriete: null, arrete: null, suivi: { etat: 'sans_ago', exercice: null, mention: 'Aucune AGO officielle' }, ...x,
});
const groupe = (cle: string, lignes: LigneVingtPourcent[]): GroupeManquant => ({ copro: { cle, coproprieteId: null, libelle: cle, immeuble: null, lotId: 1, manque: [], locataires: [] } as unknown as GroupeManquant['copro'], lignes });

describe('la sous-catégorie d’une ligne', () => {
  it('sans mail parti : « Aucune demande en cours » ; au moins un : « Mail envoyé, demande en cours » (n’importe quel modèle, ou message libre)', () => {
    expect(sousCategorieDeLaLigne({})).toBe('sans_demande');
    expect(sousCategorieDeLaLigne({ mails: [] })).toBe('sans_demande');
    expect(sousCategorieDeLaLigne({ mails: [mail('2026-12-16T10:12', ['s@exemple.test'], 'syndic')] })).toBe('mail_envoye');
    expect(sousCategorieDeLaLigne({ mails: [mail('2026-12-16T10:12', ['p@exemple.test'], null)] })).toBe('mail_envoye');
  });
  it('un envoi en ÉCHEC ne compte pas : le serveur ne le rend pas dans `mails` — la ligne reste « Aucune demande en cours »', () => {
    // l'envoi a échoué (ou est encore en file, ou a été annulé) : `mailsEnvoyesDesSorties` ne retient que « envoye », parti, non simulé → `mails` vide
    expect(sousCategorieDeLaLigne({ mails: [] })).toBe('sans_demande');
  });
  it('les deux sous-catégories, dans l’ordre d’Arno, avec leur icône dite', () => {
    expect(SOUS_CATEGORIES_MANQUANTES.map((s) => [s.titre, s.icone])).toEqual([
      ['Aucune demande en cours', 'Aucun mail envoyé depuis ce module'], ['Mail envoyé, demande en cours', 'Mail envoyé depuis ce module']]);
  });
});

describe('la répartition et les compteurs', () => {
  const a = ligne(1);
  const b = ligne(2, { mails: [mail('2026-12-15T09:00', ['s@exemple.test'], 'syndic')], locataires: ['MARTIN Paul', 'MARTIN Léa'] });
  const c = ligne(3);
  const d = ligne(4, { mails: [mail('2026-12-16T10:12', ['p@exemple.test'])] });
  const groupes = [groupe('copro-A', [a]), groupe('copro-B', [b, c]), groupe('copro-C', [d])];
  const r = repartirManquantes(groupes);
  it('chaque ligne dans UNE sous-catégorie ; une copropriété partagée paraît dans les deux, avec ses seules lignes de chacune ; l’ordre est gardé', () => {
    expect(r.sans_demande.map((g) => [g.copro.cle, g.lignes.map((l) => l.sortieId)])).toEqual([['copro-A', [1]], ['copro-B', [3]]]);
    expect(r.mail_envoye.map((g) => [g.copro.cle, g.lignes.map((l) => l.sortieId)])).toEqual([['copro-B', [2]], ['copro-C', [4]]]);
    const toutes = [...r.sans_demande, ...r.mail_envoye].flatMap((g) => g.lignes.map((l) => l.sortieId));
    expect(toutes.sort()).toEqual([1, 2, 3, 4]);
  });
  it('les compteurs comptent des LOCATAIRES (colocataires un par un) ; leur somme est le compteur de la catégorie', () => {
    expect(locatairesDesGroupes(r.sans_demande)).toBe(2);
    expect(locatairesDesGroupes(r.mail_envoye)).toBe(3);
    expect(locatairesDesGroupes(r.sans_demande) + locatairesDesGroupes(r.mail_envoye)).toBe(locatairesDesGroupes(groupes));
    expect(locatairesDesGroupes(groupes)).toBe(5);
  });
  it('vide : deux listes vides', () => {
    expect(repartirManquantes([])).toEqual({ sans_demande: [], mail_envoye: [] });
  });
});

describe('« Dernier mail le 16/12 à 10h12 à syndic X »', () => {
  const contacts = { locataires: [personne('MARTIN Paul', 'paul@exemple.test', 'Paul', 'Martin')], proprietaires: [personne('M. DUPONT Jean', 'jean@exemple.test')] };
  it('le dernier mail parti (le plus récent, toutes lignes du bloc)', () => {
    const l1 = ligne(1, { mails: [mail('2026-12-10T08:00', ['a@exemple.test']), mail('2026-12-15T09:30', ['b@exemple.test'])] });
    const l2 = ligne(2, { mails: [mail('2026-12-16T10:12', ['c@exemple.test'])] });
    expect(dernierMailParti([l1, l2])?.m.le).toBe('2026-12-16T10:12');
    expect(dernierMailParti([l1, l2])?.l.sortieId).toBe(2);
    expect(dernierMailParti([ligne(3)])).toBeNull();
  });
  it('à qui : le nom d’un locataire ou d’un propriétaire de la ligne ; le syndic pour un modèle « Syndic » ; sinon l’adresse ; sans doublon', () => {
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['cabinet@exemple.test'], 'syndic'), { contacts, syndic: 'CABINET X' })).toBe('syndic CABINET X');
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['cabinet@exemple.test', 'gestion2@exemple.test'], 'syndic_copie_derniere'), { contacts, syndic: 'CABINET X' })).toBe('syndic CABINET X');
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['JEAN@exemple.test'], 'proprietaire'), { contacts, syndic: null })).toBe('M. DUPONT Jean (propriétaire)');
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['paul@exemple.test'], 'locataire'), { contacts, syndic: null })).toBe('MARTIN Paul (locataire)');
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['inconnu@exemple.test'], null), { contacts, syndic: 'CABINET X' })).toBe('inconnu@exemple.test');
    // un modèle « Syndic » sans cabinet connu : l'adresse, rien d'inventé
    expect(destinataireDuMail(mail('2026-12-16T10:12', ['cabinet@exemple.test'], 'syndic'), { contacts, syndic: null })).toBe('cabinet@exemple.test');
  });
  it('la phrase : jour et heure (« 10h12 ») ; l’année seulement si ce n’est pas celle d’aujourd’hui ; personne en « À » : sans « à … »', () => {
    expect(phraseDernierMail(mail('2026-12-16T10:12', ['cabinet@exemple.test'], 'syndic'), { contacts, syndic: 'CABINET X' }, '2026-12-16'))
      .toBe('Dernier mail le 16/12 à 10h12 à syndic CABINET X');
    expect(phraseDernierMail(mail('2025-12-30T18:05', ['jean@exemple.test'], 'proprietaire'), { contacts, syndic: null }, '2026-01-02'))
      .toBe('Dernier mail le 30/12/2025 à 18h05 à M. DUPONT Jean (propriétaire)');
    expect(phraseDernierMail(mail('2026-12-16T10:12', []), { contacts, syndic: null }, '2026-12-16')).toBe('Dernier mail le 16/12 à 10h12');
  });
});

describe('la recherche de l’écran', () => {
  const sansMail = ligne(1, { locataires: ['ROUX Anne'] });
  const avecMail = ligne(2, { locataires: ['BLANC Marc'], mails: [mail('2026-12-16T10:12', ['s@exemple.test'], 'syndic')] });
  const lu = { aujourdhui: '2026-12-16', lignes: [sansMail, avecMail], manquantes: [] } as unknown as SuiviVingtLu;
  it('les sous-catégories qui ont un résultat s’ouvrent ; recherche vide : aucune (tout se replie)', () => {
    expect(classerVingtPourcent(lu).manquantes.flatMap((g) => g.lignes.map((l) => l.sortieId)).sort()).toEqual([1, 2]);
    expect(sousCategoriesOuvertesPourRecherche(lu, 'blanc')).toEqual(['manquantes_mail_envoye']);
    expect(sousCategoriesOuvertesPourRecherche(lu, 'roux')).toEqual(['manquantes_sans_demande']);
    expect(sousCategoriesOuvertesPourRecherche(lu, 'rue _test')).toEqual(['manquantes_sans_demande', 'manquantes_mail_envoye']);
    expect(sousCategoriesOuvertesPourRecherche(lu, 'personne')).toEqual([]);
    expect(sousCategoriesOuvertesPourRecherche(lu, '  ')).toEqual([]);
  });
});
