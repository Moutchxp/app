import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  messageDetachement, motApresAnnulation, motApresDetachement, porteeInterneADemander,
  MOTIF_DETACHE_PAR_INTERNE, MOTIF_REMIS_APRES_ANNULATION, SECONDES_ANNULER, type BienDetache,
} from './interneDetache';
import { mailsCouvertsParLeChoix } from './interneDuMail';

/**
 * ══ 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 2 — MARQUER « INTERNE » DÉTACHE LES BIENS ═════════════
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * DÉCISION D'ARNO (04/10/2026) : « Règle symétrique de `leverInterneApresRattachement` : marquer Interne DÉTACHE les
 * biens de ce mail, selon la fenêtre choisie (Ce mail uniquement / Ce mail et la conversation à venir / Toute la
 * conversation), par la porte existante (statut 'retire'), tracé. — AVANT d'appliquer, un message clair : “Marquer
 * interne détachera : <liste des biens>” avec Confirmer / Annuler. Après : “Annuler” pendant quelques secondes, qui
 * remet exactement les rattachements d'avant. — Si aucun bien n'est rattaché : comportement actuel inchangé, sans
 * message. »
 *
 * ═══ ⚠️ CE QUE J'AI TROUVÉ EN CHERCHANT LA SYMÉTRIE, ET QU'IL FAUT DIRE ══════════════════════════════════════════
 *
 * `leverInterneApresRattachement` existe, est documentée comme l'arbitrage du conflit… et **n'a JAMAIS eu
 * d'appelant** (vérifié sur tout le dépôt et depuis son commit d'origine, 68f8a254). Ce point est donc le PREMIER
 * des deux sens à exister réellement, et non le second. L'autre sens reste à trancher par Arno : le câbler
 * RETIRERAIT une marque posée à la main lors d'un autre geste humain.
 *
 * ⚠️ CE FICHIER EST PUR : il éprouve les MOTS, la DÉCOUPE des fenêtres, et la FORME du code qui agit. Le
 * détachement réel est éprouvé à l'écran, sur un mail « _TEST » remis dans son état.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

const bien = (lienId: number, libelle: string): BienDetache => ({ lienId, libelle });

describe('🔴🔴 ① le message de confirmation, mot pour mot', () => {
  /**
   * 🔴🔴 LA LISTE EST NOMMÉE, JAMAIS COMPTÉE. « détachera 3 biens » n'apprend rien : on ne peut pas décider sans
   * savoir LESQUELS. C'est tout l'objet de la confirmation — et c'est aussi ce qui autorise ce geste à toucher un
   * lien posé à la main, la même raison que « Toute la conversation ».
   */
  /* LOT HISTORIQUE-SORTIE-PAR-BIEN-ET-SIX-BOUTONS — CE QU'IL DISAIT AVANT : « Marquer interne détachera : 19 Rue
     Diderot, Issy-les-Moulineaux — lot 478 ». « Interne » sort désormais le mail du suivi de chaque bien (restaurable),
     et pose la question des six gestes, mot pour mot (décision d'Arno). */
  it('🔴🔴 « Sortir ce mail du suivi de <adresse> ? Il restera dans les autres historiques et pourra être restauré. »', () => {
    expect(messageDetachement([bien(1, '19 Rue Diderot, Issy-les-Moulineaux — lot 478')]))
      .toBe('Sortir ce mail du suivi de 19 Rue Diderot, Issy-les-Moulineaux ? Il restera dans les autres historiques et pourra être restauré.');
  });

  /** 🔴 UN MAIL MULTI-BIENS LES NOMME TOUS, séparés par des virgules — cas d'Arno. */
  it('🔴 plusieurs biens, tous nommés', () => {
    expect(messageDetachement([bien(1, '1 rue A — lot 478'), bien(2, '2 rue B — lot 479'), bien(3, '3 rue C — lot 480')]))
      .toBe('Sortir ce mail du suivi de 1 rue A, de 2 rue B, de 3 rue C ? Il restera dans les autres historiques et pourra être restauré.');
  });

  /**
   * 🔴🔴 AUCUN MESSAGE QUAND IL N'Y A RIEN À DÉTACHER — seconde phrase d'Arno, et c'est le cas le plus fréquent.
   * Une boîte de confirmation vide serait un geste de plus pour rien.
   */
  it('🔴🔴 aucun bien ⇒ `null`, donc aucun message', () => {
    expect(messageDetachement([])).toBeNull();
  });
});

describe('🔴 ② les comptes rendus, après le geste et après l’annulation', () => {
  it('🔴 le compte rendu dit le nombre, au singulier comme au pluriel', () => {
    expect(motApresDetachement(0)).toBe('Mail marqué « interne ».');
    // LOT HISTORIQUE-SORTIE-PAR-BIEN — CE QU'IL DISAIT AVANT : « · 1 bien détaché. » / « · 3 biens détachés. »
    expect(motApresDetachement(1)).toBe('Mail marqué « interne » · sorti du suivi de 1 bien (restaurable).');
    expect(motApresDetachement(3)).toBe('Mail marqué « interne » · sorti du suivi de 3 biens (restaurable).');
  });

  it('🔴 l’annulation aussi', () => {
    expect(motApresAnnulation(0)).toBe('Marque « interne » retirée.');
    expect(motApresAnnulation(2)).toBe('Marque « interne » retirée · 2 biens remis.');
  });

  /** ⚠️ « QUELQUES SECONDES », dit Arno. Douze : assez pour lire le compte rendu et se raviser, pas assez pour
      que l'« Annuler » devienne un meuble. */
  it('⚠️ l’« Annuler » ne reste offert que quelques secondes', () => {
    expect(SECONDES_ANNULER).toBeGreaterThanOrEqual(5);
    expect(SECONDES_ANNULER).toBeLessThanOrEqual(30);
  });
});

describe('🔴🔴 ③ les trois fenêtres d’Arno découpent le geste', () => {
  /**
   * 🔴🔴 LA DÉCOUPE N'EST PAS RÉÉCRITE POUR CE POINT : c'est `mailsCouvertsParLeChoix`, le module pur qui porte
   * déjà les trois fenêtres du marquage « interne ». En écrire une seconde aurait donné deux portées pour un
   * même mot à l'écran.
   *
   * ⚠️ L'ORDRE DE `mails` EST CHRONOLOGIQUE, du plus ancien au plus récent — jamais celui de l'affichage. « Ce
   * mail et la conversation à venir » veut dire « à venir DANS LE TEMPS », et l'écran peut très bien montrer le
   * plus récent en haut.
   */
  const MAILS = [10, 20, 30, 40, 50];

  it('🔴🔴 « Ce mail uniquement » ⇒ ce mail, et lui seul', () => {
    expect(mailsCouvertsParLeChoix(MAILS, 30, 'mail')).toEqual([30]);
  });

  it('🔴🔴 « Ce mail et la conversation à venir » ⇒ de lui jusqu’au dernier', () => {
    expect(mailsCouvertsParLeChoix(MAILS, 30, 'suite')).toEqual([30, 40, 50]);
  });

  it('🔴🔴 « Toute la conversation » ⇒ tous, passés compris', () => {
    expect(mailsCouvertsParLeChoix(MAILS, 30, 'conversation')).toEqual(MAILS);
  });

  /**
   * ⚠️ UN MAIL ABSENT DE LA LISTE NE COUVRE RIEN : on ne devine pas une position. Mieux vaut un geste qui ne
   * porte sur rien — et qui le dit — qu'un geste qui porte sur toute la conversation par accident.
   */
  it('⚠️ un mail inconnu de la liste ne détache rien', () => {
    expect(mailsCouvertsParLeChoix(MAILS, 99, 'mail')).toEqual([]);
    expect(mailsCouvertsParLeChoix(MAILS, 99, 'suite')).toEqual([]);
  });

  /** 🔴 ET LA ROUTE EMPLOIE BIEN CETTE DÉCOUPE pour choisir les mails à détacher. */
  it('🔴 la route détache les mails que la fenêtre couvre, et pas d’autres', () => {
    const r = readFileSync('app/(admin)/api/admin/gestion/interne/route-logique.ts', 'utf8');
    expect(r).toContain('const couverts = await mailsDuGeste(corps);');
    expect(r).toContain('const detaches = await detacherBiensApresInterne(couverts, auteur);');
    /* 🔴 ET L'APERÇU DE LA CONFIRMATION PORTE SUR LA MÊME DÉCOUPE : une confirmation qui nommerait d'autres biens
       que ceux qui partiront serait pire que pas de confirmation. */
    expect(r).toContain("if (url.searchParams.get('detacherait') === '1')");
    expect(r).toContain('biens: await biensADetacher(couverts)');
  });
});

describe('🔴🔴 ④ par la porte existante, et traçé', () => {
  const REPO = readFileSync('app/lib/gestion/interneRepo.ts', 'utf8');

  /**
   * 🔴🔴 `changerStatut`, ET RIEN D'AUTRE. C'est la porte du lot RATTACHEMENT-1, celle de l'écran, avec son
   * journal, son auteur et son motif. Un `UPDATE` écrit ici aurait contourné le journal — et un retrait sans
   * trace n'est pas réversible.
   */
  it('🔴🔴 aucun UPDATE écrit à la main : tout passe par `changerStatut`', () => {
    const code = REPO.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n')
      .filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    const detache = code.slice(code.indexOf('export async function detacherBiensApresInterne'));
    const bloc = detache.slice(0, detache.indexOf('\n}'));
    expect(bloc).toContain('changerStatut({');
    expect(bloc).toContain("statut: 'retire'");
    expect(bloc).toContain('motif: MOTIF_DETACHE_PAR_INTERNE');
    expect(bloc).not.toContain('UPDATE ');
  });

  /**
   * 🔴🔴 LE MOTIF EST CE QUI REND L'« ANNULER » SÛR. On ne remet que ce que CE geste-là avait retiré : un lien
   * retiré par le suivi d'une conversation, ou à la main, n'a pas à ressusciter parce qu'on annule un marquage
   * « interne ». Sans ce garde, un « Annuler » cliqué un peu tard aurait remis n'importe quoi.
   */
  it('🔴🔴 « Annuler » ne remet que les liens portant CE motif', () => {
    expect(MOTIF_DETACHE_PAR_INTERNE).toBe('détaché en marquant le mail « interne »');
    // LOT HISTORIQUE-SORTIE-PAR-BIEN — CE QU'IL DISAIT AVANT : « statut = 'retire' ». « Interne » sort désormais le mail du
    //   suivi (statut « sorti ») ; « Annuler » relit les deux, celui d'avant compris.
    expect(REPO).toContain("WHERE id = ANY($1::bigint[]) AND statut IN ('retire', 'sorti') AND coalesce(statut_motif, '') = $2");
    expect(REPO).toContain('[ids, MOTIF_DETACHE_PAR_INTERNE]');
    expect(REPO).toContain('motif: MOTIF_REMIS_APRES_ANNULATION');
    expect(MOTIF_REMIS_APRES_ANNULATION).toContain('remis');
  });

  /**
   * 🔴 LE MOTIF EST DISTINCT DE CELUI DE LA PROJECTION D'UNE FENÊTRE, et il doit le rester : les deux ne se
   * défont pas de la même façon, et confondre leurs traces rendrait l'« Annuler » incapable de savoir ce qu'il a
   * le droit de remettre.
   */
  it('🔴 il ne se confond pas avec le retrait par le suivi d’une conversation', () => {
    const periode = readFileSync('app/lib/gestion/periodeRepo.ts', 'utf8');
    expect(periode).toContain("MOTIF_RETIRE_PAR_SUIVI = 'retiré par le suivi de la conversation'");
    expect(MOTIF_DETACHE_PAR_INTERNE).not.toBe('retiré par le suivi de la conversation');
  });

  /**
   * 🔴 LA RÈGLE DU LIEN DE BIEN VIENT DU FRAGMENT UNIQUE (`sqlLiensDuBien`, lot précédent) : on ne redit pas ici
   * ce qu'est un bien rattaché. Les propositions ne sont pas détachées — elles ne sont pas des rattachements.
   */
  it('🔴 la lecture des biens à détacher lit le fragment unique', () => {
    expect(REPO).toContain("AND ${sqlLiensDuBien('r')}");
  });

  /**
   * ══ 🔴🔴 « EXACTEMENT LES RATTACHEMENTS D'AVANT » — Y COMPRIS LES INTERVENTIONS ════════════════════════════
   *
   * ⚠️ DÉFAUT TROUVÉ PAR LA PHOTOGRAPHIE D'EMPREINTES, PAS PAR UN RAISONNEMENT. Après l'essai à l'écran sur le
   * mail « _TEST », la comparaison mail par mail montrait encore `interventions[longueur]` différent : retirer un
   * bien déclenche `retirerInterventionsSansBien` (migration 293 — une intervention ne survit pas au départ de
   * son bien), et mon « Annuler » remettait les biens SANS remettre les interventions. La promesse d'Arno était
   * donc fausse de deux lignes, et rien dans les tests ne l'aurait dit.
   *
   * 🔴 APRÈS LES BIENS, ET JAMAIS AVANT : la base refuse une intervention sans lien vivant vers un bien sur le
   * même mail. L'ordre n'est pas un style, c'est la contrainte de la migration 293.
   *
   * 🔴 ET SEULEMENT CELLES QUE LA CASCADE A RETIRÉES, reconnues à leur motif : une intervention retirée à la main
   * n'a pas à ressusciter ici.
   */
  it('🔴🔴 « Annuler » remet aussi les interventions que la cascade avait emportées', () => {
    expect(REPO).toContain('WHERE message_id = $1 AND regle = $2 AND statut = \'retire\'');
    expect(REPO).toContain('[m, REGLE_INTERVENTION, MOTIF_INTERVENTION_SANS_BIEN]');
    /* 🔴 L'ORDRE : la boucle des interventions vient APRÈS celle des biens. */
    const iBiens = REPO.indexOf("statut: 'confirme', auteur, motif: MOTIF_REMIS_APRES_ANNULATION");
    const iInter = REPO.indexOf('REGLE_INTERVENTION, MOTIF_INTERVENTION_SANS_BIEN');
    expect(iBiens).toBeGreaterThan(0);
    expect(iInter).toBeGreaterThan(iBiens);
  });

  /** ⚠️ UN ÉCHEC NE FAIT PAS ÉCHOUER LE MARQUAGE : la marque est posée, l'écran est juste de toute façon. */
  it('⚠️ le détachement avale ses erreurs et rend ce qu’il a pu faire', () => {
    expect(REPO).toContain("console.error('[gestion/interne] détachement après marquage impossible', e)");
    expect(REPO).toContain("console.error('[gestion/interne] remise après annulation impossible', e)");
  });
});

describe('🔴🔴 ⑤ l’écran : demander avant, offrir la sortie après', () => {
  const ENC = readFileSync('app/(admin)/admin/(protected)/gestion/EncartRattachement.tsx', 'utf8');

  /**
   * 🔴🔴 LE CLIC DEMANDE D'ABORD — sauf s'il n'y a rien à détacher, et alors rien ne change.
   *
   * ⚠️ LE MÊME TEST COUVRE L'APERÇU EN ÉCHEC (`null`) : refuser le geste parce qu'une lecture a échoué
   * conditionnerait une fonction existante à une requête nouvelle. La confirmation est une précaution, pas un
   * péage — et c'est pourquoi `null` et « liste vide » mènent à la même ligne.
   */
  /* 🔴 LOT INTERNE-PAR-DEFAUT-VERS-L-AVANT — la règle d'Arno : milieu de conversation ⇒ toujours le panneau ; premier
     mail sans bien (ou sans aperçu) ⇒ marquage direct en « suite », puis le bandeau « Annuler ». Le parcours monté est
     éprouvé par `InterneVersLAvant.test.ts`. */
  it('🔴🔴 premier mail sans bien rattaché — ou sans aperçu — : marquage direct, puis le bandeau « Annuler »', () => {
    expect(ENC).toContain('if (!estPremierMail(messageId, mailsDuFil)) {');
    expect(ENC).toContain('setDemandeInterne({ choix: choixInterne, biens: biens ?? [] });');
    expect(ENC).toContain("await appliquerInterne('suite', []);\n        setMarqueDirecte(true);");
    expect(ENC).toContain("setDemandeInterne({ choix: 'suite', biens, unique: true });");
  });

  /**
   * 🔴🔴 LES TROIS FENÊTRES SONT OFFERTES DANS LA CONFIRMATION, et la liste des biens SUIT le choix. Elles
   * existaient dans la route et dans le module pur, mais aucun écran ne les proposait pour « interne » : la case
   * du bandeau a toujours porté sur l'échange entier.
   */
  /* 🔴 LOT INTERNE-GLISSIERE-ET-STATUT-COHERENT — les trois fenêtres sont désormais les trois positions de LA glissière
     de la fenêtre de rattachement (One shot, Ce mail + futurs échanges, Toute la conversation), mêmes fenêtres. */
  it('🔴🔴 les trois fenêtres, sur la glissière de la fenêtre de rattachement', () => {
    /* 🔴 LOT RATTACHEMENT-CONVERSATION — `null` = règle C, aucune position présélectionnée. */
    expect(ENC).toContain('<GlissierePortee position={demandeInterne.choix === null ? null : positionDuChoixInterne(demandeInterne.choix)} modification');
    expect(ENC).toContain('positions={POSITIONS_INTERNE}');
    expect(ENC).toContain('void changerFenetreInterne(choixDeLaPositionInterne(p));');
    /* 🔴 ET LA LISTE EST RE-DEMANDÉE AU SERVEUR : une liste figée promettrait autre chose que le bouton. */
    expect(ENC).toContain('const biens = await apercuDetachement(choix);');
  });

  it('🔴 Confirmer / Annuler, et ce qui change dit mail par mail', () => {
    /* 🔴 LOT INTERNE-GLISSIERE-ET-STATUT-COHERENT — le texte vrai, mail par mail (« Aucun bien n'est retiré du suivi. »
       quand la portée ne détache rien) : `phrasesDetachement`, éprouvé à part. */
    expect(ENC).toContain('{phrasesDetachement(messageId, demandeInterne.biens).map(');
    expect(ENC).toContain('>\n              Confirmer\n            </button>');
    expect(ENC).toContain('onClick={() => setDemandeInterne(null)}');
  });

  /** 🔴 PUIS L'« ANNULER », qui s'efface de lui-même : un bouton éternel ferait croire que rien n'est acquis. */
  it('🔴 l’« Annuler » s’efface au bout de `SECONDES_ANNULER`', () => {
    expect(ENC).toContain('const t = setTimeout(() => setDetachesInterne(null), SECONDES_ANNULER * 1000);');
    expect(ENC).toContain('void annulerInterne();');
  });

  /**
   * ⚠️ LES ÉTATS SONT DÉCLARÉS AVANT LE PREMIER `return`, et c'est écrit ici parce que je l'ai payé : posés
   * après `if (liens === null) return null`, ils ont fait tomber 16 épreuves d'un coup (« Rendered fewer hooks
   * than expected »). React exige un nombre de hooks constant d'un rendu à l'autre.
   */
  it('⚠️ les hooks du panneau précèdent le `return null`', () => {
    const iEtat = ENC.indexOf('const [demandeInterne, setDemandeInterne]');
    const iRetour = ENC.indexOf('if (liens === null) return null;');
    expect(iEtat).toBeGreaterThan(0);
    expect(iRetour).toBeGreaterThan(iEtat);
  });
});

/* ══ 🔴🔴 LOT RATTACHEMENT-CONVERSATION (16/10/2026) — RÈGLE C : demander la portée d'un « Interne » de milieu ══════════ */
describe('🔴🔴 règle C — « Interne » sur un mail qui n’est pas le premier d’une conversation sans suivi de fond', () => {
  const SANS_FOND = { nbPeriodes: 0, nbExceptions: 0, rattachee: false, interneEchange: false };
  const MAILS = [1, 2, 3, 4];
  it('🔴 mail du milieu, conversation « À classer » ⇒ on demande', () => {
    expect(porteeInterneADemander({ messageId: 3, mails: MAILS, ...SANS_FOND })).toBe(true);
    expect(porteeInterneADemander({ messageId: 4, mails: MAILS, ...SANS_FOND })).toBe(true);
  });
  it('🔴 premier mail (A) ⇒ on ne demande pas : il fixe le suivi de fond', () => {
    expect(porteeInterneADemander({ messageId: 1, mails: MAILS, ...SANS_FOND })).toBe(false);
  });
  it('🔴 conversation déjà suivie (B) ⇒ règles d’aujourd’hui, on ne demande pas', () => {
    expect(porteeInterneADemander({ messageId: 3, mails: MAILS, ...SANS_FOND, nbPeriodes: 1 })).toBe(false);
    expect(porteeInterneADemander({ messageId: 3, mails: MAILS, ...SANS_FOND, nbExceptions: 1 })).toBe(false);
    expect(porteeInterneADemander({ messageId: 3, mails: MAILS, ...SANS_FOND, rattachee: true })).toBe(false);
    expect(porteeInterneADemander({ messageId: 3, mails: MAILS, ...SANS_FOND, interneEchange: true })).toBe(false);
  });
  it('⚠️ conversation d’un seul mail, ou mail inconnu de la liste ⇒ on ne demande pas', () => {
    expect(porteeInterneADemander({ messageId: 1, mails: [1], ...SANS_FOND })).toBe(false);
    expect(porteeInterneADemander({ messageId: 9, mails: MAILS, ...SANS_FOND })).toBe(false);
    expect(porteeInterneADemander({ messageId: 3, mails: [], ...SANS_FOND })).toBe(false);
  });
  it('🔴 « Classer ce mail » envoie la portée choisie sur la glissière (et l’échange seul hors règle C)', () => {
    const CM = readFileSync('app/(admin)/admin/(protected)/gestion/ClasserMail.tsx', 'utf8');
    expect(CM).toContain('porteeInterneADemander(');
    expect(CM).toContain('<GlissierePortee');
    expect(CM.replace(/\s+/g, ' ')).toContain('{ filIds: [filId], messageId, mails: fil.mails, choix: porteeInterne } : { filIds: [filId] }');
  });
});
