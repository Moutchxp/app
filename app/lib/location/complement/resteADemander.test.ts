import { describe, expect, it } from 'vitest';
import { AUCUNE_AGO_REGLEE, restantsDeLaDemande, resteADemander, sansTemoinSurLaFiche, etatRempliAgence, EVENEMENTS_SAISIE_AGENCE } from './resteADemander';

/**
 * 🔴🔴 (15/12/2026) LA PRODUCTION, demande n° 1 : le bloc « Demande de décompte de charges annuelle » seul, classé « complété par l'agence » par la minuterie
 * (14/12 à 22h11:07) avant la réponse du propriétaire. Une rubrique que la fiche ne peut pas attester n'est obtenue que par la DEMANDE.
 */
// 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : la date de clôture des comptes (quand la copropriété ne l'a pas) et la date de l'AGO
const DECOMPTE = ['decompteCloture', 'decompteAgo'];
const rien = new Set<string>();

describe('les rubriques que la fiche ne peut pas attester', () => {
  it('le décompte et les deux AGO ; jamais une rubrique de la fiche', () => {
    expect(['decompteCloture', 'decompteAgo', 'agoDerniere', 'agoProchaine'].every(sansTemoinSurLaFiche)).toBe(true);
    expect(['digicode', 'dpeDate', 'derniereAg', 'telephone'].some(sansTemoinSurLaFiche)).toBe(false);
  });
});

describe('🔴🔴 LE CAS EXACT : le décompte seul, sans réponse du propriétaire', () => {
  it('la fiche ne le règle jamais : il reste à demander (CE QU’IL Y AVAIT : rien à demander → « Retour complet », lien fermé)', () => {
    const r = restantsDeLaDemande(DECOMPTE, rien, AUCUNE_AGO_REGLEE);
    expect(r).toEqual(DECOMPTE);
    expect(resteADemander(r, rien, false)).toEqual(DECOMPTE);
  });
  it('même si la fiche n’a plus aucun manque, même avec les AGO réglées', () => {
    expect(restantsDeLaDemande(DECOMPTE, new Set(['digicode']), { derniere: true, prochaine: true })).toEqual(DECOMPTE);
  });
  it('reçu (proposé à valider) : obtenu ; complété par l’agence (« Compléter ») : obtenu ; refusé : redemandé', () => {
    const r = restantsDeLaDemande(DECOMPTE, rien, AUCUNE_AGO_REGLEE);
    expect(resteADemander(r, new Set(DECOMPTE), false)).toEqual([]);
    expect(resteADemander(r, new Set(['decompteCloture']), false)).toEqual(['decompteAgo']);
  });
  it('une réponse qui laisse le bloc vide : le décompte reste à demander (« Retour partiel », jamais « Retour complet »)', () => {
    expect(resteADemander(restantsDeLaDemande(DECOMPTE, rien, AUCUNE_AGO_REGLEE), rien, true)).toEqual(DECOMPTE);
  });
});

describe('🔴🔴 la dernière et la prochaine AGO, redemandées « chaque année »', () => {
  const AGO = ['agoDerniere', 'agoProchaine'];
  it('la fiche les a d’AVANT la demande : à demander (CE QU’IL Y AVAIT : réglées par la fiche, la demande close aussitôt)', () => {
    expect(resteADemander(restantsDeLaDemande(AGO, rien, AUCUNE_AGO_REGLEE), rien, false)).toEqual(AGO);
  });
  it('enregistrées sur la fiche DEPUIS la demande (l’agence les a obtenues) : réglées — inchangé', () => {
    expect(restantsDeLaDemande(AGO, rien, { derniere: true, prochaine: false })).toEqual(['agoProchaine']);
    expect(restantsDeLaDemande(AGO, rien, { derniere: true, prochaine: true })).toEqual([]);
  });
  it('la prochaine, FACULTATIVE : laissée vide dans une réponse, elle ne se demande plus ; avant toute réponse, elle se demande', () => {
    const r = restantsDeLaDemande(['agoProchaine'], rien, AUCUNE_AGO_REGLEE);
    expect(resteADemander(r, rien, false)).toEqual(['agoProchaine']);
    expect(resteADemander(r, rien, true)).toEqual([]);
  });
  it('la dernière n’est pas facultative : laissée vide, elle reste à demander', () => {
    expect(resteADemander(restantsDeLaDemande(['agoDerniere'], rien, AUCUNE_AGO_REGLEE), rien, true)).toEqual(['agoDerniere']);
  });
});

describe('CE QUI NE CHANGE PAS : les rubriques de la fiche', () => {
  it('à demander tant qu’elles manquent ; remplies par l’agence sur la fiche : réglées ; reçues : obtenues', () => {
    const champs = ['digicode', 'dpeDate', 'telephone'];
    const r = restantsDeLaDemande(champs, new Set(['digicode', 'telephone']), AUCUNE_AGO_REGLEE);
    expect(r).toEqual(['digicode', 'telephone']);
    expect(resteADemander(r, new Set(['telephone']), false)).toEqual(['digicode']);
  });
  it('une demande mêlée : les manques remplis par l’agence ne règlent pas le décompte', () => {
    const r = restantsDeLaDemande(['digicode', ...DECOMPTE], rien, AUCUNE_AGO_REGLEE);
    expect(resteADemander(r, rien, false)).toEqual(DECOMPTE);
  });
});

describe('🔴🔴 (Arno, 15/12/2026) l’« exercice concerné » est RETIRÉ', () => {
  it('une demande d’avant qui le porte ne le demande plus : seule la date de l’AGO reste à demander', () => {
    expect(restantsDeLaDemande(['decompteExercice', 'decompteAgo'], rien, AUCUNE_AGO_REGLEE)).toEqual(['decompteAgo']);
    expect(resteADemander(restantsDeLaDemande(['decompteExercice', 'decompteAgo'], rien, AUCUNE_AGO_REGLEE), new Set(['decompteAgo']), false)).toEqual([]);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « Pourquoi j'ai des champs qui sont indiqués comme "remplis par l'agence" en cartouche vert alors qu'il n'y a aucune
   information en base et rien n'a été saisi ? » */
describe('🔴🔴 « rempli par l’agence » : seulement s’il l’est vraiment', () => {
  it('une vraie saisie de l’agence (journalisée), ou une rubrique que la fiche règle : « Complété par l’agence »', () => {
    expect(etatRempliAgence({ saisieParLAgence: true, restante: true, demandee: true })).toBe('agence');
    expect(etatRempliAgence({ saisieParLAgence: false, restante: false, demandee: true })).toBe('agence');
  });
  it('ni saisie ni valeur (le décompte, une AGO, posés par la minuterie) : « Demandé » s’il l’est encore, sinon « Non demandé »', () => {
    expect(etatRempliAgence({ saisieParLAgence: false, restante: true, demandee: true })).toBe('demande');
    expect(etatRempliAgence({ saisieParLAgence: false, restante: true, demandee: false })).toBe('non_demande');
    expect(EVENEMENTS_SAISIE_AGENCE).toEqual(['completer_agence', 'modifier_agence']);
  });
});
