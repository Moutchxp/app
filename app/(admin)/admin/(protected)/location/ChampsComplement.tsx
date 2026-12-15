'use client';

import { intituleAdresse, LIBELLE_AUCUN_EQUIPEMENT, LIBELLE_PAS_DE_DIGICODE, lireCleAnnexe, morceauxLibelle, PARTIES_ADRESSE, SUFFIXE_AUCUN, type DescripteurChamp }
  from '../../../../lib/location/complement/catalogue';
import { ChampAdresseBan } from '../gestion/ChampAdresseBan';
import { ListeChoix } from './ListeChoix';
import { SaisieClavier } from '../_composants/SaisieClavier';
import { clavierDuChamp } from '../../../../lib/location/claviers';
import { aConfirmer, sorteConfirmation, SUFFIXE_CONFIRME } from '../../../../lib/location/saisiesAConfirmer';
import { BoutonRdc, type SaisieAConfirmer } from './ConfirmationSaisie';

/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — UN CHAMP, DANS LA MODALE (Arno, 05/12/2026) ══════════════════════════════════════════════════════════════════
 * La MÊME structure et les MÊMES classes `cpl-*` que la page du propriétaire (`lib/location/complement/rendu.ts`, `champHtml`) : ce que le
 * collaborateur voit dans la modale est ce que le propriétaire verra sur sa page. Ici les champs sont contrôlés (la saisie de l'agence).
 * (Seule différence : une liste fermée est ici la liste VERTE de la tuile Location — `ListeChoix` —, la page du propriétaire, sans script, a
 * celle du navigateur.)
 * Valeurs : des chaînes, comme les champs d'un formulaire (« oui » / « non », « 41,8 », « AAAA-MM-JJ ») ; une adresse : `<cle>_<partie>`.
 */
export function ChampComplement({ d, valeurs, onChange, prefixe = 'cplm' }: {
  d: DescripteurChamp; valeurs: Readonly<Record<string, string>>; onChange: (nom: string, valeur: string) => void; prefixe?: string;
}) {
  const val = (nom: string): string => valeurs[nom] ?? '';
  const id = `${prefixe}-${d.cle}`;
  const aide = d.aide !== undefined ? <small className="cpl-aide">{d.aide}</small> : null;
  // 🔴 (Arno, 05/12/2026) l'intitulé dans SON élément (alignement des champs côte à côte), « ordinaire » en ROUGE
  const libelle = <span className="cpl-libelle" id={`${id}-libelle`}><Libelle texte={d.libelle} /></span>;
  switch (d.type) {
    case 'ouiNon':
      return (
        <div className="cpl-champ" role="group" aria-labelledby={`${id}-libelle`} data-champ={d.cle}>
          {libelle}
          <div className="cpl-pilules">
            {(d.options ?? []).map((o) => (
              <label key={o.valeur}>
                <input type="radio" name={id} value={o.valeur} checked={val(d.cle) === o.valeur} onChange={() => onChange(d.cle, o.valeur)}
                  onClick={() => { if (val(d.cle) === o.valeur) onChange(d.cle, ''); }} />
                <span>{o.libelle}</span>
              </label>
            ))}
          </div>
          {aide}
        </div>
      );
    case 'equipements': {
      // 🔴🔴 (Arno, 14/12/2026) les équipements à entretenir : une case chacun, et « Aucun » (les mêmes pilules que la page du propriétaire)
      const aucun = `${d.cle}${SUFFIXE_AUCUN}`;
      return (
        <div className="cpl-champ cpl-champ--equipements" role="group" aria-labelledby={`${id}-libelle`} data-champ={d.cle}>
          {libelle}
          <div className="cpl-pilules cpl-cases">
            {(d.options ?? []).map((o) => (
              <label key={o.valeur}><input type="checkbox" checked={val(`${d.cle}_${o.valeur}`) === '1'}
                onChange={(e) => { onChange(`${d.cle}_${o.valeur}`, e.target.checked ? '1' : ''); if (e.target.checked) onChange(aucun, ''); }} /><span>{o.libelle}</span></label>
            ))}
            <label className="cpl-cases-aucun"><input type="checkbox" checked={val(aucun) === '1'}
              onChange={(e) => { onChange(aucun, e.target.checked ? '1' : ''); if (e.target.checked) for (const o of d.options ?? []) onChange(`${d.cle}_${o.valeur}`, ''); }} />
              <span>{LIBELLE_AUCUN_EQUIPEMENT}</span></label>
          </div>
          {aide}
        </div>
      );
    }
    case 'liste':
      // la liste VERTE de la tuile Location (jamais de <select> natif ici) ; la page du propriétaire, sans script, garde la liste du navigateur
      return (
        <div className="cpl-champ" data-champ={d.cle}>{libelle}
          <ListeChoix options={(d.options ?? []).map((o) => ({ id: o.valeur, libelle: o.libelle }))} valeur={val(d.cle)} vide="— Choisir —" libelle={d.libelle}
            classe="cpl-liste" onChange={(v) => onChange(d.cle, v)} donnees={{ 'data-choix-complement': d.cle }} />
          {aide}
        </div>
      );
    case 'adresse': {
      // 🔴🔴 (Arno, 05/12/2026) l'auto-complétion INTERNE habituelle (Base Adresse Nationale) ; l'adresse n'est retenue que CHOISIE dans la liste
      // (le serveur la revérifie dans la Base Adresse Nationale) ; l'intitulé ROUGE dit de quelle adresse il s'agit.
      const choisie = val(`${d.cle}_choisie`) === '1';
      const saisie = val(`${d.cle}_saisie`);
      return (
        <fieldset className="cpl-champ cpl-champ--adresse" data-champ={d.cle}>
          {/* une annexe : son bloc porte déjà l'intitulé rouge (jamais deux fois) */}
          <legend>{lireCleAnnexe(d.cle) === null && <span className="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ </span>{intituleAdresse(d.cle)}</span>}
            <span className="cpl-libelle-adresse">{d.libelle}</span></legend>
          <ChampAdresseBan id={id} valeur={saisie} verifiee={choisie} exemple="ex. 12 rue de la Paix, 75002 Paris"
            onChange={(v) => { onChange(`${d.cle}_saisie`, v); onChange(`${d.cle}_choisie`, ''); for (const p of PARTIES_ADRESSE) onChange(`${d.cle}_${p}`, ''); }}
            onChoisir={(c) => { onChange(`${d.cle}_voie`, c.voie); onChange(`${d.cle}_codePostal`, c.codePostal); onChange(`${d.cle}_commune`, c.commune);
              onChange(`${d.cle}_saisie`, [c.voie, [c.codePostal, c.commune].filter(Boolean).join(' ')].filter(Boolean).join(', ')); onChange(`${d.cle}_choisie`, '1'); }} />
          {saisie.trim() !== '' && !choisie && <small className="cpl-erreur" data-adresse-non-choisie>Choisissez l’adresse dans la liste proposée.</small>}
          {aide}
        </fieldset>
      );
    }
    default: {
      const type = d.type === 'date' ? 'date' : d.type === 'email' ? 'email' : d.type === 'telephone' ? 'tel' : 'text';
      const extra = d.type === 'entier' ? { inputMode: 'numeric' as const, maxLength: 2 } : d.type === 'nombre' ? { inputMode: 'decimal' as const, maxLength: 12 }
        : d.type === 'email' ? { maxLength: 254 } : d.type === 'telephone' ? { maxLength: 20 }
          // 🔴🔴 (Arno, 15/12/2026) la date de clôture des comptes : « JJ/MM »
          : d.type === 'jourMois' ? { maxLength: 5, placeholder: 'ex. 31/12' } : { maxLength: d.max ?? 100 };
      const champ = (
        <label className="cpl-champ" htmlFor={id} data-champ={d.cle}>{libelle}
          {/* 🔴 (Arno, 05/12/2026) le clavier adapté : chiffres (+ « ABC »), téléphone, ou notre pavé « 0-9 + A-F » (digicode, porte, place) */}
          {sorteConfirmation(d.cle) === 'etage' ? (
            // 🔴 (Arno, 05/12/2026) l'étage : le bouton rapide « RDC », à côté du champ
            <span className="loc-etage-ligne">
              <SaisieClavier clavier={clavierDuChamp(d.cle, d.type)}><input id={id} type={type} value={val(d.cle)} onChange={(e) => onChange(d.cle, e.target.value)} {...extra} /></SaisieClavier>
              <BoutonRdc onChoisir={(v) => onChange(d.cle, v)} />
            </span>
          ) : <SaisieClavier clavier={clavierDuChamp(d.cle, d.type)}><input id={id} type={type} value={val(d.cle)} onChange={(e) => onChange(d.cle, e.target.value)} {...extra} /></SaisieClavier>}
          {aide}
        </label>
      );
      if (d.type !== 'digicode') return champ;
      // 🔴🔴 (Arno, 14/12/2026) le digicode d'UNE entrée : le code, OU « Pas de digicode » (la case hors du libellé du champ)
      const aucun = `${d.cle}${SUFFIXE_AUCUN}`;
      return (
        <div className="cpl-digicode-entree" data-digicode-entree={d.cle}>
          {champ}
          <label className="cpl-aucun"><input type="checkbox" checked={val(aucun) === '1'}
            onChange={(e) => { onChange(aucun, e.target.checked ? '1' : ''); if (e.target.checked) onChange(d.cle, ''); }} /> <span>{LIBELLE_PAS_DE_DIGICODE}</span></label>
        </div>
      );
    }
  }
}

/** Une valeur saisie pour ce champ (une adresse : CHOISIE dans la liste, ses trois parties posées) ? PUR. */
export function champRempli(d: DescripteurChamp, valeurs: Readonly<Record<string, string>>): boolean {
  if (d.type === 'adresse') return valeurs[`${d.cle}_choisie`] === '1' && PARTIES_ADRESSE.every((p) => (valeurs[`${d.cle}_${p}`] ?? '').trim() !== '');
  // 🔴 (14/12/2026) « Pas de digicode » / « Aucun » comptent pour une réponse ; les équipements : au moins une case
  if (valeurs[`${d.cle}${SUFFIXE_AUCUN}`] === '1') return true;
  if (d.type === 'equipements') return (d.options ?? []).some((o) => valeurs[`${d.cle}_${o.valeur}`] === '1');
  return (valeurs[d.cle] ?? '').trim() !== '';
}

/** Les valeurs à ENVOYER : sans les marques d'écran d'une adresse (la frappe, le « choisie »), et sans une adresse tapée mais pas choisie. PUR. */
export function valeursAEnvoyer(valeurs: Readonly<Record<string, string>>): Record<string, string> {
  const nonChoisies = new Set(Object.keys(valeurs).filter((k) => k.endsWith('_saisie')).map((k) => k.slice(0, -'_saisie'.length)).filter((c) => valeurs[`${c}_choisie`] !== '1'));
  return Object.fromEntries(Object.entries(valeurs).filter(([k]) => !k.endsWith('_saisie') && !k.endsWith('_choisie')
    && ![...nonChoisies].some((c) => k.startsWith(`${c}_`))));
}

/** 🔴🔴 (Arno, 05/12/2026) les saisies d'étage et de digicode d'un ensemble de valeurs (modale, suivi) : à confirmer si elles sont inhabituelles. PUR. */
export function saisiesAConfirmerDe(valeurs: Readonly<Record<string, string>>, prefixe: string): SaisieAConfirmer[] {
  return Object.entries(valeurs).flatMap(([k, v]) => {
    const sorte = sorteConfirmation(k);
    return sorte === null || v.trim() === '' ? [] : [{ sorte, valeur: v, champ: () => (typeof document === 'undefined' ? null : document.getElementById(`${prefixe}-${k}`)) }];
  });
}
/** Les valeurs à envoyer avec l'indicateur de confirmation (`<clé>_confirme` = « 1 ») de chaque étage / digicode inhabituel — confirmé dans la modale. PUR. */
export function avecConfirmations(valeurs: Readonly<Record<string, string>>): Record<string, string> {
  const r: Record<string, string> = { ...valeurs };
  for (const [k, v] of Object.entries(valeurs)) { const s = sorteConfirmation(k); if (s !== null && aConfirmer(s, v)) r[`${k}${SUFFIXE_CONFIRME}`] = '1'; }
  return r;
}

/** 🔴 (Arno, 05/12/2026) un intitulé dont le mot « ordinaire » est en ROUGE (lisible en Clair et en Sombre). */
export function Libelle({ texte }: { texte: string }) {
  return <>{morceauxLibelle(texte).map((m, i) => (m.rouge ? <span key={i} className="cpl-ordinaire" style={{ color: 'var(--color-svv-red)', fontWeight: 800 }}>{m.texte}</span> : <span key={i}>{m.texte}</span>))}</>;
}
