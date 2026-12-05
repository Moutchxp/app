import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { adressesVisibles, MOTIF_DEUX_LOCATAIRES, MOTIF_LOCATAIRE_PAS_SEUL, motifAjoutReponse, refusUnLocataireParMail, reponseDuBrouillon } from './mailVingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026, choix a) « Les réponses — « Répondre » et « Répondre à tous » — échappent à la règle « un mail par locataire » du 25/11 quand
 * leurs destinataires sont exactement ceux qui étaient VISIBLES sur le mail d'origine […] La règle reste entière pour les mails neufs et les modèles […] elle
 * s'applique de nouveau dès qu'on AJOUTE à la main […] un locataire ou un propriétaire qui n'était pas sur le mail d'origine […] « Transférer » reste soumis
 * à la règle. » UNE règle (`refusUnLocataireParMail`), à l'écran comme au serveur. PUR (et la relecture du serveur, base simulée). ══
 */
const COLOC_A = ['a.jorel+coloc-a@sansvisavis.test']; const COLOC_B = ['b.coloc@exemple.test']; const COLOC_C = ['c.coloc@exemple.test'];
const LOCS = [COLOC_A, COLOC_B, COLOC_C];
// le mail d'origine : le syndic écrit aux colocataires A et B (À), C n'y est pas ; gestion@ en copie
const ORIGINE = { de: 'syndic@exemple.test', destA: [{ adresse: 'a.jorel+coloc-a@sansvisavis.test' }, { adresse: 'B.Coloc@exemple.test' }], destCc: [{ adresse: 'gestion@criterimmo.fr' }] };
const visibles = adressesVisibles(ORIGINE);
const tous = ['syndic@exemple.test', 'a.jorel+coloc-a@sansvisavis.test', 'b.coloc@exemple.test'];

describe('🔴🔴 une réponse entre personnes qui se voyaient déjà', () => {
  it('les adresses visibles : expéditeur, À, Cc (normalisées) ; À / Cc inconnus → la liste fondue ; jamais la Cci', () => {
    expect(visibles).toEqual(['syndic@exemple.test', 'a.jorel+coloc-a@sansvisavis.test', 'b.coloc@exemple.test', 'gestion@criterimmo.fr']);
    expect(adressesVisibles({ de: 'x@exemple.test', destA: null, destCc: null, destinatairesFondus: 'gestion@criterimmo.fr, Y@exemple.test' })).toEqual(['x@exemple.test', 'gestion@criterimmo.fr', 'y@exemple.test']);
  });
  it('« Répondre à tous » entre les colocataires du mail d’origine (et le syndic) : AUTORISÉE ; « Répondre » aussi', () => {
    expect(refusUnLocataireParMail(LOCS, tous)).toBe(MOTIF_DEUX_LOCATAIRES); // sans la réponse : la règle refusait
    expect(refusUnLocataireParMail(LOCS, tous, { voie: 'repondre_tous', visibles })).toBeNull();
    expect(refusUnLocataireParMail(LOCS, ['syndic@exemple.test'], { voie: 'repondre', visibles })).toBeNull();
    expect(refusUnLocataireParMail(LOCS, ['a.jorel+coloc-a@sansvisavis.test', 'b.coloc@exemple.test'], { voie: 'repondre_tous', visibles })).toBeNull();
  });
  it('🔴 on AJOUTE un autre locataire (C, absent du mail d’origine) : REFUS, et le motif dit qui retirer', () => {
    const m = refusUnLocataireParMail(LOCS, [...tous, 'c.coloc@exemple.test'], { voie: 'repondre_tous', visibles });
    expect(m).toBe(motifAjoutReponse(['c.coloc@exemple.test']));
    expect(m).toBe('Un mail par locataire : c.coloc@exemple.test n’était pas sur le mail d’origine. Retirez cette adresse pour répondre (une réponse ne révèle aucune adresse à quelqu’un de nouveau).');
    // un tiers ajouté à une réponse qui touche un locataire : refusé aussi, nommé
    expect(refusUnLocataireParMail(LOCS, [...tous, 'artisan@exemple.test', 'c.coloc@exemple.test'], { voie: 'repondre', visibles }))
      .toBe('Un mail par locataire : artisan@exemple.test, c.coloc@exemple.test n’étaient pas sur le mail d’origine. Retirez ces adresses pour répondre (une réponse ne révèle aucune adresse à quelqu’un de nouveau).');
    // une adresse ajoutée qui ne touche aucun client (réponse au seul syndic + un artisan) : la règle entière ne refuse pas
    expect(refusUnLocataireParMail(LOCS, ['syndic@exemple.test', 'artisan@exemple.test'], { voie: 'repondre', visibles })).toBeNull();
    // un collègue (nos adresses) ajouté en copie : rien n'est révélé à un tiers
    expect(refusUnLocataireParMail(LOCS, [...tous, 'c.jullien@sansvisavis.com'], { voie: 'repondre_tous', visibles })).toBeNull();
    // …mais une de nos adresses qui est celle d'un CLIENT de la ligne (des fiches portent nos adresses) compte comme ajoutée
    const avecFiche = [...LOCS, ['a.jorel@sansvisavis.com']];
    expect(refusUnLocataireParMail(avecFiche, [...tous, 'a.jorel@sansvisavis.com'], { voie: 'repondre_tous', visibles })).toBe(motifAjoutReponse(['a.jorel@sansvisavis.com']));
  });
  it('🔴 « Transférer » reste soumis à la règle (même vers les mêmes personnes)', () => {
    expect(refusUnLocataireParMail(LOCS, tous, { voie: 'transferer', visibles })).toBe(MOTIF_DEUX_LOCATAIRES);
    expect(refusUnLocataireParMail(LOCS, ['a.jorel+coloc-a@sansvisavis.test', 'syndic@exemple.test'], { voie: 'transferer', visibles })).toBe(MOTIF_LOCATAIRE_PAS_SEUL);
  });
  it('🔴 un mail NEUF (ou un modèle) : toujours un locataire par mail, et il part à lui seul', () => {
    expect(refusUnLocataireParMail(LOCS, ['a.jorel+coloc-a@sansvisavis.test', 'b.coloc@exemple.test'], { voie: 'nouveau', visibles: null })).toBe(MOTIF_DEUX_LOCATAIRES);
    expect(refusUnLocataireParMail(LOCS, ['a.jorel+coloc-a@sansvisavis.test', 'syndic@exemple.test'], null)).toBe(MOTIF_LOCATAIRE_PAS_SEUL);
    expect(refusUnLocataireParMail(LOCS, ['a.jorel+coloc-a@sansvisavis.test'])).toBeNull();
    // une réponse dont le mail d'origine est illisible : la règle entière
    expect(refusUnLocataireParMail(LOCS, tous, { voie: 'repondre_tous', visibles: null })).toBe(MOTIF_DEUX_LOCATAIRES);
  });
  it('à l’écran : la voie du brouillon et le mail que la fenêtre cite ; changer de voie (Transférer) rend la règle entière', () => {
    const b = { voie: 'repondre_tous', origineVoies: { message: { ...ORIGINE, destReplyTo: null, destinatairesFondus: null } } };
    expect(reponseDuBrouillon(b)).toEqual({ voie: 'repondre_tous', visibles });
    expect(refusUnLocataireParMail(LOCS, tous, reponseDuBrouillon({ ...b, voie: 'transferer' }))).toBe(MOTIF_DEUX_LOCATAIRES);
    expect(reponseDuBrouillon({ voie: 'nouveau', origineVoies: null })).toBeNull();
  });
});

describe('🔴🔴 au serveur : le mail d’origine RELU en base, la même règle aux trois contrôles', () => {
  it('reponseRelue : pas une réponse → rien à relire ; une réponse → expéditeur, Répondre-à, À, Cc du message en base', async () => {
    const lus: unknown[][] = [];
    vi.doMock('../db/client', () => ({ query: async (_sql: string, p: unknown[]) => { lus.push(p); return { rows: [{ de: 'syndic@exemple.test', repondre_a: null,
      dest_a: [{ adresse: 'a.jorel+coloc-a@sansvisavis.test' }], dest_cc: [], destinataires: null }] }; } }));
    const { reponseRelue } = await import('./mailVingtPourcentRepo');
    expect(await reponseRelue('transferer', 58574)).toBeNull();
    expect(await reponseRelue('nouveau', null)).toBeNull();
    expect(lus).toEqual([]);
    expect(await reponseRelue('repondre_tous', 58574)).toEqual({ voie: 'repondre_tous', visibles: ['syndic@exemple.test', 'a.jorel+coloc-a@sansvisavis.test'] });
    expect(lus).toEqual([[58574]]);
    vi.doUnmock('../db/client');
  });
  it('la route des envois passe la réponse relue aux trois contrôles (20 %, suivis annuels, entretiens) — la règle n’est écrite qu’une fois', () => {
    const src = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('const reponse = await reponseRelue(demande.voie, demande.repondAMessageId);');
    expect(src).toContain('refusMailVingtPourcent(vingt.sortieId, [...demande.a, ...demande.cc, ...demande.cci], reponse)');
    expect(src).toContain("{ memeLoue: dest.sorte === 'proprietaire', reponse }");
    expect(src).toContain('{ memeLoue: demandeProprio, reponse }');
    for (const f of ['app/(admin)/admin/(protected)/location/MailVingtPourcent.tsx', 'app/(admin)/admin/(protected)/location/MailEntretien.tsx'])
      expect(readFileSync(f, 'utf8')).toContain('[...b.a, ...b.cc, ...b.cci], reponseDuBrouillon(b))');
  });
});
