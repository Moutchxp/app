'use client';

import { useState } from 'react';
import type { BrouillonEcran } from '../gestion/Redaction';
import { brouillonMailSyndic, formulePour } from '../../../../lib/gestion/mailSyndic';
import { refusUnLocataireParMail } from '../../../../lib/location/mailVingtPourcent';
import { echeancesDuModele, libelleModeleEntretien, MODELES_ENTRETIEN, modeleParDefaut, suggestionsDuLocataire, texteModeleEntretien,
  type CleModeleEntretien } from '../../../../lib/location/mailEntretien';
import type { LigneEntretien } from '../../../../lib/location/suiviEntretien';
import { brouillonNeufDuSuivi, brouillonReponseDuSuivi, ciblesAvecLeBien, MENTION_ENVOI_NON_AUTORISE, type MailVingt } from './MailVingtPourcent';
import { EchangesLigne } from './EchangesVingt';
import { ModuleMailSuivi } from './SuiviMail';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LA BOÎTE MAIL ANNEXE D'UNE LIGNE (Arno, 01/12/2026, 11h34, lot E2) ══════════════════════════════════════════════════════
 * « exactement comme pour le suivi des 20 % » : le module d'envoi partagé (`ModuleMailSuivi`, celui du 20 %), la conversation de la ligne (`EchangesLigne` :
 * mails envoyés et reçus, « Répondre », lu / non lu), un mail = un destinataire (le locataire de la ligne seul), le bien de la ligne pour seule cible.
 * Chaque mail parti d'ici ouvre une NOUVELLE conversation (brouillon neuf, jamais une réponse) ; ses réponses en héritent à la relève (le rattachement « suite »).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */

/** 🔴 la Location n'écrit pas : « Envoyer un mail » mène à la ligne sur l'écran Gestion › Entretiens, module déplié. */
export const lienMailEntretienGestion = (cle: string): string => `/admin/gestion?ecran=entretiens&entretienMail=${encodeURIComponent(cle)}`;

/** Le brouillon d'un modèle : au seul locataire de la ligne, formule d'appel et signature de nos autres mails, texte du modèle (dates et entretiens). PUR. */
export function brouillonDuModeleEntretien(base: BrouillonEcran, l: LigneEntretien, cle: CleModeleEntretien, aujourdhui: string,
  signature: { texte?: string | null; html?: string | null }): BrouillonEcran {
  const { objet, texte } = texteModeleEntretien(cle, { logement: l.logement ?? `Bien ${l.lotId}`, echeances: echeancesDuModele(cle, l, aujourdhui), aujourdhui });
  const civilites = base.appel?.civilites ?? {};
  const a = [...l.locataire.emails];
  const formule = formulePour(a, civilites);
  const c = brouillonMailSyndic({ objet, surlignage: null, corps: `${formule}\n\n${texte}\n\n\n` }, signature);
  return { ...base, id: null, a, cc: [], cci: [], objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml, surlignageObjet: null,
    appel: { formule, civilites }, entretien: { lotId: l.lotId, locataireId: l.locataire.locataireId, modele: cle } };
}

const marqueDe = (l: LigneEntretien, modele: string | null = null): Pick<BrouillonEcran, 'entretien'> =>
  ({ entretien: { lotId: l.lotId, locataireId: l.locataire.locataireId, modele } });

/** Le bouton « Envoyer un mail » de la ligne et, sous le bloc gris, la conversation puis le module quand il est ouvert. */
export function useMailEntretien(l: LigneEntretien, aujourdhui: string, mail: MailVingt | null | undefined, ouvertInitial: boolean, onRelire?: () => void) {
  const [mailOuvert, setMailOuvert] = useState(ouvertInitial && mail != null);
  const [fermetureMail, setFermetureMail] = useState(0);
  const [reponse, setReponse] = useState<{ b: BrouillonEcran; n: number } | null>(null);
  const [maintenant] = useState(() => new Date());
  const bouton = mail === undefined
    ? <a className="svv-btn svv-btn-outline gst-btn vgp-envoyer-mail" href={lienMailEntretienGestion(l.cle)} data-ent-envoyer-mail={l.cle}
      title="Ouvre cette ligne sur l’écran Gestion › « Entretiens », module d’envoi déplié">Envoyer un mail</a>
    : <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-envoyer-mail" data-ent-envoyer-mail={l.cle} aria-expanded={mailOuvert}
      disabled={mail === null} title={mail === null ? `${MENTION_ENVOI_NON_AUTORISE} (ou mise à jour de la base manquante).` : undefined}
      onClick={() => { if (mailOuvert) setFermetureMail((n) => n + 1); else { setReponse(null); setMailOuvert(true); } }}>Envoyer un mail</button>;
  const suite = <>
    <EchangesLigne l={l} maintenant={maintenant} onLu={onRelire} libelleModele={libelleModeleEntretien}
      onRepondre={mail != null ? (voie, m, filId, corps) => {
        setReponse((r) => ({ b: brouillonReponseDuSuivi(l, mail.contexte, voie, m, filId, corps, marqueDe(l)), n: (r?.n ?? 0) + 1 }));
        setMailOuvert(true);
      } : undefined} />
    {mailOuvert && mail != null && <ModuleMailSuivi key={reponse?.n ?? 0} donnees={{ 'data-ent-mail': l.cle }} mail={mail} fermeture={fermetureMail}
      reponse={reponse?.b ?? null} onFermer={() => { setMailOuvert(false); setFermetureMail(0); setReponse(null); onRelire?.(); }}
      brouillonNeuf={() => brouillonNeufDuSuivi(l, mail.contexte, marqueDe(l))}
      options={MODELES_ENTRETIEN.map((m) => ({ id: m.cle, libelle: m.libelle }))}
      choisirModele={async (cle, base) => ({ modele: cle, brouillons: [brouillonDuModeleEntretien(base, l, cle as CleModeleEntretien, aujourdhui,
        { texte: mail.contexte.signature, html: mail.contexte.signatureHtml })] })}
      aide={() => <span className="loc-muet vgp-aide" data-ent-modele-conseille={modeleParDefaut(l, aujourdhui)}>
        Modèle conseillé : « {libelleModeleEntretien(modeleParDefaut(l, aujourdhui))} ». Le modèle remplace le message en cours ; destinataires et texte restent modifiables.
        Un mail par locataire.</span>}
      refus={(b) => refusUnLocataireParMail([l.locataire.emails], [...b.a, ...b.cc, ...b.cci])}
      lotFiche={l.lotId} verrou={l.logement ?? `Bien ${l.lotId}`}
      filtreSuggestions={(g) => suggestionsDuLocataire(g, l.locataire.emails)}
      normaliser={(nb, x) => ({ ...nb, cibles: ciblesAvecLeBien(nb.cibles, l) as BrouillonEcran['cibles'], interne: false, entretien: x.entretien ?? marqueDe(l).entretien })} />}
  </>;
  return { bouton, suite };
}
