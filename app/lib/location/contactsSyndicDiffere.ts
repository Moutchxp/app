import type { GestionnaireSyndic } from '../gestion/copropriete';
import type { ContactSaisi, FicheSyndic } from '../gestion/syndics';
import { contactRepond } from '../gestion/rechercheContactSyndic';
import { contactsPourDoublonDeLaFiche, doublonsEmail, type ContactPourDoublon, type DoublonEmail } from '../gestion/doublonEmailSyndic';
import type { NouveauContactSyndic } from './syndicLocation';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 16h16, point 1) LES CONTACTS DU SYNDIC D'UN BIEN, GARDÉS POUR L'ENREGISTREMENT ═══════════════════════════════════════════════
 * « si on crée / rattache un syndic à une copropriété qui n'en avait pas, là on doit sélectionner ou créer les contacts à affecter à cette copropriété » ;
 * « si le bien n'est pas encore relié à une copropriété existante, garder le choix pour l'enregistrement et l'appliquer à la copropriété ». Le bloc
 * « Contact(s) syndic rattaché(s) à cette copropriété » (même composant que la fiche) travaille alors sur la SAISIE du bien : rattacher = désigner un contact
 * de l'annuaire du syndic (`contactsIds`), créer = un contact nouveau (`nouveauxContacts`, sa saisie entière), le « − » le retire du choix. Le contrôle
 * de doublon d'e-mail (13322138) se fait sur l'annuaire du syndic, comme au serveur. À l'enregistrement du bien, `rattacherSyndicAuBien` affecte chacun à
 * la COPROPRIÉTÉ (`affecterContact`, `creerContactSyndic`). PUR.
 */
export interface ChoixContacts { contactsIds: number[]; nouveauxContacts: NouveauContactSyndic[];
  /** 🔴 (Arno, 29/11/2026, 18h20) créés dans le formulaire unique, PAS encore validés : dans la liste (cochés par l'écran), affectés à « Valider la
   *  sélection » (passent alors dans `nouveauxContacts`) ; jamais envoyés au serveur tant qu'ils attendent */
  enAttente?: NouveauContactSyndic[] }
/** l'identifiant d'écran d'un contact en attente : -(1000 + rang) (ceux des nouveaux choisis : -(rang + 1)) */
export const idEnAttente = (rang: number): number => -(1000 + rang);

/** Un contact de l'annuaire du syndic, à la forme du bloc. PUR. */
export const gestionnaireDeFiche = (c: FicheSyndic['contacts'][number]): GestionnaireSyndic => ({ id: c.id, civilite: c.civilite ?? null, prenom: c.prenom, nom: c.nom,
  titre: c.titre, coordonnees: c.coordonnees.map((k) => ({ sorte: k.sorte, libelle: k.libelle, valeur: k.valeur })) });

/** Un contact NOUVEAU (pas encore en base) : un identifiant négatif d'écran, -(rang + 1). PUR. */
export function gestionnaireDuNouveau(n: NouveauContactSyndic, rang: number): GestionnaireSyndic {
  const s = (n.saisie ?? null) as ContactSaisi | null;
  const coord = s !== null ? s.coordonnees.filter((k) => k.valeur.trim() !== '').map((k) => ({ sorte: k.sorte, libelle: k.libelle || null, valeur: k.valeur }))
    : [...(n.telephone ? [{ sorte: 'telephone' as const, libelle: null, valeur: n.telephone }] : []), ...(n.email ? [{ sorte: 'email' as const, libelle: null, valeur: n.email }] : [])];
  return { id: -(rang + 1), civilite: s?.civilite ?? n.civilite ?? null, prenom: (s?.prenom ?? n.prenom) || null, nom: (s?.nom ?? n.nom) || null, titre: (s?.titre ?? n.fonction) || null, coordonnees: coord };
}

/** Les contacts affichés : ceux de l'annuaire désignés, puis les nouveaux. PUR. */
export const gestionnairesChoisis = (fiche: Pick<FicheSyndic, 'contacts'> | null, c: ChoixContacts): GestionnaireSyndic[] => [
  ...(fiche?.contacts ?? []).filter((x) => c.contactsIds.includes(x.id)).map(gestionnaireDeFiche),
  ...c.nouveauxContacts.map(gestionnaireDuNouveau),
];

/** La recherche dans l'annuaire du syndic (les règles de la fiche copropriété : `contactRepond`), 40 au plus ; « déjà rattaché » = déjà désigné. PUR. */
export function rechercheDifferee(fiche: Pick<FicheSyndic, 'contacts'> | null, syndic: { id: number; nom: string }, c: ChoixContacts, q: string, tous = false) {
  // (18h20) la liste COMPLÈTE : l'annuaire du syndic, les nouveaux déjà choisis pour le bien (cochés), puis les créés en attente
  const trouves = [...(fiche?.contacts ?? []).map(gestionnaireDeFiche), ...c.nouveauxContacts.map(gestionnaireDuNouveau), ...attenteAffichee(c)].filter((g) => contactRepond(g, q));
  return { etat: 'ok' as const, syndic, total: trouves.length, contacts: (tous ? trouves : trouves.slice(0, 40)).map((g) => ({ ...g, rattache: c.contactsIds.includes(g.id) || (g.id < 0 && g.id > idEnAttente(0)) })) };
}

const attenteAffichee = (c: ChoixContacts): GestionnaireSyndic[] => (c.enAttente ?? []).map((n, i) => ({ ...gestionnaireDuNouveau(n, 0), id: idEnAttente(i) }));

/**
 * 🔴 (décision d'Arno, 29/11/2026) le contrôle de doublon d'e-mail d'une nouvelle création compte AUSSI les contacts créés dans cette saisie et pas encore
 * enregistrés : les créés en attente et les nouveaux déjà choisis pour le bien (« Utiliser ce contact existant » les désigne par leur identifiant d'écran). PUR.
 */
export function contactsPourDoublonDeLaSaisie(fiche: Pick<FicheSyndic, 'contacts' | 'coproprietes'>, c: ChoixContacts): ContactPourDoublon[] {
  const saisis = [...c.nouveauxContacts.map(gestionnaireDuNouveau), ...attenteAffichee(c)].map((g): ContactPourDoublon => ({ id: g.id, cle: `id:${g.id}`,
    civilite: g.civilite ?? null, prenom: g.prenom, nom: g.nom, titre: g.titre, coordonnees: g.coordonnees.map((k) => ({ sorte: k.sorte, valeur: k.valeur })), coproprietes: [] }));
  return [...contactsPourDoublonDeLaFiche({ contacts: fiche.contacts, coproprietes: fiche.coproprietes }), ...saisis];
}

/** Un geste du bloc, sur la saisie du bien : la réponse au bloc (comme la route de la fiche) et les choix qui en résultent. PUR. */
export function gesteDiffere(fiche: Pick<FicheSyndic, 'contacts' | 'coproprietes'> | null, syndicNom: string, c: ChoixContacts, corps: Record<string, unknown>):
  { reponse: { etat: string; motif?: string; gestionnaires?: GestionnaireSyndic[]; syndic?: string; doublons?: DoublonEmail[]; cree?: number }; choix: ChoixContacts } {
  const ok = (choix: ChoixContacts) => ({ reponse: { etat: 'ok', gestionnaires: gestionnairesChoisis(fiche, choix) }, choix });
  if (corps.action === 'rattacher-contacts-syndic') {
    const brut = Array.isArray(corps.contactIds) ? corps.contactIds : [];
    const ids = brut.filter((x): x is number => Number.isSafeInteger(x) && (fiche?.contacts ?? []).some((y) => y.id === x));
    // (18h20) les contacts en attente validés : ils rejoignent les nouveaux choisis (créés et affectés à l'enregistrement du bien)
    const attente = c.enAttente ?? [];
    const valides = attente.filter((_, i) => brut.includes(idEnAttente(i)));
    return ok({ ...c, contactsIds: [...new Set([...c.contactsIds, ...ids])], nouveauxContacts: [...c.nouveauxContacts, ...valides],
      ...(c.enAttente !== undefined ? { enAttente: attente.filter((_, i) => !brut.includes(idEnAttente(i))) } : {}) });
  }
  if (corps.action === 'detacher-contact-syndic') {
    const id = Number(corps.contactId);
    return ok(id < 0 ? { ...c, nouveauxContacts: c.nouveauxContacts.filter((_, i) => -(i + 1) !== id) } : { ...c, contactsIds: c.contactsIds.filter((x) => x !== id) });
  }
  if (corps.action === 'creer-contact-syndic') {
    const s = corps.contact as ContactSaisi;
    const d = fiche === null ? [] : doublonsEmail(s, contactsPourDoublonDeLaSaisie(fiche, c), [], s.doublonsEmailAcceptes ?? []);
    if (d.length > 0) return { reponse: { etat: 'doublon_email', syndic: syndicNom, doublons: d, motif: 'Cette adresse e-mail est déjà utilisée par un contact de ce syndic.' }, choix: c };
    const nouveau: NouveauContactSyndic = { civilite: s.civilite ?? null, prenom: s.prenom, nom: s.nom, fonction: s.titre,
      telephone: s.coordonnees.find((k) => k.sorte === 'telephone' && k.valeur !== '')?.valeur ?? '', email: s.coordonnees.find((k) => k.sorte === 'email' && k.valeur.trim() !== '')?.valeur ?? '', saisie: s };
    // (18h20) le formulaire unique (`rattacher: false`) : en attente, rendu à l'écran par son identifiant (`cree`) ; sinon : choisi tout de suite
    if (corps.rattacher === false) {
      const enAttente = [...(c.enAttente ?? []), nouveau];
      return { reponse: { etat: 'ok', gestionnaires: gestionnairesChoisis(fiche, c), cree: idEnAttente(enAttente.length - 1) }, choix: { ...c, enAttente } };
    }
    return ok({ ...c, nouveauxContacts: [...c.nouveauxContacts, nouveau] });
  }
  return { reponse: { etat: 'refus', motif: 'Geste inconnu.' }, choix: c };
}
