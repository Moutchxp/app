import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026) l'alerte « envoi non abouti » : ses mots (PURS), et son chemin — le SMTP de la surveillance, jamais la file d'envoi.
 */
const envoyerAlerte = vi.fn(async () => undefined);
const lireConfigEmail = vi.fn();
vi.mock('../email', () => ({
  envoyerAlerte: (...a: unknown[]) => envoyerAlerte(...(a as [])),
  lireConfigEmail: () => lireConfigEmail(),
  obtenirTransporteur: () => ({ transporteur: 'factice' }),
}));

const { alerterEnvoiNonAbouti, texteAlerteNonAbouti } = await import('./alerteEnvoiNonAbouti');

const BASE = {
  cle: '42-1765960000000-abcdefgh', brouillonId: 42, motif: 'limite' as const, essais: 21, depuis: '2026-12-17T08:30:00.000Z',
  objet: 'Relance de loyer', libelle: null, auteur: 'collegue', resultat: 'marque', maintenant: new Date('2026-12-17T08:41:00.000Z'),
};

describe('texteAlerteNonAbouti — les mots', () => {
  it('brouillon marqué : objet avec le numéro, cause, auteur, heure de Paris, essais, objet du mail, où le retrouver, la clé', () => {
    const { sujet, corps } = texteAlerteNonAbouti(BASE);
    expect(sujet).toBe('[SVAV serveur] Envoi non abouti — brouillon n° 42');
    expect(corps).toContain('Cause : le serveur n’a pas répondu pendant 10 minutes.');
    expect(corps).toContain('Qui : collegue. Premier échec : 17/12/2026 09:30 (21 tentatives).');
    expect(corps).toContain('Objet : « Relance de loyer ».');
    expect(corps).toContain('Brouillon n° 42 : marqué « envoi non abouti », en tête de la liste des brouillons');
    expect(corps).toContain('Clé d’envoi : 42-1765960000000-abcdefgh.');
    expect(corps).toContain('Signalé le 17/12/2026 09:41.');
    expect(corps).not.toMatch(/@/); // jamais une adresse
  });

  it('fenêtre fermée, sans brouillon (20 %), une seule tentative, sans objet ni heure', () => {
    const { sujet, corps } = texteAlerteNonAbouti({ ...BASE, brouillonId: null, motif: 'onglet_ferme', essais: 1, depuis: null, objet: null, libelle: 'locataire n° 1', resultat: 'sans_brouillon' });
    expect(sujet).toBe('[SVAV serveur] Envoi non abouti — locataire n° 1');
    expect(corps).toContain('Cause : la fenêtre a été fermée pendant l’attente du serveur.');
    expect(corps).toContain('heure inconnue (1 tentative).');
    expect(corps).toContain('Objet : (sans objet).');
    expect(corps).toContain('Sans brouillon (locataire n° 1) : à renvoyer depuis l’écran d’origine.');
  });

  it('migration 572 absente : le corps le dit', () => {
    expect(texteAlerteNonAbouti({ ...BASE, resultat: 'sans_schema' }).corps).toContain('marque impossible (migration 572 absente)');
  });
});

describe('alerterEnvoiNonAbouti — le chemin', () => {
  beforeEach(() => { envoyerAlerte.mockClear(); lireConfigEmail.mockReset(); });

  it('SMTP configuré : UN mail au destinataire de la surveillance, depuis MAIL_FROM', async () => {
    lireConfigEmail.mockReturnValue({ host: 'smtp.exemple.test', port: 465, user: 'u', pass: 'p', from: 'noreply@exemple.test' });
    const avant = process.env.SURVEILLANCE_DESTINATAIRE;
    process.env.SURVEILLANCE_DESTINATAIRE = 'exploitant@exemple.test';
    try {
      expect(await alerterEnvoiNonAbouti(BASE)).toBe(true);
    } finally { if (avant === undefined) delete process.env.SURVEILLANCE_DESTINATAIRE; else process.env.SURVEILLANCE_DESTINATAIRE = avant; }
    expect(envoyerAlerte).toHaveBeenCalledTimes(1);
    const [transporteur, from, m] = envoyerAlerte.mock.calls[0] as unknown as [unknown, string, { to: string; sujet: string; corps: string }];
    expect(transporteur).toEqual({ transporteur: 'factice' });
    expect(from).toBe('noreply@exemple.test');
    expect(m.to).toBe('exploitant@exemple.test');
    expect(m.sujet).toBe('[SVAV serveur] Envoi non abouti — brouillon n° 42');
  });

  it('SMTP non configuré : rien ne part, `false`, un avertissement — jamais une exception', async () => {
    lireConfigEmail.mockReturnValue(null);
    const avert = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try { expect(await alerterEnvoiNonAbouti(BASE)).toBe(false); } finally { avert.mockRestore(); }
    expect(envoyerAlerte).not.toHaveBeenCalled();
  });
});
