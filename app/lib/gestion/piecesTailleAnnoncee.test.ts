import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CORPS_MAX_NEXT, CORPS_MAX_ROUTE_PIECES, MARGE_MULTIPART_OCTETS, MOTIF_CORPS_INCOMPLET, motifTropLourd, TAILLE_MAX_TOTALE,
  verifierTailleAnnoncee,
} from './piecesEnvoi';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « Pièces jointes : limite explicite de 25 Mo par mail sur la route d'ajout des pièces (fini le corps tronqué en
 * silence) ; au-delà, refus propre avec la taille affichée (« 31 Mo : au-delà de 25 Mo, Gmail refuse — partagez par lien Drive ») avant l'envoi. »
 *
 * CE QUI SE PASSAIT : Next recopie le corps des requêtes qui passent par le proxy et le COUPAIT à 10 Mo sans refuser (journal de svav-next,
 * 6 fois du 02 au 10/12/2026 : « Request body exceeded 10 MB for /api/admin/gestion/brouillons/N/pieces »). Une pièce de 10 à 25 Mo, admise
 * par la règle, arrivait tronquée : « La pièce n'a pas pu être jointe », sans cause.
 * CE QUI EST TENU ICI : ① la règle pure de la taille annoncée ; ② la limite de Next portée à 26 Mo, et la MÊME valeur des deux côtés ;
 * ③ la route tranche AVANT de lire le corps, et dit un corps incomplet ; ④ l'écran dit la taille même sur un 413 sans JSON.
 */
const Mo = 1024 * 1024;

describe('verifierTailleAnnoncee — la taille que le navigateur annonce, tranchée avant de lire', () => {
  it('absente ou illisible : on ne refuse pas sur une absence (le formulaire tranchera)', () => {
    expect(verifierTailleAnnoncee(null)).toEqual({ ok: true, annoncee: null });
    expect(verifierTailleAnnoncee(undefined)).toEqual({ ok: true, annoncee: null });
    expect(verifierTailleAnnoncee('')).toEqual({ ok: true, annoncee: null });
    expect(verifierTailleAnnoncee('abc')).toEqual({ ok: true, annoncee: null });
    expect(verifierTailleAnnoncee('-5')).toEqual({ ok: true, annoncee: null });
  });

  it('jusqu’à 25 Mo plus la marge du multipart : acceptée, avec la taille lue', () => {
    expect(verifierTailleAnnoncee('1024')).toEqual({ ok: true, annoncee: 1024 });
    expect(verifierTailleAnnoncee(String(25 * Mo))).toEqual({ ok: true, annoncee: 25 * Mo });
    expect(verifierTailleAnnoncee(String(CORPS_MAX_ROUTE_PIECES))).toEqual({ ok: true, annoncee: CORPS_MAX_ROUTE_PIECES });
    expect(CORPS_MAX_ROUTE_PIECES).toBe(TAILLE_MAX_TOTALE + MARGE_MULTIPART_OCTETS);
  });

  it('🔴 au-delà : refusée, et le message dit la taille et la limite — les mots d’Arno', () => {
    const v = verifierTailleAnnoncee(String(31 * Mo));
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.annoncee).toBe(31 * Mo);
    expect(v.message).toBe('31,0 Mo : au-delà de 25,0 Mo, Gmail refuse — partagez par lien Drive.');
    expect(verifierTailleAnnoncee(String(CORPS_MAX_ROUTE_PIECES + 1)).ok).toBe(false);
  });

  it('motifTropLourd : la même phrase pour l’écran (413 sans JSON) et pour la route', () => {
    expect(motifTropLourd(26.4 * Mo)).toBe('26,4 Mo : au-delà de 25,0 Mo, Gmail refuse — partagez par lien Drive.');
    expect(MOTIF_CORPS_INCOMPLET).toContain('n’est pas arrivé en entier');
  });
});

describe('🔴🔴 la limite de Next et la route disent la même chose', () => {
  const config = readFileSync('next.config.ts', 'utf8');
  const route = readFileSync('app/(admin)/api/admin/gestion/brouillons/[id]/pieces/route.ts', 'utf8');
  const ecran = readFileSync('app/(admin)/admin/(protected)/gestion/PiecesBrouillon.tsx', 'utf8');

  it('next.config.ts porte `proxyClientMaxBodySize` à la valeur de CORPS_MAX_NEXT, et elle couvre 25 Mo plus la marge', () => {
    const m = /proxyClientMaxBodySize:\s*'(\d+)mb'/.exec(config);
    expect(m, 'experimental.proxyClientMaxBodySize absent de next.config.ts').not.toBeNull();
    expect(`${m![1]}mb`).toBe(CORPS_MAX_NEXT);
    expect(Number(m![1]) * Mo).toBeGreaterThanOrEqual(CORPS_MAX_ROUTE_PIECES);
  });

  it('la route tranche la taille annoncée AVANT `request.formData()`, en 413, et dit un corps incomplet en 400', () => {
    const iVerif = route.indexOf("verifierTailleAnnoncee(request.headers.get('content-length'))");
    const iLecture = route.indexOf('formulaire = await request.formData()');
    expect(iVerif).toBeGreaterThan(0);
    expect(iLecture).toBeGreaterThan(iVerif);
    expect(route).toContain("return json({ etat: 'refuse', message: annonce.message, taille: annonce.annoncee }, 413)");
    expect(route).toContain("return json({ etat: 'invalide', message: MOTIF_CORPS_INCOMPLET }, 400)");
    // l'ancienne lecture, à l'intérieur du grand `try` qui rendait « La pièce n'a pas pu être jointe » (503) sans cause, n'existe plus
    expect(route).not.toContain('    const formulaire = await request.formData();');
  });

  it('⚠️ l’écran vérifie toujours la taille AVANT de téléverser, et dit la taille sur un 413 sans JSON', () => {
    expect(ecran).toContain('verifierPiece({ nom: f.name, taille: f.size, dejaJoint: courant })');
    expect(ecran).toContain("res.status === 413 ? motifTropLourd(f.size) : undefined");
  });
});
