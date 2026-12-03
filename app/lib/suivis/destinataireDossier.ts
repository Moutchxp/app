import type { EcheanceEntretien, LigneEntretien } from '../location/suiviEntretien';
import type { MailVingtEnvoye } from '../location/vingtPourcent';

/**
 * ══ 🔴🔴 UN SUJET = UN SEUL DESTINATAIRE (règle d'Arno, 04/12/2026) — les ENVOIS AUTOMATIQUES des Entretiens. PUR. ══════════════════════════════════════
 * « Il ne doit plus y avoir deux pistes parallèles (Locataire / Propriétaire) qui relancent le même sujet. » Au moment de CHAQUE envoi automatique (premier
 * mail, relance), pour chaque échéance (un entretien × une date anniversaire) :
 *   · LOCATAIRE si un locataire occupe le logement À LA DATE ANNIVERSAIRE (en place, sans départ prévu — préavis, sortie validée — avant cette date) : les
 *     locataires qui restent la reçoivent ; un colocataire qui part avant la date ne la reçoit plus ;
 *   · SINON (bien vacant, ou tous les locataires partis avant la date) : le PROPRIÉTAIRE (chaque propriétaire en fiche avec une adresse), avec la version
 *     « propriétaire » du modèle ;
 *   · la situation change en cours de chaîne (un préavis arrive) : la suite part à l'autre destinataire À PARTIR DE L'ÉTAPE SUIVANTE — les mails déjà partis à
 *     l'autre destinataire comptent pour la chaîne (`mailsAutreDestinataire`), rien ne recommence, rien n'est doublé ;
 *   · JAMAIS une même échéance à la fois sur une ligne « locataire » et une ligne « propriétaire » : le moteur ne peut pas relancer les deux ;
 *   · le MOTIF du choix accompagne la ligne (`motifDestinataire`) : il est noté au journal des envois.
 * Les mails écrits à la main (fenêtre d'écriture) ne passent pas par ici. L'écran du suivi non plus : ses lignes restent celles de la base.
 */
export interface LigneDestinee extends LigneEntretien {
  /** pourquoi ce destinataire : « locataire en place à la date anniversaire (15/03/2027) », « préavis : … », « bien vacant à la date anniversaire » */
  motifDestinataire?: string;
  /** les mails partis à l'AUTRE destinataire du même bien (ils font avancer la chaîne ; ils ne comptent pas dans le plafond de celui-ci) */
  mailsAutreDestinataire?: MailVingtEnvoye[];
}
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const estLocataire = (l: LigneEntretien): boolean => l.pour !== 'proprietaire';
/** Le départ prévu d'un locataire (AAAA-MM-JJ), ou `null` : il reste. */
export type Departs = ReadonlyMap<number, string>;
/** Un locataire occupe-t-il encore le logement à la date anniversaire `date` ? (parti le jour même ou après : il l'occupe encore ce jour-là) PUR. */
export const presentA = (l: LigneEntretien, departs: Departs, date: string): boolean => { const d = departs.get(l.locataire.occupationId); return d === undefined || d >= date; };

/**
 * LES LIGNES DES ENVOIS AUTOMATIQUES : les lignes du suivi, chaque échéance placée sur UN SEUL destinataire selon l'occupation à SA date anniversaire. Les
 * lignes sans échéance qui leur revienne disparaissent (rien à envoyer) ; les lignes « propriétaire » nées d'un départ sont fabriquées comme celles d'un bien
 * vacant (la clé « lot-p<id> », `locataire` porte le propriétaire). PUR.
 */
export function lignesParDestinataire(lignes: readonly LigneEntretien[], departs: Departs): LigneDestinee[] {
  const parLot = new Map<number, LigneEntretien[]>();
  for (const l of lignes) parLot.set(l.lotId, [...(parLot.get(l.lotId) ?? []), l]);
  const out: LigneDestinee[] = [];
  for (const [lot, du] of parLot) {
    const locataires = du.filter((l) => estLocataire(l) && l.sansDestinataire !== true);
    const proprios = du.filter((l) => !estLocataire(l));
    const mailsDe = (ls: readonly LigneEntretien[]): MailVingtEnvoye[] => {
      const vus = new Set<string>(); const m: MailVingtEnvoye[] = [];
      for (const l of ls) for (const x of l.mails ?? []) { const k = `${x.le}|${x.modele ?? ''}`; if (!vus.has(k)) { vus.add(k); m.push(x); } }
      return m;
    };
    if (locataires.length === 0) {
      // bien vacant : les lignes « propriétaire » de la base, telles quelles
      for (const l of proprios) out.push({ ...l, motifDestinataire: 'bien vacant à la date anniversaire' });
      continue;
    }
    // les échéances du bien (les mêmes sur chaque ligne de locataire), réparties une à une
    const echeances = locataires[0].echeances;
    const versLocataire = new Map<string, EcheanceEntretien[]>(); // cle de ligne → ses échéances
    const versProprio: EcheanceEntretien[] = [];
    for (const e of echeances) {
      const date = e.dateAnniversaire;
      const restants = date === null ? locataires : locataires.filter((l) => presentA(l, departs, date));
      if (restants.length > 0) for (const l of restants) versLocataire.set(l.cle, [...(versLocataire.get(l.cle) ?? []), e]);
      else versProprio.push(e);
    }
    const premiere = (es: readonly EcheanceEntretien[]): string | null => es.map((e) => e.dateAnniversaire).filter((d): d is string => d !== null).sort()[0] ?? null;
    for (const l of locataires) {
      const es = versLocataire.get(l.cle) ?? [];
      if (es.length === 0) continue;
      const d = premiere(es); const depart = departs.get(l.locataire.occupationId);
      out.push({ ...l, echeances: es, mailsAutreDestinataire: [],
        motifDestinataire: `locataire en place à la date anniversaire${d !== null ? ` (${fr(d)})` : ''}${depart !== undefined ? ` — départ prévu le ${fr(depart)}` : ''}` });
    }
    if (versProprio.length > 0) {
      const modele = locataires[0];
      const d = premiere(versProprio);
      const departsDuLot = locataires.map((l) => departs.get(l.locataire.occupationId)).filter((x): x is string => x !== undefined).sort();
      const motif = `préavis : départ du locataire le ${departsDuLot.length > 0 ? fr(departsDuLot[departsDuLot.length - 1]) : '—'}, avant la date anniversaire${d !== null ? ` (${fr(d)})` : ''}`;
      for (const p of modele.proprietaires ?? []) {
        if (p.emails.length === 0) continue;
        out.push({ ...modele, cle: `${lot}-p${p.id}`, pour: 'proprietaire', locataire: { locataireId: p.id, occupationId: 0, nom: p.nom, emails: [...p.emails], entree: null },
          colocataires: [], echeances: versProprio, mails: [], mailsAutreDestinataire: mailsDe(locataires), motifDestinataire: motif });
      }
    }
  }
  return out;
}

/** Les départs prévus : l'occupation → la date. PUR (la lecture est dans `destinataireDossierRepo`). */
export const departsDepuis = (rows: readonly { occupation: number; depart: string }[]): Departs => {
  const m = new Map<number, string>();
  for (const r of rows) { const d = m.get(r.occupation); if (d === undefined || r.depart < d) m.set(r.occupation, r.depart); }
  return m;
};
