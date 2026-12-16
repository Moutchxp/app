import { describe, it, expect, vi } from 'vitest';
import {
  envoyerCeQuiEstPret, passeEnvoi, PIECES_EN_PARALLELE, recupererLesPieces, resumePasse,
  type DepsTravailleur, type LigneFile, type PieceAFond,
} from './travailleurEnvoi';
import type { EtatPiece } from './fileEnvoi';

/**
 * 🔴 LOT ENVOI-ARRIERE-PLAN — LE TRAVAILLEUR QUI VIDE LA FILE, ÉPROUVÉ SANS QU'UN SEUL MAIL PARTE.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Tout est injecté : base, Drive, Gmail, horloge. C'est ce qui permet de vérifier la règle la plus importante du lot
 * — « le mail ne part pas si une pièce manque » — en la METTANT EN ÉCHEC, ce qu'on ne peut pas faire sur le vrai
 * Drive sans y toucher.
 *
 * Ce qui est protégé ici :
 *   ① 🔴🔴 JAMAIS D'ENVOI PARTIEL : une pièce perdue ⇒ Gmail n'est même pas appelé ;
 *   ② 🔴🔴 (Arno, 16/12/2026) l'échec REPORTE la tentative (5 s, 20 s, 60 s, puis 2 min, sans limite) — plus JAMAIS de retour en brouillon ;
 *   ③ 🔴 UNE SEULE ALERTE, au-delà de 30 min d'attente, et jamais d'alerte sur un mail d'alerte ;
 *   ④ les pièces se récupèrent PLUSIEURS À LA FOIS, et une qui échoue n'emporte pas les autres ;
 *   ⑤ les reprises sont bornées : au troisième échec, la pièce est déclarée perdue ;
 *   ⑥ une ligne qui jette n'emporte pas la passe ;
 *   ⑦ les pièces sont traitées AVANT les mails — pour que le mail parte dans la MÊME passe.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

const ligne = (o: Partial<LigneFile> = {}): LigneFile => ({
  id: 1, cleIdempotence: 'k1', brouillonId: 42, objet: 'Relance loyer',
  destinataires: ['martin@orange.fr'], demandeLe: new Date(2026, 8, 28, 18, 12),
  essais: 0, alerteLe: null, estUneAlerte: false, ...o,
});

const piece = (o: Partial<PieceAFond> = {}): PieceAFond => ({
  id: 10, nom: 'bail.pdf', driveId: 'd1', essais: 0, ...o,
});

/** Un travailleur de bureau : tout répond « rien à faire », et chaque test ne redéfinit que ce qu'il éprouve. */
function deps(o: Partial<DepsTravailleur> = {}): DepsTravailleur & { journal: string[] } {
  const journal: string[] = [];
  return {
    journal,
    piecesAPrendre: async () => [],
    recupererPiece: async () => {},
    marquerPiece: async (id, m) => { journal.push(`piece:${id}:${m.etat}`); },
    lignesAPrendre: async () => [],
    etatDesPieces: async () => ({ etats: [], premiereEchouee: null }),
    remettreEnAttente: async (id) => { journal.push(`reporte:${id}`); },
    envoyer: async () => { journal.push('GMAIL'); return { ok: true, envoiId: 77 }; },
    marquerEnvoye: async (id) => { journal.push(`envoye:${id}`); },
    // 🔴🔴 (Arno, 16/12/2026) une tentative échouée est REPORTÉE : l'identifiant, l'attente avant la suivante, la cause
    reporterTentative: async (id, c, s) => { journal.push(`reporte-tentative:${id}:${s}:${c.slice(0, 40)}`); },
    // 🔴 LOT PJ-APRES-VIDAGE — « rien n'a encore été signalé » est le cas de bureau ; un test le retourne.
    dejaSignale: async () => false,
    alerter: async (a) => { journal.push(`alerte:${a.objet}`); },
    marquerAlerte: async (id) => { journal.push(`alerte-marquee:${id}`); },
    lienBrouillon: (b) => `https://exemple.fr/admin/gestion?brouillon=${b ?? ''}`,
    incident: (etape) => { journal.push(`incident:${etape}`); },
    maintenant: () => new Date(2026, 8, 28, 18, 13),
    ...o,
  };
}

describe('🔴🔴 ① jamais d’envoi partiel', () => {
  it('🔴 une pièce en échec ⇒ GMAIL N’EST MÊME PAS APPELÉ', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: ['prete', 'echec'] as EtatPiece[], premiereEchouee: 'annexe.pdf' }),
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(d.journal).not.toContain('GMAIL');
    expect(r.envoyes).toBe(0);
    expect(r.echecs).toBe(1);
  });

  it('la cause NOMME la pièce perdue', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: ['echec'] as EtatPiece[], premiereEchouee: 'annexe.pdf' }),
    });
    await envoyerCeQuiEstPret(d);
    // (16/12/2026) la cause est portée par le REPORT de la tentative, plus par un « échec » définitif
    expect(d.journal.find((l) => l.startsWith('reporte-tentative:'))).toContain('annexe.pdf');
  });

  it('une pièce encore en route ⇒ la ligne est RENDUE à la file, rien n’est tenté', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: ['prete', 'attente'] as EtatPiece[], premiereEchouee: null }),
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(d.journal).toEqual(['reporte:1']);
    expect(d.journal).not.toContain('GMAIL');
    expect(r.reportes).toBe(1);
    expect(r.echecs).toBe(0);   // reporter n'est PAS échouer : rien n'est perdu, on repassera
  });

  it('toutes prêtes ⇒ le mail part, et la ligne est marquée', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: ['prete', 'prete'] as EtatPiece[], premiereEchouee: null }),
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(d.journal).toEqual(['GMAIL', 'envoye:1']);
    expect(r.envoyes).toBe(1);
  });

  it('un mail SANS pièce part, évidemment', async () => {
    const d = deps({ lignesAPrendre: async () => [ligne()] });
    expect((await envoyerCeQuiEstPret(d)).envoyes).toBe(1);
  });

  it('🔴 un refus de Gmail REPORTE la tentative, avec son motif en français — jamais « Non envoyé », jamais le brouillon remis', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      envoyer: async () => ({ ok: false, motif: 'destinataire inconnu' }),
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(d.journal.find((l) => l.startsWith('reporte-tentative:'))).toContain('Gmail a refusé');
    expect(d.journal.some((l) => l.startsWith('brouillon:') || l.startsWith('echec:') || l.startsWith('envoye:'))).toBe(false);
  });
});

/**
 * ══ 🔴🔴 Arno (16/12/2026, 21h36) — « parfois les mails qu'elle écrit ne partent pas. […] heureusement ils sont stockés en brouillon » ; puis :
 * « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS de retour en brouillon automatique. »
 */
describe('🔴🔴 ② l’échec REPORTE la tentative : 5 s, 20 s, 60 s, puis 2 min, sans limite — jamais de retour en brouillon', () => {
  const refus = (o: Partial<LigneFile> = {}) => deps({
    lignesAPrendre: async () => [ligne(o)],
    envoyer: async () => ({ ok: false, motif: 'gmail muet' }),
  });

  it('🔴 les paliers suivent le nombre de tentatives faites, celle qui échoue comprise : 5, 20, 60, puis 120 s pour toujours', async () => {
    for (const [essais, attendu] of [[0, 5], [1, 20], [2, 60], [3, 120], [40, 120]] as const) {
      const d = refus({ essais });
      await envoyerCeQuiEstPret(d);
      expect(d.journal.some((l) => l.startsWith(`reporte-tentative:1:${attendu}:`))).toBe(true);
    }
  });

  it('🔴 une pièce déclarée perdue REPORTE aussi, en NOMMANT la pièce : le mail attend, il ne redevient pas un brouillon', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: ['echec'] as EtatPiece[], premiereEchouee: 'bail.pdf' }),
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(d.journal.find((l) => l.startsWith('reporte-tentative:1:5:'))).toContain('bail.pdf');
    expect(d.journal.some((l) => l === 'GMAIL' || l.startsWith('brouillon:'))).toBe(false);
  });

  it('une ligne qui JETTE est reportée elle aussi, avec le motif', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => { throw new Error('base muette'); },
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(d.journal).toContain('incident:file');
    expect(d.journal.find((l) => l.startsWith('reporte-tentative:1:5:'))).toContain('base muette');
  });

  it('🔴 le travailleur ne sait plus ni « marquer en échec » ni « remettre en brouillon » : ces gestes ne sont plus dans ses dépendances', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('app/lib/gestion/travailleurEnvoi.ts', 'utf8');
    expect(src).not.toContain('marquerEchec');
    expect(src).not.toContain('remettreEnBrouillon');
    expect(src).toContain('reporterTentative(id: number, cause: string, attendreS: number): Promise<void>;');
  });

  it('le résumé dit « NON envoyé » (le relevé des journaux le cherche) et que la tentative est programmée', () => {
    expect(resumePasse({ piecesRecuperees: 0, piecesEchouees: 0, envoyes: 0, echecs: 2, alertes: 0, reportes: 0 }))
      .toBe('file d’envoi : 2 mail(s) NON envoyé(s) — nouvelle tentative programmée.');
  });
});

/**
 * ══ 🔴 ③ L'ALERTE SE POSE SUR LA DURÉE D'ATTENTE, PLUS SUR L'ÉCHEC (Arno, 16/12/2026 : « si un mail est en attente depuis plus de 30 min ») ══
 * Un refus passager, réparé à la tentative suivante, ne mérite pas de mail ; un mail qui attend depuis 30 min, si. Une seule alerte par ligne, jamais
 * sur une alerte, jamais la même panne deux fois en peu de temps — les trois verrous d'avant, gardés.
 */
describe('🔴 ③ l’alerte : au-delà de 30 min d’attente, une seule, jamais de rafale, jamais sur une alerte', () => {
  // l'horloge du bureau est à 18h13 : un clic à 17h40 attend depuis 33 min ; le clic ordinaire (18h12) depuis 1 min
  const longue = (o: Partial<LigneFile> = {}) => ligne({ demandeLe: new Date(2026, 8, 28, 17, 40), ...o });
  const refus = (l: LigneFile) => deps({ lignesAPrendre: async () => [l], envoyer: async () => ({ ok: false, motif: 'gmail muet' }) });

  it('🔴 un échec RÉCENT n’alerte pas : la tentative suivante est dans quelques secondes', async () => {
    const d = refus(ligne());
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(r.alertes).toBe(0);
    expect(d.journal.some((l) => l.startsWith('alerte:'))).toBe(false);
  });

  it('🔴 au-delà de 30 min d’attente, l’alerte part — avec l’objet d’Arno — et la ligne est marquée alertée APRÈS', async () => {
    const d = refus(longue({ objet: 'Relance loyer' }));
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(r.alertes).toBe(1);
    const iReport = d.journal.findIndex((l) => l.startsWith('reporte-tentative:'));
    const iAlerte = d.journal.indexOf('alerte:⚠️ Mail non envoyé : Relance loyer');
    const iMarque = d.journal.indexOf('alerte-marquee:1');
    expect(iReport).toBeGreaterThan(-1);
    expect(iAlerte).toBeGreaterThan(iReport);   // la ligne porte déjà sa cause quand l'alerte part
    expect(iMarque).toBeGreaterThan(iAlerte);   // marquée après l'envoi, jamais avant
  });

  it('🔴 une ligne DÉJÀ alertée n’alerte plus — sinon une passe toutes les 15 s ferait une alerte toutes les 15 s', async () => {
    const d = refus(longue({ alerteLe: new Date(2026, 8, 28, 18, 10) }));
    const r = await envoyerCeQuiEstPret(d);
    expect(r.alertes).toBe(0);
    expect(d.journal.some((l) => l.startsWith('alerte:'))).toBe(false);
    expect(d.journal.some((l) => l.startsWith('reporte-tentative:'))).toBe(true); // le report, lui, a bien lieu
  });

  /**
   * 🔴🔴 LE VERROU LE PLUS IMPORTANT. L'alerte part à `gestion@`, NOTRE propre boîte. Si son envoi échouait et
   * qu'on alertait là-dessus, on alerterait sur l'alerte, sans fin.
   */
  it('🔴🔴 un mail d’ALERTE en attente depuis longtemps ne déclenche JAMAIS une autre alerte', async () => {
    const d = refus(longue({ estUneAlerte: true }));
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(r.alertes).toBe(0);
    expect(d.journal.some((l) => l.startsWith('alerte:'))).toBe(false);
  });

  /**
   * ══ 🔴🔴 LOT PJ-APRES-VIDAGE — LE TROISIÈME VERROU : DEUX CLICS, UNE ALERTE ════════════════════════════════
   * Mesuré en base le 30/09/2026 (fil 3494) : deux clics sur « transférer » ont fait DEUX lignes portant le MÊME brouillon et la MÊME cause.
   */
  it('🔴 la MÊME panne, déjà signalée il y a peu, ne re-alerte pas ; la tentative est reportée quand même', async () => {
    const d = deps({
      lignesAPrendre: async () => [longue()],
      envoyer: async () => ({ ok: false, motif: 'gmail muet' }),
      dejaSignale: async () => true,
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.alertes).toBe(0);
    expect(d.journal.some((l) => l.startsWith('alerte:'))).toBe(false);
    expect(d.journal.some((l) => l.startsWith('reporte-tentative:1:'))).toBe(true);
  });

  /** 🔴 UNE LECTURE QUI NE RÉPOND PAS NE DOIT PAS FAIRE TAIRE L'ALERTE : une alerte en double est une gêne ; une alerte perdue, un mail qu'on croit parti. */
  it('🔴 si la question « déjà signalé ? » échoue, on alerte quand même', async () => {
    const d = deps({
      lignesAPrendre: async () => [longue()],
      envoyer: async () => ({ ok: false, motif: 'gmail muet' }),
      dejaSignale: async () => { throw new Error('base muette'); },
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.alertes).toBe(1);
    expect(d.journal).toContain('incident:alerte-doublon');
  });

  /** 🔴 Si l'alerte ne part pas, on perd un SIGNAL, jamais le travail : la ligne reste en file, reportée. */
  it('🔴 une alerte qui échoue ne fait PAS échouer le reste, et n’est pas marquée partie (on la retentera)', async () => {
    const d = deps({
      lignesAPrendre: async () => [longue()],
      envoyer: async () => ({ ok: false, motif: 'gmail muet' }),
      alerter: async () => { throw new Error('smtp muet'); },
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(r.echecs).toBe(1);
    expect(d.journal).toContain('incident:alerte');
    expect(d.journal.some((l) => l.startsWith('alerte-marquee'))).toBe(false);
    expect(d.journal.some((l) => l.startsWith('reporte-tentative:1:'))).toBe(true);
  });
});

describe('🔴 ④⑤ les pièces : en parallèle, et bornées', () => {
  it('🔴 elles sont récupérées PLUSIEURS À LA FOIS, pas l’une après l’autre', async () => {
    let enVol = 0;
    let maxEnVol = 0;
    const d = deps({
      piecesAPrendre: async () => [piece({ id: 1 }), piece({ id: 2 }), piece({ id: 3 }), piece({ id: 4 })],
      recupererPiece: async () => {
        enVol += 1;
        maxEnVol = Math.max(maxEnVol, enVol);
        await new Promise((r) => setTimeout(r, 5));
        enVol -= 1;
      },
    });
    await recupererLesPieces(d);
    expect(maxEnVol).toBeGreaterThan(1);
  });

  /** ⚠️ `allSettled`, jamais `all` : sinon une pièce en échec abandonnerait les autres EN VOL. */
  it('🔴 une pièce en échec n’emporte pas les autres', async () => {
    const d = deps({
      piecesAPrendre: async () => [piece({ id: 1 }), piece({ id: 2, essais: 2 }), piece({ id: 3 })],
      recupererPiece: async (p) => { if (p.id === 2) throw new Error('403'); },
    });
    const r = await recupererLesPieces(d);
    expect(r.piecesRecuperees).toBe(2);
    expect(r.piecesEchouees).toBe(1);
    expect(d.journal).toContain('piece:1:prete');
    expect(d.journal).toContain('piece:3:prete');
    expect(d.journal).toContain('piece:2:echec');
  });

  it('🔴 une erreur PASSAGÈRE laisse la pièce en attente : on réessaiera', async () => {
    const d = deps({
      piecesAPrendre: async () => [piece({ id: 5, essais: 0 })],
      recupererPiece: async () => { throw new Error('réseau coupé'); },
    });
    const r = await recupererLesPieces(d);
    expect(d.journal).toContain('piece:5:attente');
    expect(r.piecesEchouees).toBe(0);
  });

  it('🔴 au TROISIÈME échec, la pièce est déclarée perdue — s’acharner retarde l’alerte', async () => {
    const d = deps({
      piecesAPrendre: async () => [piece({ id: 5, essais: 2 })],
      recupererPiece: async () => { throw new Error('403'); },
    });
    const r = await recupererLesPieces(d);
    expect(d.journal).toContain('piece:5:echec');
    expect(r.piecesEchouees).toBe(1);
  });

  it('le parallélisme est raisonnable : assez pour ne pas attendre, assez peu pour ne pas se faire limiter', () => {
    expect(PIECES_EN_PARALLELE).toBeGreaterThanOrEqual(2);
    expect(PIECES_EN_PARALLELE).toBeLessThanOrEqual(8);
  });

  it('rien à récupérer ⇒ aucune requête', async () => {
    const espion = vi.fn(async () => {});
    const d = deps({ piecesAPrendre: async () => [], recupererPiece: espion });
    expect(await recupererLesPieces(d)).toMatchObject({ piecesRecuperees: 0 });
    expect(espion).not.toHaveBeenCalled();
  });
});

describe('🔴 ⑥ une ligne qui jette n’emporte pas la passe', () => {
  it('les autres mails de la file partent quand même', async () => {
    const d = deps({
      lignesAPrendre: async () => [ligne({ id: 1 }), ligne({ id: 2, cleIdempotence: 'k2' })],
      etatDesPieces: async (l) => {
        if (l.id === 1) throw new Error('base indisponible');
        return { etats: [], premiereEchouee: null };
      },
    });
    const r = await envoyerCeQuiEstPret(d);
    expect(d.journal).toContain('incident:file');
    expect(r.envoyes).toBe(1);      // le second est bien parti
    expect(r.echecs).toBe(1);       // le premier est marqué, pas oublié
  });
});

describe('🔴 ⑦ les pièces AVANT les mails', () => {
  /**
   * 🔴 L'ORDRE DONNE UNE PASSE D'AVANCE. Récupérer avant d'examiner la file permet au mail de partir DANS LA MÊME
   * passe. L'ordre inverse le reporterait d'un tour, soit une minute de retard sur chaque envoi, pour rien.
   */
  it('une passe récupère la pièce PUIS envoie le mail, du même coup', async () => {
    const ordre: string[] = [];
    let etat: EtatPiece = 'attente';
    const d = deps({
      piecesAPrendre: async () => (etat === 'attente' ? [piece({ id: 9 })] : []),
      recupererPiece: async () => { ordre.push('recup'); },
      marquerPiece: async (_id, m) => { etat = m.etat; },
      lignesAPrendre: async () => [ligne()],
      etatDesPieces: async () => ({ etats: [etat], premiereEchouee: null }),
      envoyer: async () => { ordre.push('gmail'); return { ok: true, envoiId: 1 }; },
    });
    const r = await passeEnvoi(d);
    expect(ordre).toEqual(['recup', 'gmail']);
    expect(r.piecesRecuperees).toBe(1);
    expect(r.envoyes).toBe(1);
  });
});

describe('le résumé de passe', () => {
  it('une passe qui n’a rien fait ne DIT rien — un journal bavard ne se lit plus', () => {
    expect(resumePasse({
      piecesRecuperees: 0, piecesEchouees: 0, envoyes: 0, echecs: 0, alertes: 0, reportes: 0,
    })).toBeNull();
  });

  it('…et une passe qui a fait quelque chose le dit en clair', () => {
    const s = resumePasse({
      piecesRecuperees: 4, piecesEchouees: 1, envoyes: 2, echecs: 1, alertes: 1, reportes: 3,
    });
    expect(s).toContain('4 pièce(s) récupérée(s)');
    expect(s).toContain('2 mail(s) envoyé(s)');
    expect(s).toContain('1 mail(s) NON envoyé(s)');
    expect(s).toContain('3 en attente de pièces');
  });
});
