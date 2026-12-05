import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 18h04, point 4) — « DEMANDE AU PROPRIÉTAIRE » : SEULEMENT EN « DATE À RENSEIGNER », AU(X) PROPRIÉTAIRE(S), TEXTE EXACT ════════
 * Base simulée : rien n'est écrit ni envoyé.
 */
const h = vi.hoisted(() => ({ occupations: 1 }));
vi.mock('../db/client', () => ({ query: async (s: string) => {
  const t = s.replace(/\s+/g, ' ');
  if (t.includes('SELECT count(*)::text AS n FROM gestion_annuaire_occupation')) return { rows: [{ n: String(h.occupations) }] };
  if (t.includes('AS pid, nullif(btrim(coalesce(c.valeur_brute, c.valeur))')) return { rows: [{ pid: '40', adresse: 'proprio@exemple.test' }, { pid: '41', adresse: 'indiv@exemple.test' }] };
  return { rows: [] };
}, withTransaction: async () => undefined }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
const M = await import('./mailEntretien');
const { refusMailEntretien } = await import('./mailEntretienRepo');
const ADR = '1 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
const sansDate = (id: number, sorte: 'chaudiere' | 'ramonage' | 'autre' = 'chaudiere', nom: string | null = null) => ({ entretienId: id, sorte, nom, dateAnniversaire: null, periodiciteMois: 12, issueDUneRealisation: false });

describe('🔴🔴 le texte EXACT d’Arno', () => {
  it('objet « Entretien de votre bien — {entretiens} — date du dernier entretien, {adresse} » ; {liste} = « — {entretien} » pour chaque entretien sans date', () => {
    const l = { echeances: [sansDate(1), sansDate(2, 'ramonage'), { ...sansDate(3), dateAnniversaire: '2027-01-01' }] };
    const t = M.texteModeleEntretien('p_demande', { logement: ADR, echeances: M.echeancesDuModele('p_demande', l, '2026-12-01'), aujourdhui: '2026-12-01' });
    expect(t.objet).toBe(`Entretien de votre bien — Chaudière et Ramonage — date du dernier entretien, ${ADR}`);
    expect(t.texte).toBe([
      `Dans le cadre de la gestion de votre bien situé ${ADR}, nous assurons le suivi de l’entretien périodique de ses équipements.`, // 🔴 (20h56)
      'Équipements concernés : Chaudière et Ramonage',
      'Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer, pour chacun :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.',
      'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien.',
      'Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la transmettre en réponse à ce mail : nous la conserverons dans le dossier de votre bien.',
      'Nous vous remercions par avance de votre retour et restons à votre disposition pour tout complément d’information.',
    ].join('\n\n'));
    expect(M.texteModeleEntretien('p_demande', { logement: ADR, echeances: [sansDate(4, 'autre', '_TEST VMC')], aujourdhui: '2026-12-01' }).objet)
      .toBe(`Entretien de votre bien — _TEST VMC — date du dernier entretien, ${ADR}`);
  });
});

describe('🔴🔴 le serveur : seulement en « Date à renseigner », seulement vers un propriétaire', () => {
  it('proposée en « Date à renseigner » seule ; refusée dans les autres catégories et vers un locataire', () => {
    expect(['date_a_renseigner', 'depasse', 'alerte', 'a_venir', 'a_jour'].map((c) => M.demandeProposee(c as never))).toEqual([true, false, false, false, false]);
    expect(M.refusModeleHorsReserve('p_demande', null, 'proprietaire', 'date_a_renseigner')).toBeNull();
    for (const c of ['depasse', 'alerte', 'a_venir', 'a_jour', null])
      expect(M.refusModeleHorsReserve('p_demande', null, 'proprietaire', c as never), String(c)).toMatch(/n’est plus en « Date à renseigner »/);
    expect(M.refusModeleHorsReserve('p_demande', null, 'locataire', 'date_a_renseigner')).toMatch(/s’adresse au propriétaire du bien, or ce mail part à un locataire/);
  });
  it('la marque : la ligne du locataire ET le propriétaire destinataire, pour ce modèle seulement', () => {
    expect(M.marqueEntretien({ lotId: 7, locataireId: 3, proprietaireId: 40, modele: 'p_demande' })).toEqual({ lotId: 7, locataireId: 3, proprietaireId: 40, modele: 'p_demande' });
    expect(M.marqueEntretien({ lotId: 7, locataireId: 3, proprietaireId: 40, modele: 'rappel' })).toBeNull();
  });
  it('le propriétaire d’un bien LOUÉ reçoit la demande ; un seul propriétaire par mail ; sans l’option : refusé comme avant', async () => {
    h.occupations = 1;
    expect(await refusMailEntretien(7, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test'], { memeLoue: true })).toBeNull();
    expect(await refusMailEntretien(7, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test', 'indiv@exemple.test'], { memeLoue: true })).toMatch(/./);
    expect(await refusMailEntretien(7, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test'])).toMatch(/n’est plus vacant/);
  });
  it('la route d’envoi : la catégorie DU MOMENT du bien, l’option « bien loué », le lien gardé sur la ligne d’où part le mail', () => {
    const r = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    expect(r).toContain("const demandeProprio = entretien.modele !== null && (MODELES_VERS_PROPRIETAIRES.includes(entretien.modele) || (persoE !== undefined && persoE.cle.startsWith('p_') && entretien.locataireId !== undefined));"); // 🔴 (19h48) + les « Suite à appel » au propriétaire ; 🔴 (03/12/2026) + un modèle ajouté au propriétaire
    expect(r).toContain('{ memeLoue: demandeProprio, reponse }'); // 🔴 (03/12/2026) + la réponse relue (choix a)
    expect(r).toContain("const horsReserve = refusModeleBiblio('entretiens', entretien.modele, { reserveEntretien: reserve, pour: dest.sorte, categorieEntretien: demandeProprio || (persoE ?? biblioE.modeles.find((m) => m.cle === entretien.modele && !m.supprime))?.reserve === 'demande' ? await categorieDuBien(entretien.lotId) : null }, biblioE);"); // 🔴 (03/12/2026) le refus d'origine, avec la bibliothèque du suivi (🔴 04/12/2026 : la catégorie ACTUELLE d'un modèle d'origine)
    expect(r).toContain('const ligne = entretien.locataireId !== undefined ? { locataireId: entretien.locataireId } : { proprietaireId: dest.id };');
    expect(readFileSync('db/migrations/534_location_mail_entretien_demande_proprietaire.sql', 'utf8')).toContain("'p_demande'));");
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h48, point 1) « Suite à appel » AU PROPRIÉTAIRE, recherche d’information : textes EXACTS', () => {
  const es = [sansDate(1), sansDate(2, 'ramonage')];
  it('« Suite à appel — échange (propriétaire) »', () => {
    const t = M.texteModeleEntretien('p_info_echange', { logement: ADR, echeances: es, aujourdhui: '2026-12-01' });
    expect(t.objet).toBe(`Suite à notre échange téléphonique — entretien de votre bien — Chaudière et Ramonage — ${ADR}`);
    expect(t.texte).toBe([
      'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
      `Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, deux informations concernant l’entretien de votre bien situé ${ADR}.`, // 🔴 (20h56)
      'Équipements concernés : Chaudière et Ramonage',
      'Pour chacun, merci de nous indiquer :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.',
      'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien.',
      'Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la joindre : nous la conserverons dans le dossier de votre bien. Ces informations nous permettront de nous assurer auprès de vos locataires du respect de leurs obligations d’entretien.',
      'Nous restons à votre disposition pour tout complément d’information.',
    ].join('\n\n'));
  });
  it('« Suite à appel — message laissé (propriétaire) »', () => {
    const t = M.texteModeleEntretien('p_info_message', { logement: ADR, echeances: es, aujourdhui: '2026-12-01' });
    expect(t.objet).toBe(`Entretien de votre bien — Chaudière et Ramonage — suite à notre appel, ${ADR}`);
    expect(t.texte).toBe([
      'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
      `Notre appel concernait le suivi de l’entretien périodique de votre bien situé ${ADR}.`, // 🔴 (20h56)
      'Équipements concernés : Chaudière et Ramonage',
      'Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer, pour chacun, en réponse à ce mail :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.',
      'Ce suivi est fait dans votre intérêt. Un équipement régulièrement entretenu préserve la sécurité des occupants et la bonne conservation de votre bien. En cas de sinistre, le justificatif d’entretien facilite également le règlement du dossier.',
      'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien. Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la transmettre : nous la conserverons dans le dossier de votre bien.',
      'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.',
    ].join('\n\n'));
  });
  it('le serveur : vers un propriétaire en « Date à renseigner » seulement ; vers un locataire, ou ailleurs : refusé ; la marque porte la ligne ET le propriétaire', () => {
    for (const m of ['p_info_echange', 'p_info_message'] as const) {
      expect(M.refusModeleHorsReserve(m, null, 'proprietaire', 'date_a_renseigner'), m).toBeNull();
      expect(M.refusModeleHorsReserve(m, null, 'locataire', 'date_a_renseigner'), m).toMatch(/s’adresse au propriétaire du bien, or ce mail part à un locataire/);
      expect(M.refusModeleHorsReserve(m, 'urgence', 'proprietaire', 'depasse'), m).toMatch(/n’est plus en « Date à renseigner »/);
      expect(M.marqueEntretien({ lotId: 7, locataireId: 3, proprietaireId: 40, modele: m })).toEqual({ lotId: 7, locataireId: 3, proprietaireId: 40, modele: m });
    }
    // l'inverse : la version locataire vers un propriétaire est refusée
    expect(M.refusModeleHorsReserve('appel_echange', null, 'proprietaire', 'date_a_renseigner')).toMatch(/s’adresse à un locataire/);
    // le lien envoi ↔ ligne : enregistrées sous la clé de leur libellé (aucune migration)
    expect([M.modeleEnregistre('p_info_echange'), M.modeleEnregistre('p_info_message'), M.modeleEnregistre('rappel')]).toEqual(['p_appel_echange', 'p_appel_message', 'rappel']);
    expect(readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8')).toContain("const demandeProprio = entretien.modele !== null && (MODELES_VERS_PROPRIETAIRES.includes(entretien.modele) || (persoE !== undefined && persoE.cle.startsWith('p_') && entretien.locataireId !== undefined));");
  });
  it('la proposition après « Noter un appel » : au propriétaire d’un bien loué, la version « recherche d’information » ; injoignable : rien ; sinon inchangé', () => {
    expect(['joint', 'promet_facture', 'messagerie', 'injoignable'].map((r) => M.modeleSuiteAppel(r, 'proprietaire', true))).toEqual(['p_info_echange', 'p_info_echange', 'p_info_message', null]);
    expect(['joint', 'messagerie'].map((r) => M.modeleSuiteAppel(r, 'proprietaire'))).toEqual(['p_appel_echange', 'p_appel_message']); // bien vacant
    expect(['joint', 'messagerie'].map((r) => M.modeleSuiteAppel(r, 'locataire', true))).toEqual(['appel_echange', 'appel_message']);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h56) les équipements et la demande SÉPARÉS : un équipement (singulier), et la ligne en gras', () => {
  const un = [sansDate(1)];
  const paragraphes = (cle: 'p_demande' | 'p_info_echange' | 'p_info_message') => M.texteModeleEntretien(cle, { logement: ADR, echeances: un, aujourdhui: '2026-12-01' }).texte.split('\n\n');
  it('« Demande au propriétaire » avec un seul équipement', () => {
    expect(paragraphes('p_demande').slice(0, 3)).toEqual([`Dans le cadre de la gestion de votre bien situé ${ADR}, nous assurons le suivi de l’entretien périodique de ses équipements.`,
      'Équipement concerné : Chaudière',
      'Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.']);
  });
  it('« Suite à appel — échange (propriétaire) » avec un seul équipement', () => {
    expect(paragraphes('p_info_echange').slice(1, 4)).toEqual([`Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, deux informations concernant l’entretien de votre bien situé ${ADR}.`,
      'Équipement concerné : Chaudière', 'Merci de nous indiquer :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.']);
  });
  it('« Suite à appel — message laissé (propriétaire) » avec un seul équipement', () => {
    expect(paragraphes('p_info_message').slice(1, 4)).toEqual([`Notre appel concernait le suivi de l’entretien périodique de votre bien situé ${ADR}.`,
      'Équipement concerné : Chaudière',
      'Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer en réponse à ce mail :\n— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.']);
  });
  it('trois équipements : « Chaudière, Ramonage et Adoucisseur » ; la ligne en GRAS dans la version HTML seulement ; les autres mails sans gras', async () => {
    expect(M.ligneEquipementsConcernes([sansDate(1), sansDate(2, 'ramonage'), sansDate(3, 'autre', 'Adoucisseur')])).toBe('Équipements concernés : Chaudière, Ramonage et Adoucisseur');
    const { brouillonMailSyndic } = await import('../gestion/mailSyndic');
    const c = brouillonMailSyndic({ objet: 'O', surlignage: null, corps: 'Bonjour,\n\nÉquipement concerné : Chaudière\n\nMerci.' }, {}, ['Équipement concerné : Chaudière']);
    expect(c.corpsHtml).toContain('<p><strong>Équipement concerné : Chaudière</strong></p>');
    expect(c.corps).toContain('Équipement concerné : Chaudière');
    expect(brouillonMailSyndic({ objet: 'O', surlignage: null, corps: 'Équipement concerné : Chaudière' }, {}).corpsHtml).not.toContain('<strong>');
    expect(M.MODELES_AVEC_EQUIPEMENTS).toEqual(['p_demande', 'p_info_echange', 'p_info_message']);
  });
  it('les modèles locataire (et Rappels / Urgence, et les biens vacants) ne portent pas cette ligne', () => {
    for (const m of [...M.MODELES_ENTRETIEN, ...M.MODELES_PROPRIETAIRE])
      expect(M.texteModeleEntretien(m.cle, { logement: ADR, echeances: [{ ...sansDate(1), dateAnniversaire: '2026-11-20' }], aujourdhui: '2026-12-01', rang: 3 }).texte, m.cle).not.toMatch(/Équipements? concernés? :/);
  });
});
