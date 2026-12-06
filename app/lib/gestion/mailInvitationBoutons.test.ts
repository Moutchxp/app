import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mailTache, momentRdv, noteLiens, type ContenuMailTache } from './mailTache';
import { expirationEffective, SQL_EXPIRATION_LIEN, titreLienRefuse, verdictLien } from './acceptationTache';

/* ══ 🔴🔴 Arno (06/12/2026) — mails d'invitation : boutons en pleine largeur, note exacte, liens jamais valables après le rendez-vous ══════════════ */
// Le cas du mail d'essai : rendez-vous le vendredi 11/12/2026 à 14 h (Paris = UTC+1), durée du réglage 7 jours (13/12 à 0 h 34).
const RDV = '2026-12-11T13:00:00.000Z';
const C: ContenuMailTache = {
  sorte: 'invitation', destinataire: 'Arnaud Jorel', expediteur: 'JB Pons', demandeLe: '2026-12-06T07:00:00Z',
  jour: '2026-12-11', heure: '14:00', dureeMinutes: 60, titre: 'Pré-visite EDL de sortie', notes: null, adresse: '1 rue du Préavis de Test (FICTIF)',
  contacts: [], invites: [{ libelle: 'Arnaud Jorel', statut: 'en_attente', moi: true }], pieces: [],
  liens: { accepter: 'https://x/tache/reponse?j=A&d=accepter', refuser: 'https://x/tache/reponse?j=A&d=refuser', expireLe: RDV, rdvLe: RDV },
};

describe('boutons « Accepter » / « Refuser » : le gabarit commun, en pleine largeur, l’un sous l’autre', () => {
  const html = mailTache(C).html;
  const zone = html.slice(html.indexOf('data-boutons-action'));
  it('deux tableaux du gabarit (un par bouton, donc l’un SOUS l’autre), pleine largeur de la colonne du mail', () => {
    const tableaux = zone.match(/<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:100%;[^"]*" data-bouton-mail="">/g);
    expect(tableaux).toHaveLength(2);
    expect(tableaux![0]).toContain('margin:0 0 10px'); // le petit espace entre les deux
    expect(html).not.toMatch(/display:inline-block/);
  });
  it('« Accepter » en vert en haut, « Refuser » en rouge clair dessous ; fonds en attribut ET en style (Gmail sombre)', () => {
    expect(zone.indexOf('>Accepter</a>')).toBeLessThan(zone.indexOf('>Refuser</a>'));
    expect(zone).toContain('bgcolor="#2e7d32" style="background-color:#2e7d32;border-radius:10px"');
    expect(zone).toContain('bgcolor="#fbeceb" style="background-color:#fbeceb;border:1px solid #e3a3a1;border-radius:10px"');
    expect(zone).toMatch(/color:#a30402;[^"]*background-color:#fbeceb">Refuser<\/a>/);
  });
  it('déplacement d’une mission acceptée (maintien) : le seul « Refuser », au même gabarit', () => {
    const h = mailTache({ ...C, maintien: true, deplacement: { jour: '2026-12-10', heure: '10:00', dureeMinutes: 60 } }).html;
    const z = h.slice(h.indexOf('data-boutons-action'));
    expect(z.match(/data-bouton-mail=""/g)).toHaveLength(1);
    expect(z).toContain('>Refuser</a>');
    expect(z).not.toContain('>Accepter</a>');
  });
  it('relance après déplacement (« Tâche déplacée ») : les deux boutons, même gabarit', () => {
    const h = mailTache({ ...C, deplacement: { jour: '2026-12-10', heure: '10:00', dureeMinutes: 60 } }).html;
    expect(h.slice(h.indexOf('data-boutons-action')).match(/data-bouton-mail=""/g)).toHaveLength(2);
  });
  it('un seul fabricant de bouton dans le mail des tâches : le gabarit commun', () => {
    const src = readFileSync(new URL('./mailTache.ts', import.meta.url), 'utf8');
    expect(src).toContain("from '../email/boutonMail'");
    expect(src).not.toMatch(/display:inline-block;padding/);
  });
});

describe('la note sous les boutons dit le vrai', () => {
  it('jamais « servent une seule fois »', () => {
    for (const c of [C, { ...C, maintien: true }]) {
      const m = mailTache(c);
      expect(m.texte + m.html).not.toMatch(/seule fois/);
    }
  });
  it('rendez-vous avant la durée du réglage : on répond jusqu’au rendez-vous, refus possible jusque-là', () => {
    expect(noteLiens(C)).toBe('Ces liens sont personnels. Vous pouvez répondre jusqu’au rendez-vous, le vendredi 11 décembre 2026 à 14 h 00 ; '
      + 'même après avoir accepté, vous pourrez encore refuser jusque-là. Aucune connexion n’est demandée : votre réponse n’est enregistrée qu’après « Confirmer ».');
    expect(mailTache(C).html).toContain('jusqu’au rendez-vous, le vendredi 11 décembre 2026 à 14 h 00');
    expect(mailTache(C).texte).toContain('jusqu’au rendez-vous, le vendredi 11 décembre 2026 à 14 h 00');
  });
  it('durée du réglage plus courte : la date appliquée, puis le refus jusqu’au rendez-vous', () => {
    const n = noteLiens({ ...C, liens: { ...C.liens!, expireLe: '2026-12-09T23:34:00.000Z' } });
    expect(n).toContain('Vous pouvez répondre jusqu’au 10 décembre 2026 à 0 h 34 ; si vous acceptez, vous pourrez encore refuser jusqu’au rendez-vous, le vendredi 11 décembre 2026 à 14 h 00.');
  });
  it('mail de maintien : le seul refus', () => {
    expect(noteLiens({ ...C, maintien: true })).toBe('Ce lien est personnel. Vous pourrez refuser jusqu’au rendez-vous, le vendredi 11 décembre 2026 à 14 h 00. '
      + 'Aucune connexion n’est demandée : votre refus n’est enregistré qu’après « Confirmer ».');
  });
  it('sans heure : la fin de la journée', () => {
    expect(momentRdv('2026-12-11', null)).toBe('le vendredi 11 décembre 2026 (jusqu’à la fin de la journée)');
  });
});

describe('durée de validité : le plus tôt entre la durée du réglage et l’heure du rendez-vous', () => {
  it('le cas du mail d’essai : 13/12 à 0 h 34 ramené au 11/12 à 14 h', () => {
    expect(expirationEffective('2026-12-12T23:34:00.000Z', RDV)).toBe(RDV);
    expect(expirationEffective('2026-12-09T23:34:00.000Z', RDV)).toBe('2026-12-09T23:34:00.000Z');
    expect(expirationEffective(null, RDV)).toBe(RDV);
  });
  it('rendez-vous déplacé : l’expiration suit la NOUVELLE heure (plus tôt comme plus tard, dans la durée du réglage)', () => {
    const duree = '2026-12-12T23:34:00.000Z';
    expect(expirationEffective(duree, '2026-12-10T09:00:00.000Z')).toBe('2026-12-10T09:00:00.000Z');
    expect(expirationEffective(duree, '2026-12-11T16:00:00.000Z')).toBe('2026-12-11T16:00:00.000Z');
    // en SQL : calculée à CHAQUE lecture, sur la date COURANTE de la tâche (t.jour, t.heure) — jamais figée à l'envoi
    expect(SQL_EXPIRATION_LIEN.replace(/\s+/g, ' ')).toContain("LEAST(d.expire_le, ((t.jour + coalesce(t.heure, time '23:59:59')) AT TIME ZONE 'Europe/Paris'))");
    const repo = readFileSync(new URL('./mailTacheRepo.ts', import.meta.url), 'utf8');
    expect(repo.match(/\$\{SQL_EXPIRATION_LIEN\} AS expire_le/g)).toHaveLength(2); // la date du mail = celle du serveur
  });
  it('lien refusé après l’heure du rendez-vous (« Ce rendez-vous est passé »), même si la durée court encore', () => {
    const d = { statut: 'en_attente', destinataireId: 3, expireLe: '2026-12-12T23:34:00.000Z', utiliseLe: null, limite: RDV };
    expect(verdictLien(d, 'a_faire', 3, new Date('2026-12-11T12:59:00Z'))).toEqual({ ok: true });
    const v = verdictLien(d, 'a_faire', 3, new Date('2026-12-11T13:00:00Z'));
    expect(v.ok ? null : v.cause).toBe('rdv_passe');
    expect(titreLienRefuse('rdv_passe')).toBe('Ce rendez-vous est passé');
  });
});
