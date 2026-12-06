import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  cheminSousDossierInterdit, DOSSIER_INTERDIT_LECTURE, indexerMaillons, peutJoindre, PROFONDEUR_MAX,
  type Maillon,
} from './driveLectureFichier';

/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 LA RÈGLE LA PLUS IMPORTANTE DU LOT, ET LA SEULE QUI NE SE NÉGOCIE PAS.
 *
 * « Documents clients scannés » est l'archive historique du cabinet : des années de pièces d'identité, d'avis
 * d'imposition, de relevés bancaires. « Joindre » y est INTERDIT — joindre, c'est télécharger les octets et les
 * mettre dans un mail qui part sur l'Internet ouvert, sans authentification, vers une adresse tapée à la main.
 * « Insérer un lien », lui, reste permis partout : il ne lit RIEN, et Google appliquera ses propres droits à qui
 * ouvrira le lien.
 *
 * 🔴 ET ON REFUSE QUAND ON NE SAIT PAS. Tous les cas d'incertitude ci-dessous rendent « interdit » : un garde-fou
 * qui laisse passer l'incertain ne garde rien.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

const maillons = (...m: Maillon[]) => indexerMaillons(m);

/** L'arborescence réelle : GESTION LOCATIVE › { Documents clients scannés › 2019 › Dupont | Base de données locative }. */
const DRIVE = maillons(
  { id: 'drive', nom: 'GESTION LOCATIVE', parentId: null },
  { id: 'scan', nom: 'Documents clients scannés', parentId: 'drive' },
  { id: '2019', nom: '2019', parentId: 'scan' },
  { id: 'dupont', nom: 'Dupont', parentId: '2019' },
  { id: 'base', nom: 'Base de données locative', parentId: 'drive' },
  { id: 'bien', nom: '12 rue des Lilas', parentId: 'base' },
);

describe('🔴🔴 « Joindre » sous « Documents clients scannés »', () => {
  it('🔴 INTERDIT, directement dans le dossier', () => {
    const v = peutJoindre('scan', DRIVE);
    expect(v.joindre).toBe(false);
    expect(v.joindre === false && v.motif).toContain(DOSSIER_INTERDIT_LECTURE);
  });

  /** 🔴 UN FICHIER RANGÉ PLUS BAS EST TOUT AUSSI INTERDIT : on remonte la chaîne, on ne regarde pas le dossier immédiat. */
  it('🔴 INTERDIT, à trois niveaux en dessous', () => {
    expect(peutJoindre('dupont', DRIVE).joindre).toBe(false);
    expect(peutJoindre('2019', DRIVE).joindre).toBe(false);
  });

  it('le motif EXPLIQUE, et propose la sortie : le lien', () => {
    const v = peutJoindre('dupont', DRIVE);
    expect(v.joindre === false && v.motif).toContain('lien');
    expect(v.joindre === false && v.motif).toContain('ses propres droits Google');
  });

  it('AUTORISÉ ailleurs dans le même Drive', () => {
    expect(peutJoindre('bien', DRIVE).joindre).toBe(true);
    expect(peutJoindre('base', DRIVE).joindre).toBe(true);
    expect(peutJoindre('drive', DRIVE).joindre).toBe(true);
  });
});

describe('🔴 on refuse quand on ne sait pas', () => {
  it('emplacement absent', () => {
    expect(peutJoindre(null, DRIVE).joindre).toBe(false);
    expect(peutJoindre('', DRIVE).joindre).toBe(false);
  });

  /** Chaîne incomplète : un parent qu'on ne connaît pas peut TRÈS BIEN être le dossier interdit. */
  it('🔴 chaîne de parents INCOMPLÈTE : interdit, pas « probablement bon »', () => {
    const partiel = maillons({ id: 'x', nom: 'Documents', parentId: 'inconnu' });
    const v = peutJoindre('x', partiel);
    expect(v.joindre).toBe(false);
    expect(v.joindre === false && v.motif).toContain('incomplet');
  });

  it('dossier inconnu de l’index', () => {
    expect(peutJoindre('jamais-vu', DRIVE).joindre).toBe(false);
  });

  it('cycle dans l’arborescence : refusé, et sans boucler', () => {
    const cycle = maillons(
      { id: 'a', nom: 'A', parentId: 'b' },
      { id: 'b', nom: 'B', parentId: 'a' },
    );
    const v = peutJoindre('a', cycle);
    expect(v.joindre).toBe(false);
    expect(v.joindre === false && v.motif).toContain('incohérente');
  });

  it('arborescence plus profonde que la borne : refusé, et sans boucler', () => {
    const profond: Maillon[] = [];
    for (let i = 0; i <= PROFONDEUR_MAX + 5; i += 1) {
      profond.push({ id: `n${i}`, nom: `niveau ${i}`, parentId: `n${i + 1}` });
    }
    const v = peutJoindre('n0', indexerMaillons(profond));
    expect(v.joindre).toBe(false);
  });
});

/**
 * 🔴 LE NOM A ÉTÉ TAPÉ À LA MAIN IL Y A DES ANNÉES. Un accent manquant, une majuscule, un espace en trop ne doivent
 * PAS rouvrir la porte : la comparaison se fait sur une forme normalisée.
 */
describe('🔴 le nom du dossier, écrit autrement', () => {
  it('accents, casse et espaces ne contournent pas la règle', () => {
    for (const variante of [
      'Documents clients scannes',
      'DOCUMENTS CLIENTS SCANNÉS',
      'documents clients scannés',
      '  Documents   clients  scannés  ',
      'Documents clients scannés',
    ]) {
      const idx = maillons(
        { id: 'r', nom: 'GESTION LOCATIVE', parentId: null },
        { id: 's', nom: variante, parentId: 'r' },
        { id: 'f', nom: 'sous-dossier', parentId: 's' },
      );
      expect(peutJoindre('f', idx).joindre, variante).toBe(false);
    }
  });

  /** ⚠️ …mais un dossier qui RESSEMBLE sans être le même reste autorisé : la règle vise UN dossier, pas un thème. */
  it('un nom différent n’est PAS bloqué par ressemblance', () => {
    const idx = maillons(
      { id: 'r', nom: 'GESTION LOCATIVE', parentId: null },
      { id: 's', nom: 'Documents clients scannés 2024 (copie)', parentId: 'r' },
    );
    expect(peutJoindre('s', idx).joindre).toBe(true);
  });
});

describe('la même question depuis le CHEMIN affiché', () => {
  it('sert l’écran, qui affiche déjà le chemin', () => {
    expect(cheminSousDossierInterdit(['GESTION LOCATIVE', 'Documents clients scannés', '2019'])).toBe(true);
    expect(cheminSousDossierInterdit(['GESTION LOCATIVE', 'Base de données locative'])).toBe(false);
    expect(cheminSousDossierInterdit([])).toBe(false);
  });
});

describe('garanties STATIQUES', () => {
  it('🔴 module PUR : aucun import, donc rien qui puisse tirer `pg` ni le réseau', () => {
    const src = readFileSync('app/lib/gestion/driveLectureFichier.ts', 'utf8');
    expect(src.split('\n').filter((l) => /^\s*import\b/.test(l))).toEqual([]);
    expect(/fetch\(|query\(|googleapis/.test(src)).toBe(false);
  });

  /** ⚠️ Aucune porte dérobée : un garde-fou qui a un `--force` n'est pas un garde-fou, c'est une convention. */
  it('🔴 aucune option ne contourne la règle', () => {
    const src = readFileSync('app/lib/gestion/driveLectureFichier.ts', 'utf8')
      .split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l.trim())).join('\n');
    expect(/force|bypass|ignorer|sauf si|override/i.test(src)).toBe(false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LE DOSSIER RENOMMÉ. Le garde reconnaît l'archive à son NOM : renommée dans Drive, elle
   ne serait plus reconnue. Déclarée aussi par son IDENTIFIANT (`GESTION_DRIVE_IDS_INTERDITS`), elle reste interdite quel que soit son nom.
   ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
describe('🔴 audit du 06/12/2026 — l’archive renommée dans Drive reste interdite quand son identifiant est déclaré', async () => {
  const { afterEach, vi } = await import('vitest');
  const { idsInterditsDeclares, peutCreerDossier, peutDeposer, situer, VARIABLE_IDS_INTERDITS } = await import('./driveLectureFichier');
  const ID_ARCHIVE = '1AbCdEfGhIjKlMnOpQrStUvWxYz_0123';
  /** La même arborescence, l'archive RENOMMÉE (son identifiant, lui, n'a pas changé). */
  const RENOMME = maillons(
    { id: 'drive', nom: 'GESTION LOCATIVE', parentId: null },
    { id: ID_ARCHIVE, nom: 'Archives clients 2015-2024', parentId: 'drive' },
    { id: '2019', nom: '2019', parentId: ID_ARCHIVE },
    { id: 'dupont', nom: 'Dupont', parentId: '2019' },
    { id: 'base', nom: 'Base de données locative', parentId: 'drive' },
    { id: 'bien', nom: '12 rue des Lilas', parentId: 'base' },
  );
  afterEach(() => { vi.unstubAllEnvs(); });

  it('sans la variable : le garde ne tient qu’au nom (le constat de l’audit) — renommée, l’archive n’est plus reconnue', () => {
    vi.stubEnv(VARIABLE_IDS_INTERDITS, '');
    expect(situer('dupont', RENOMME)).toEqual({ ou: 'dehors' });
  });

  it('🔴 avec la variable : joindre, déposer et créer un dossier sont refusés dans l’archive renommée, à toute profondeur', () => {
    vi.stubEnv(VARIABLE_IDS_INTERDITS, ID_ARCHIVE);
    for (const depart of [ID_ARCHIVE, '2019', 'dupont']) {
      expect(situer(depart, RENOMME)).toEqual({ ou: 'dedans' });
      expect(peutJoindre(depart, RENOMME).joindre).toBe(false);
      expect(JSON.stringify(peutDeposer(depart, RENOMME))).toContain('false');
      expect(JSON.stringify(peutCreerDossier(depart, RENOMME))).toContain('false');
    }
  });

  it('avec la variable : le reste du Drive n’est pas touché, et le nom continue de protéger', () => {
    vi.stubEnv(VARIABLE_IDS_INTERDITS, ID_ARCHIVE);
    expect(situer('bien', RENOMME)).toEqual({ ou: 'dehors' });
    expect(peutJoindre('bien', RENOMME).joindre).toBe(true);
    expect(situer('dupont', DRIVE)).toEqual({ ou: 'dedans' }); // l'arborescence d'origine : reconnue par le nom, comme avant
  });

  it('l’identifiant déclaré protège même si le maillon manque à l’index (chaîne trouée)', () => {
    vi.stubEnv(VARIABLE_IDS_INTERDITS, ID_ARCHIVE);
    expect(situer(ID_ARCHIVE, maillons())).toEqual({ ou: 'dedans' });
  });

  it('plusieurs identifiants, séparés par des virgules ; une valeur qui n’a pas la forme d’un identifiant est ignorée', () => {
    expect([...idsInterditsDeclares({ [VARIABLE_IDS_INTERDITS]: ` ${ID_ARCHIVE} , 0AAbbCCddEEffGGhh_-9 ,, x, ../etc ` })]).toEqual([ID_ARCHIVE, '0AAbbCCddEEffGGhh_-9']);
    expect(idsInterditsDeclares({}).size).toBe(0);
  });
});
