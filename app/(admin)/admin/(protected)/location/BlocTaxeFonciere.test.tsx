// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BlocTaxeFonciere, refusSaisieTf, saisieInitialeTf, saisieTfChangee, type LectureTf, type SaisieTf } from './BlocTaxeFonciere';
import type { LigneTf } from '../../../../lib/location/taxeFonciere';

/**
 * 🔴🔴 Arno (04/12/2026) — LE BLOC « TAXE FONCIÈRE » DU FORMULAIRE DU BIEN : l'année proposée (date du jour simulée), EN ROUGE pendant la période de
 * transition (bulle d'aide, rien de bloqué), modifiable à la main et JAMAIS réécrasée (enregistrement, réouverture), l'historique replié, la confirmation
 * d'une année déjà saisie, l'année obligatoire dès qu'un montant est saisi.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const G = globalThis as { __svavAujourdhui?: string };
let hote: HTMLDivElement;
let root: Root;
let derniere: SaisieTf | null;
beforeEach(() => { hote = document.createElement('div'); document.body.appendChild(hote); root = createRoot(hote); derniere = null; });
afterEach(() => { act(() => { root.unmount(); }); hote.remove(); delete G.__svavAujourdhui; });

const L = (id: number, annee: number, montant: number): LigneTf => ({ id, annee, montant, saisiLe: '04/12/2026', saisiPar: 'Alexandra _TEST', modifieLe: null, modifiePar: null, origine: 'fiche' });
const lecture = (historique: LigneTf[] = []): LectureTf => ({ disponible: true, historique, reglage: { bascule: '09-20', debut: '09-01', fin: '10-31' } });

function Banc({ lotId, l }: { lotId: number | null; l: LectureTf }) {
  const [s, setS] = useState<SaisieTf>(() => saisieInitialeTf(l, G.__svavAujourdhui ?? '2026-12-04'));
  derniere = s;
  return createElement(BlocTaxeFonciere, { lotId, lecture: l, saisie: s, onSaisie: setS, onHistoriqueChange: () => {} });
}
const monter = async (lotId: number | null, l: LectureTf) => { await act(async () => { root.render(createElement(Banc, { lotId, l })); }); };
const annee = () => hote.querySelector('[data-tf-annee="fiche"] input') as HTMLInputElement;
const montant = () => hote.querySelector('[data-tf-montant="fiche"] input') as HTMLInputElement;
const taper = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('l’année proposée et la période de transition (date du jour simulée)', () => {
  it('le 15/09/2026 : 2025 proposée, EN ROUGE, avec la bulle d’aide — rien n’est bloqué', async () => {
    G.__svavAujourdhui = '2026-09-15';
    await monter(null, lecture());
    expect(annee().value).toBe('2025');
    expect(annee().classList.contains('tf-annee-transition')).toBe(true);
    expect(annee().title).toBe('Période de transition : vérifiez l’année de l’avis.');
    expect(hote.querySelector('[data-tf-historique-creation]')?.textContent).toBe('Historique : il s’enrichit après l’enregistrement du bien.');
    // 🔴 (Arno, 04/12/2026, accord explicite) la légende sous les champs est retirée — rien d'autre
    expect(hote.textContent).not.toContain('Facultatif. L’échéance de l’avis se règle');
    // le libellé du montant : sa propre zone (toute la largeur), séparée du champ ; l'exemple lisible en entier
    expect(hote.querySelector('[data-tf-montant="fiche"] .tf-montant-libelle')?.textContent).toBe('Montant de la dernière taxe foncière connue');
    expect(montant().placeholder).toBe('ex. 1 250');
    // 🔴 (Arno, 04/12/2026) l'intitulé « Montant » juste au-dessus du champ, dans sa colonne (comme « Année de l'avis » au-dessus de l'année)
    const colonne = hote.querySelector('[data-tf-montant="fiche"] .tf-montant-colonne') as HTMLElement;
    expect(colonne.querySelector('[data-tf-montant-intitule]')?.textContent).toBe('Montant');
    expect(colonne.firstElementChild?.hasAttribute('data-tf-montant-intitule')).toBe(true);
    expect(colonne.querySelector('input')).toBe(montant());
  });
  it('le 04/12/2026 : 2026 proposée, affichage normal (ni rouge ni bulle)', async () => {
    G.__svavAujourdhui = '2026-12-04';
    await monter(null, lecture());
    expect(annee().value).toBe('2026');
    expect(annee().classList.contains('tf-annee-transition')).toBe(false);
    expect(annee().title).toBe('');
  });
  it('🔴 une année modifiée à la main reste en rouge pendant la transition, et n’est jamais réécrasée', async () => {
    G.__svavAujourdhui = '2026-10-02';
    await monter(null, lecture());
    expect(annee().value).toBe('2026');
    await taper(annee(), '2024');
    expect(annee().value).toBe('2024');
    expect(annee().classList.contains('tf-annee-transition')).toBe(true);
    expect(derniere?.annee).toBe('2024');
  });
});

describe('la réouverture d’un bien : la dernière taxe connue, telle qu’enregistrée', () => {
  it('🔴 l’année saisie à la main (2025, enregistrée) revient telle quelle, même si l’année proposée serait 2026', async () => {
    G.__svavAujourdhui = '2026-12-04';
    await monter(7, lecture([L(1, 2024, 900), L(2, 2025, 950.5)]));
    expect(annee().value).toBe('2025');
    expect(montant().value).toBe('950,50');
  });
  it('l’historique : replié sur « Historique (2 années) », déplié au clic, chaque ligne corrigeable, « + Ajouter une année »', async () => {
    G.__svavAujourdhui = '2026-12-04';
    await monter(7, lecture([L(1, 2024, 900), L(2, 2025, 950)]));
    const titre = hote.querySelector('[data-tf-historique-titre]') as HTMLButtonElement;
    expect(titre.textContent).toContain('Historique (2 années)');
    expect(hote.querySelector('[data-tf-ligne]')).toBeNull();
    await act(async () => { titre.click(); });
    expect([...hote.querySelectorAll('[data-tf-ligne]')].map((x) => x.getAttribute('data-tf-ligne'))).toEqual(['2025', '2024']);
    expect(hote.querySelector('[data-tf-corriger="2024"]')).not.toBeNull();
    await act(async () => { (hote.querySelector('[data-tf-ajouter]') as HTMLButtonElement).click(); });
    // l'ajout propose l'année du jour selon la bascule, modifiable
    expect((hote.querySelector('[data-tf-ligne-saisie="ajout"] [data-tf-annee] input') as HTMLInputElement).value).toBe('2026');
  });
  it('🔴 une année qui existe déjà (autre montant) : la case de confirmation ; sans elle, l’enregistrement est refusé', async () => {
    G.__svavAujourdhui = '2026-12-04';
    const l = lecture([L(1, 2024, 900), L(2, 2025, 950)]);
    await monter(7, l);
    await taper(annee(), '2024');
    await taper(montant(), '910');
    expect(hote.querySelector('[data-tf-confirmer]')?.textContent).toContain('L’année 2024 existe déjà (900,00 €)');
    expect(refusSaisieTf(derniere!, l.historique, '2026-12-04')).toContain('cochez la confirmation');
    expect(refusSaisieTf({ ...derniere!, confirmer: true }, l.historique, '2026-12-04')).toBeNull();
  });
});

describe('les règles de la saisie du haut', () => {
  it('montant vide : rien à écrire, rien de bloqué ; montant saisi sans année : refusé ; la saisie changée seulement si le montant ou l’année change', () => {
    expect(refusSaisieTf({ montant: '', annee: '', confirmer: false }, [], '2026-12-04')).toBeNull();
    expect(refusSaisieTf({ montant: '980', annee: '', confirmer: false }, [], '2026-12-04')).toContain('obligatoire');
    const init = { montant: '950,00', annee: '2025', confirmer: false };
    expect(saisieTfChangee(init, init)).toBe(false);
    expect(saisieTfChangee({ ...init, montant: '960' }, init)).toBe(true);
    expect(saisieTfChangee({ ...init, annee: '2026' }, init)).toBe(true);
    expect(saisieTfChangee({ ...init, montant: '' }, init)).toBe(false);
  });
});
