import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 LA COPIE GARDÉE DANS L'HISTORIQUE DU BIEN : LE LIEN PERSONNEL MASQUÉ (Arno, 17/12/2026) ═══════════════════════════════════════════════════════════
 * Arno : « il faudrait le rendre inopérant à partir du moment où il a été utilisé » ; décision du soir : pour les mails envoyés à partir de maintenant, le lien
 * est remplacé par « [lien personnel masqué] » dans la copie gardée (le mail réellement envoyé garde le vrai lien) ; les copies déjà enregistrées ne sont PAS
 * réécrites (on ne réécrit jamais l'historique). Base simulée (paramètres liés vérifiés — jamais la forme du SQL).
 */
const base = vi.hoisted(() => ({ inserts: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
    if (s.includes('INSERT INTO location_complement_mail')) { base.inserts.push(params); return { rows: [{ id: '41' }] }; }
    return { rows: [] };
  }),
}));

import { oublierSchemaLocation } from '../sondeLocation';
import { garderMailComplement } from './historiqueBienRepo';
import { LIEN_PERSONNEL_MASQUE, masquerLiensPersonnels } from './historiqueBien';
import { texteDemande, type DonneesMailDemande } from './mails';

const JETON = 'Ab3_dE-fGh1iJk2LmN3oPq4RsT5uVw6XyZ7aBc8dEf9';
const PROD = 'https://authentification.sansvisavis.com';
const DONNEES: DonneesMailDemande = { prenom: 'Camille', nom: '_TEST LIEN MASQUÉ', civilite: 'Mme', adresse: '3 rue _TEST LIEN MASQUÉ, 75011 Paris', cles: ['telephone'],
  lien: `${PROD}/complement/${JETON}`, lienArret: `${PROD}/complement/${JETON}/arret`, messagePerso: null, relance: 0, famille: 'logement', bien: null };

beforeEach(() => { oublierSchemaLocation(); base.inserts = []; });

describe('🔴🔴 le masquage, PUR', () => {
  it('le lien du formulaire ET celui de l’arrêt des rappels (le même jeton) : « [lien personnel masqué] » — rien d’autre du texte ne change', () => {
    const texte = texteDemande(DONNEES);
    expect(texte).toContain(`Compléter mon dossier : ${PROD}/complement/${JETON}\n`);
    const garde = masquerLiensPersonnels(texte);
    expect(garde).toContain(`Compléter mon dossier : ${LIEN_PERSONNEL_MASQUE}\n`);
    expect(garde).toContain(`Ne plus recevoir ces rappels : ${LIEN_PERSONNEL_MASQUE}`);
    expect(garde).not.toContain(JETON);
    expect(garde).not.toMatch(/\/complement\//);
    // seuls les liens ont changé
    expect(garde.replaceAll(LIEN_PERSONNEL_MASQUE, 'LIEN')).toBe(texte.replaceAll(`${PROD}/complement/${JETON}/arret`, 'LIEN').replaceAll(`${PROD}/complement/${JETON}`, 'LIEN'));
    // masquer deux fois : le même texte
    expect(masquerLiensPersonnels(garde)).toBe(garde);
  });
  it('n’importe quelle adresse (recette, ce Mac, un tunnel), avec ou sans « /arret » ; les liens de l’agence (le suivi, une pièce) jamais touchés', () => {
    for (const hote of ['http://localhost:3000', 'https://essai-svav.trycloudflare.com', PROD]) {
      expect(masquerLiensPersonnels(`a ${hote}/complement/${JETON} b ${hote}/complement/${JETON}/arret c`)).toBe(`a ${LIEN_PERSONNEL_MASQUE} b ${LIEN_PERSONNEL_MASQUE} c`);
    }
    const agence = `Ouvrir la demande : ${PROD}/admin/location/complements?demande=12\nLa pièce : ${PROD}/api/admin/location/complement?piece=7`;
    expect(masquerLiensPersonnels(agence)).toBe(agence);
    expect(masquerLiensPersonnels('Bonjour,\n\nAucun lien ici.')).toBe('Bonjour,\n\nAucun lien ici.');
  });
});

describe('🔴🔴 garderMailComplement : la copie gardée masque le lien, le mail envoyé le garde', () => {
  it('le texte gardé est masqué ; le mail donné (celui qui part) n’est pas modifié', async () => {
    const texte = texteDemande(DONNEES);
    const mail = { a: ['camille@exemple.test'], objet: 'Votre bien : quelques informations à compléter', texte, html: `<a href="${DONNEES.lien}">Compléter</a>` };
    const avant = JSON.stringify(mail);
    expect(await garderMailComplement({ demandeId: 7, lotId: 9, sorte: 'relance', auteur: null }, mail, { ok: true, a: ['camille@exemple.test'], redirige: false })).toBe(41);
    expect(JSON.stringify(mail)).toBe(avant);
    expect(mail.texte).toContain(`${PROD}/complement/${JETON}`);
    expect(base.inserts).toHaveLength(1);
    expect(base.inserts[0]![10]).toBe(masquerLiensPersonnels(texte));
    expect(String(base.inserts[0]![10])).not.toContain(JETON);
    expect(String(base.inserts[0]![10]).match(/\[lien personnel masqué\]/g)).toHaveLength(2);
    // l'objet, lui, est gardé tel quel (il ne porte aucun lien)
    expect(base.inserts[0]![9]).toBe(mail.objet);
  });
});

describe('🔴🔴 on ne réécrit jamais l’historique : les copies déjà enregistrées restent telles quelles', () => {
  it('aucun code de l’application ne modifie ni n’efface une copie gardée (location_complement_mail : ajout seul, 558)', () => {
    const fichiers = (dossier: string): string[] => readdirSync(dossier).flatMap((n) => {
      const p = path.join(dossier, n);
      if (n === 'node_modules' || n.startsWith('.')) return [];
      return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(n) && !/\.(test|itest)\.tsx?$/.test(n) ? [p] : [];
    });
    const fautifs = fichiers(path.join(process.cwd(), 'app')).filter((f) => /(UPDATE|DELETE FROM)\s+location_complement_mail\b/.test(readFileSync(f, 'utf8')));
    expect(fautifs).toEqual([]);
    const migrations = readdirSync(path.join(process.cwd(), 'db/migrations')).filter((f) => /^\d+_/.test(f) && Number(f.slice(0, 3)) > 558);
    for (const f of migrations) expect(readFileSync(path.join(process.cwd(), 'db/migrations', f), 'utf8'), f).not.toMatch(/(UPDATE|DELETE FROM)\s+location_complement_mail\b/);
  });
});
