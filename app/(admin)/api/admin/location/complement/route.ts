import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { validerReponse, type ValeurNormalisee } from '../../../../../lib/location/complement/catalogue';
import { completerIdentite, creerDemande, identites, MOTIF_INDISPONIBLE, proprietairesDuLot } from '../../../../../lib/location/complement/demandeRepo';
import { complementDisponible } from '../../../../../lib/location/complement/publicRepo';
import { biensDuProprietaire, selecteurDuLot } from '../../../../../lib/location/complement/selecteurRepo';
import { agoConnuesDuLot, agoConnuesPourAdresse } from '../../../../../lib/location/complement/agoConnuesRepo';
import { emailDeLAuteur } from '../../../../../lib/location/mailPortefeuilleRepo';
import {
  accepterPropose, arreterDemande, classerDemande, complementsDuLot, completerChamp, lireSuivi, modifierChamp, modifierChampsDemandes, modifierRythme, prendreEnCompte, refuserPropose,
  relancerMaintenant, continuerDemande, reprendreRelances, marquerVue, pastilleComplements, trancherEcart } from '../../../../../lib/location/complement/suiviRepo';
import { lirePiece, rangerDeNouveau } from '../../../../../lib/location/complement/piecesRepo';
import { envoyerDecompteALaMain } from '../../../../../lib/location/complement/envoiDecompteRepo';
import { dispositionPiece } from '../../../../../lib/location/plageOctets';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic pour les gestes qui envoient un mail de service : la garde d'idempotence du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE — LA ROUTE INTERNE (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md) ═══════════════════════
 * Droit Location (relu en base) ; l'auteur est celui de la session.
 *   · GET  ?proprietaires=1,2 | ?lot=ID → l'identité des propriétaires (ce qui manque), si la page sécurisée est en service, l'adresse de la copie ;
 *   · POST { action: 'creer', … }       → la demande (un seul destinataire, parmi les propriétaires du bien), le mail et sa copie ;
 *   · POST { action: 'identite', … }    → ce que le collaborateur a rempli dans la modale pour un propriétaire (seulement ce qui est vide).
 *   · GET  ?suivi=1&q=…                  → le suivi « Compléments propriétaires » (compteurs, demandes, champs, historique) ;
 *   · GET  ?selecteur=1&lot=ID           → 🔴 (Arno, 14/12/2026) le sélecteur « Complément propriétaire » d'un bien (propriétaires, manques, demandes ouvertes) ;
 *   · GET  ?biensProprietaire=ID         → 🔴 (Arno, 14/12/2026) l'écran Compléments : les biens actuels d'un propriétaire (adresse, type) ;
 *   · POST { action: 'completer' | 'modifier' | 'accepter' | 'refuser' | 'champs' | 'rythme' | 'arreter' | 'relancer' | 'classer' | 'ecart', demandeId, … } → les gestes du
 *     suivi, chacun journalisé avec son auteur (rien ne s'efface).
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
const id = (brut: unknown): number | null => { const s = String(brut ?? ''); return /^[1-9]\d{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; };
const aujourdhui = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

export async function GET(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  try {
    const u = new URL(request.url);
    if (u.searchParams.get('suivi') === '1') return json({ etat: 'ok', data: await lireSuivi(u.searchParams.get('q')) });
    // 🔴🔴 (Arno, 14/12/2026) une pièce jointe par le propriétaire : la regarder (PDF, JPG, PNG), au droit Location ; lue sur le stockage, jamais en base
    if (u.searchParams.get('piece') !== null) {
      const pieceId = id(u.searchParams.get('piece'));
      const p = pieceId === null ? null : await lirePiece(pieceId);
      if (p === null) return json({ etat: 'inconnu' }, 404);
      return new Response(new Uint8Array(p.octets), { headers: { ...ENTETES, 'Content-Type': p.type, 'Content-Disposition': dispositionPiece(p.type, p.nom), 'Content-Length': String(p.octets.byteLength),
        'X-Content-Type-Options': 'nosniff' } });
    }
    // 🔴 (Arno, 05/12/2026) la pastille du raccourci de l'accueil, et la fiche du bien (valeurs proposées, commentaires du propriétaire)
    // 🔴 (Arno, 05/12/2026) + les NOUVELLES réponses (la pastille rouge)
    if (u.searchParams.get('pastille') === '1') return json({ etat: 'ok', data: await pastilleComplements() });
    // 🔴🔴 (Arno, 14/12/2026) « Complément propriétaire » à tout moment : ce que le sélecteur montre pour UN bien (ses propriétaires, ce qui manque)
    if (u.searchParams.get('selecteur') === '1') {
      const lotSel = id(u.searchParams.get('lot'));
      if (lotSel === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
      const s = await selecteurDuLot(lotSel, await auteurDeLaRequete(request));
      return s === null ? json({ etat: 'refus', motif: 'Bien introuvable.' }, 404) : json({ etat: 'ok', data: s });
    }
    // 🔴 (Arno, 14/12/2026) l'écran Compléments : les biens actuels d'un propriétaire choisi par la recherche
    if (u.searchParams.get('biensProprietaire') !== null) {
      const p = id(u.searchParams.get('biensProprietaire'));
      if (p === null) return json({ etat: 'refus', motif: 'Propriétaire non désigné.' }, 400);
      return json({ etat: 'ok', data: await biensDuProprietaire(p) });
    }
    const fiche = id(u.searchParams.get('fiche'));
    if (fiche !== null) return json({ etat: 'ok', data: await complementsDuLot(fiche) });
    const lot = id(u.searchParams.get('lot'));
    const ids = lot !== null ? await proprietairesDuLot(lot)
      : (u.searchParams.get('proprietaires') ?? '').split(',').map(id).filter((x): x is number => x !== null).slice(0, 12);
    const auteur = await auteurDeLaRequete(request);
    // 🔴🔴 (Arno, 14/12/2026) les AGO connues de la COPROPRIÉTÉ, en tête du bloc AGO de la modale « Il manque des informations » : un bien existant par
    //    lui-même, un bien à créer par son adresse ; une lecture en échec : rien (la modale s'ouvre quand même)
    const adresse = (u.searchParams.get('adresse') ?? '').trim().slice(0, 300);
    const ago = lot !== null ? await agoConnuesDuLot(lot).catch(() => null) : adresse.length >= 5 ? await agoConnuesPourAdresse(adresse).catch(() => null) : null;
    return json({ etat: 'ok', data: { disponible: complementDisponible(), motifIndisponible: complementDisponible() ? null : MOTIF_INDISPONIBLE,
      proprietaires: await identites(ids), copieA: (await emailDeLAuteur(auteur)).email, ago } });
  } catch (e) {
    console.error('[complement] lecture', (e as Error)?.message);
    return json({ etat: 'erreur', message: 'Lecture impossible.' }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  const auteur = await auteurDeLaRequete(request);
  try {
    const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (corps === null) return json({ etat: 'refus', motif: 'Envoi illisible.' }, 400);
    /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC pour les gestes qui ENVOIENT un mail (la demande, « Relancer maintenant », « Redemander », le décompte) :
       « gardée par la même garde d'idempotence que le composeur ». L'écran fabrique la clé à chaque clic et la renvoie telle quelle à chaque tentative
       de sa reprise (le serveur n'a pas répondu) ; ici elle est posée AVANT le geste (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne refait RIEN
       et rend la réponse de la première fois (`deja: true`). Sans clé (un écran d'avant, un geste sans mail) : exactement le geste d'avant. */
    const cleGeste = cleGesteRecue(corps.cleIdempotence);
    const garde = (action: string, faire: () => Promise<Response>): Promise<Response> => routeAvecGesteIdempotent({ cle: cleGeste, action: `complement:${action}`, auteur }, faire);
    if (corps.action === 'creer') {
      const d = (corps.destinataire ?? {}) as Record<string, unknown>;
      return garde('creer', async () => {
        const r = await creerDemande({
          lotId: corps.lotId === null || corps.lotId === undefined ? null : id(corps.lotId),
          destinataire: { id: id(d.id), nom: typeof d.nom === 'string' ? d.nom.slice(0, 200) : null },
          email: typeof corps.email === 'string' ? corps.email.slice(0, 254) : null,
          champs: Array.isArray(corps.champs) ? corps.champs.slice(0, 60) : [],
          rythmeJours: corps.rythmeJours, relancesMax: corps.relancesMax, message: corps.message,
          civilite: typeof corps.civilite === 'string' ? corps.civilite.slice(0, 10) : null,
          // 🔴 (Arno, 14/12/2026) d'où part la demande (fiche du bien, écran Compléments) : notée au journal ; absente, la fin d'une saisie
          origine: corps.origine,
        }, auteur);
        return json(r, r.etat === 'ok' ? 200 : r.etat === 'echec_mail' ? 502 : 409);
      });
    }
    if (corps.action === 'identite') {
      // Par l'identifiant, ou (propriétaires créés dans la même page que le bien) par le nom parmi ceux du bien.
      let proprietaireId = id(corps.proprietaireId);
      const lot = id(corps.lotId);
      if (proprietaireId === null && lot !== null && typeof corps.nom === 'string') {
        const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
        const candidats = (await identites(await proprietairesDuLot(lot))).filter((p) => n(p.nom) === n(corps.nom as string));
        if (candidats.length === 1) proprietaireId = candidats[0]!.id;
      }
      if (proprietaireId === null) return json({ etat: 'refus', motif: 'Propriétaire non désigné.' }, 400);
      const brut = (corps.valeurs ?? {}) as Record<string, unknown>;
      const champs = Object.fromEntries(Object.entries(brut).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v as string]));
      const v = validerReponse(['prenom', 'adresseResidence', 'telephone', 'email'], champs, aujourdhui());
      if (!v.ok) return json({ etat: 'refus', motif: v.raison === 'champ' ? 'Champ inconnu.' : Object.values(v.erreurs).join(' ') || 'Valeur refusée.' }, 400);
      const val = v.valeurs as Record<string, ValeurNormalisee>;
      const r = await completerIdentite(proprietaireId, {
        ...(typeof val.prenom === 'string' ? { prenom: val.prenom } : {}),
        ...(typeof val.adresseResidence === 'object' ? { adresseResidence: val.adresseResidence } : {}),
        ...(typeof val.telephone === 'string' ? { telephone: val.telephone } : {}),
        ...(typeof val.email === 'string' ? { email: val.email } : {}),
      }, auteur);
      return json({ etat: 'ok', data: r });
    }
    const demandeId = id(corps.demandeId);
    // 🔴 (14/12/2026) 64 caractères : la limite des clés en base (CE QU'IL Y AVAIT : 40 — une clé d'entretien au nom long se coupait)
    const cle = typeof corps.cle === 'string' ? corps.cle.slice(0, 64) : '';
    const gestes: Record<string, () => Promise<{ etat: 'ok'; data?: unknown } | { etat: 'refus'; motif: string }>> = {
      completer: () => completerChamp(demandeId!, cle, Object.fromEntries(Object.entries((corps.valeurs ?? {}) as Record<string, unknown>)
        .filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.slice(0, 60), (v as string).slice(0, 300)])), auteur),
      // 🔴🔴 (Arno, 05/12/2026) « Modifier » une information déjà renseignée (par l'agence, ou par le propriétaire après l'avertissement)
      modifier: () => modifierChamp(demandeId!, cle, Object.fromEntries(Object.entries((corps.valeurs ?? {}) as Record<string, unknown>)
        .filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.slice(0, 60), (v as string).slice(0, 300)])), auteur),
      accepter: () => accepterPropose(demandeId!, cle, auteur),
      refuser: () => refuserPropose(demandeId!, cle, auteur),
      champs: () => modifierChampsDemandes(demandeId!, Array.isArray(corps.champs) ? corps.champs.slice(0, 60) : [], auteur),
      rythme: () => modifierRythme(demandeId!, corps.rythmeJours, corps.relancesMax, corps.actives, auteur),
      arreter: () => arreterDemande(demandeId!, auteur),
      relancer: () => relancerMaintenant(demandeId!, auteur),
      classer: () => classerDemande(demandeId!, corps.motif, auteur),
      'pris-en-compte': () => prendreEnCompte(demandeId!, cle === '' ? null : cle, auteur),
      // 🔴🔴 (Arno, 05/12/2026) UN SEUL GESTE : « Valider » (une valeur) / « Tout valider » (sans clé) ; « Refuser »
      valider: () => prendreEnCompte(demandeId!, cle === '' ? null : cle, auteur),
      // 🔴🔴 (Arno, 15/12/2026) une date d'AGO modifiée par le propriétaire : « Confirmer la nouvelle date » ou « Ignorer »
      ecart: () => trancherEcart(demandeId!, cle, corps.decision, auteur),
      // 🔴🔴 (Arno, 15/12/2026) « Envoyer le décompte aux destinataires » (sans `email` : chaque destinataire réglé qui ne l'a pas encore reçu) ;
      //    « Renvoyer à <nom> » (`email` : lui seul)
      envoi_decompte: () => envoyerDecompteALaMain(demandeId!, auteur, typeof corps.email === 'string' && corps.email.trim() !== '' ? corps.email.trim().slice(0, 254) : null),
      // 🔴 (Arno, 14/12/2026) le maximum atteint : un nouveau cycle (rythme et nombre choisis dans la fenêtre)
      reprendre: () => reprendreRelances(demandeId!, auteur, { nouveauCycle: corps.nouveauCycle, rythmeJours: corps.rythmeJours, relancesMax: corps.relancesMax }),
      vu: () => marquerVue(demandeId!, auteur),
      // 🔴 (Arno, 14/12/2026) « Ranger de nouveau » : les pièces des informations déjà validées dont le rangement a échoué (ou n'a pas eu lieu)
      ranger: () => rangerDeNouveau(demandeId!, auteur),
      continuer: () => continuerDemande(demandeId!, { champs: Array.isArray(corps.champs) ? corps.champs.slice(0, 60) : [], rythmeJours: corps.rythmeJours,
        relancesMax: corps.relancesMax, message: corps.message }, auteur),
    };
    const geste = typeof corps.action === 'string' && Object.hasOwn(gestes, corps.action) ? gestes[corps.action] : undefined;
    if (geste !== undefined) {
      if (demandeId === null) return json({ etat: 'refus', motif: 'Demande non désignée.' }, 400);
      return garde(corps.action as string, async () => {
        const r = await geste();
        return json(r, r.etat === 'ok' ? 200 : 409);
      });
    }
    return json({ etat: 'refus', motif: 'Action inconnue.' }, 400);
  } catch (e) {
    console.error('[complement] écriture', (e as Error)?.message);
    return json({ etat: 'erreur', message: 'Le serveur a rencontré une erreur : rien n’est envoyé.' }, 503);
  }
}
