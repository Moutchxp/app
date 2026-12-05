// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ModaleComplement, type ProprietaireModale, type ResultatModale } from './ModaleComplement';

/**
 * 🔴🔴 Arno (05/12/2026) — la modale « Il manque des informations » : la civilité du destinataire (à choisir si elle manque, jamais demandée au
 * propriétaire), rien de masqué quand un verrou du socle subsiste (boutons grisés, raison à côté), chaque annexe incomplète en bloc à part (intitulé
 * rouge, « À demander » cochée par défaut), DPE et PNO chacun sur sa ligne.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const clic = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const rendre = async (o: { proprietaires: ProprietaireModale[]; manquesBien?: string[]; bloquants?: string[] }) => {
  const onValider = vi.fn<(r: ResultatModale) => void>();
  await act(async () => {
    root.render(createElement(ModaleComplement, { objet: 'le bien', bloquants: o.bloquants ?? [], manquesBien: o.manquesBien ?? ['copropriete'], proprietaires: o.proprietaires,
      disponible: true, motifIndisponible: null, copieA: null, enCours: false, onAnnuler: () => {}, onValider }));
  });
  await calmer();
  return onValider;
};
const SANS_CIVILITE: ProprietaireModale = { cle: 'id-1', id: 1, nom: 'Bercier', prenom: 'Paul', civilite: null, manques: [], emails: ['arnaud.jorel@gmail.com'] };

describe('① la civilité du destinataire', () => {
  it('absente de la fiche : à choisir (Monsieur, Madame, Société) ; l’envoi est grisé et dit pourquoi ; choisie : elle part avec la demande', async () => {
    const f = await rendre({ proprietaires: [SANS_CIVILITE] });
    expect($('[data-civilite-a-choisir]')?.textContent).toContain('Civilité du propriétaire');
    expect([...document.querySelectorAll('[data-civilite]')].map((x) => (x as HTMLInputElement).dataset.civilite)).toEqual(['M.', 'Mme', 'Sté']);
    expect(($('[data-complement-envoyer]') as HTMLButtonElement).disabled).toBe(true);
    expect($('[data-pourquoi-pas-envoi]')?.textContent).toBe('Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.');
    await clic($('[data-civilite="Mme"]'));
    expect(($('[data-complement-envoyer]') as HTMLButtonElement).disabled).toBe(false);
    await clic($('[data-complement-envoyer]'));
    expect(f.mock.calls[0]![0].envoi).toMatchObject({ destinataire: 'id-1', email: 'arnaud.jorel@gmail.com', civilite: 'Mme' });
  });
  it('déjà sur la fiche (« M. », « Mme et M. », « SCI ») : rien à choisir, elle ne repart pas', async () => {
    for (const civilite of ['M.', 'Mme et M.', 'SCI']) {
      const f = await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite }] });
      expect($('[data-civilite-a-choisir]')).toBeNull();
      await clic($('[data-complement-envoyer]'));
      expect(f.mock.calls[0]![0].envoi?.civilite).toBeNull();
    }
  });
});

describe('⑥c un verrou du socle : rien n’est masqué', () => {
  it('la liste des manques, le destinataire, le rythme restent ; les deux boutons sont AFFICHÉS mais grisés, la raison juste à côté', async () => {
    const f = await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite: 'M.' }], bloquants: ['L’adresse du logement est obligatoire'], manquesBien: ['copropriete', 'annexe_x0_cave_etage'] });
    expect($('[data-bloquants]')?.textContent).toContain('L’adresse du logement est obligatoire');
    expect($('[data-resume-manques]')).not.toBeNull();
    expect($('[data-envoi]')).not.toBeNull();
    expect($('[data-rythme]')).not.toBeNull();
    expect($('[data-email-destinataire]')?.textContent).toContain('arnaud.jorel@gmail.com');
    expect(($('[data-complement-sans-envoi]') as HTMLButtonElement).disabled).toBe(true);
    expect(($('[data-complement-envoyer]') as HTMLButtonElement).disabled).toBe(true);
    expect($('[data-pourquoi-pas-envoi]')?.textContent).toBe('Renseignez d’abord l’adresse du logement.');
    expect($('[data-complement-annuler]')?.textContent).toBe('Revenir au formulaire');
    expect(f).not.toHaveBeenCalled();
  });
  it('⑥d sans e-mail valide : le bouton dit précisément ce qui manque', async () => {
    await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite: 'M.', emails: [] }] });
    expect($('[data-pourquoi-pas-envoi]')?.textContent).toBe('Ce propriétaire n’a pas d’adresse e-mail : saisissez-en une valide pour envoyer la demande.');
  });
});

describe('④ les annexes incomplètes, ⑤ DPE et PNO', () => {
  it('chaque annexe : un bloc à part, intitulé rouge, « À demander au propriétaire » cochée ; ses rubriques partent dans la demande', async () => {
    const f = await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite: 'M.' }],
      manquesBien: ['annexe_x0_autre_adresse', 'annexe_x0_autre_etage', 'annexe_x1_parking_parkingType'] });
    const blocs = [...document.querySelectorAll('[data-bloc-bien]')] as HTMLElement[];
    expect(blocs.map((b) => [b.dataset.blocBien, b.querySelector('[data-intitule-annexe]')?.textContent])).toEqual([
      ['annexe_x0', '◆ Annexe — Autre'], ['annexe_x1', '◆ Annexe — Parking']]);
    expect(blocs.every((b) => (b.querySelector('[data-demander]') as HTMLInputElement).checked)).toBe(true);
    // l'adresse de l'annexe : l'auto-complétion interne, intitulé rouge au-dessus
    // l'intitulé rouge une seule fois : sur le bloc (pas répété au-dessus du champ d'adresse)
    expect(blocs[0]!.querySelectorAll('[data-intitule-annexe], [data-intitule-adresse]').length).toBe(1);
    expect(blocs[0]!.querySelector('.cab-enveloppe input')).not.toBeNull();
    await clic($('[data-complement-envoyer]'));
    expect(f.mock.calls[0]![0].envoi?.champs).toEqual(['annexe_x0_autre_adresse', 'annexe_x0_autre_etage', 'annexe_x1_parking_parkingType']);
  });
  it('décocher une annexe la retire de la demande (les autres restent)', async () => {
    const f = await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite: 'M.' }], manquesBien: ['annexe_x0_cave_etage', 'annexe_x1_parking_etage'] });
    await clic($('[data-demander="bien-annexe_x0"]'));
    await clic($('[data-complement-envoyer]'));
    expect(f.mock.calls[0]![0].envoi?.champs).toEqual(['annexe_x1_parking_etage']);
  });
  it('DPE et PNO : chacun sur sa ligne, ses deux champs ensemble ; époque et chauffage sur la leur', async () => {
    await rendre({ proprietaires: [{ ...SANS_CIVILITE, civilite: 'M.' }], manquesBien: ['epoqueConstruction', 'chauffage', 'dpeClasse', 'dpeDate', 'assurancePno', 'pnoDateAnniversaire'] });
    const r = [...document.querySelectorAll('[data-bloc-bien="caracteristiques"] [data-rangee]')] as HTMLElement[];
    expect(r.map((x) => [x.dataset.rangee, x.querySelector('.cpl-rangee-titre')?.textContent ?? null, x.querySelectorAll('.cplm-champ').length]))
      .toEqual([['construction', null, 2], ['dpe', 'DPE', 2], ['pno', 'Assurance propriétaire non occupant (PNO)', 2]]);
  });
});
