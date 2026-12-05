'use client';

import { PARTIES_ADRESSE, type DescripteurChamp } from '../../../../lib/location/complement/catalogue';
import { ListeChoix } from './ListeChoix';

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
  switch (d.type) {
    case 'ouiNon':
      return (
        <fieldset className="cpl-champ" data-champ={d.cle}>
          <legend>{d.libelle}</legend>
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
        </fieldset>
      );
    case 'liste':
      // la liste VERTE de la tuile Location (jamais de <select> natif ici) ; la page du propriétaire, sans script, garde la liste du navigateur
      return (
        <div className="cpl-champ" data-champ={d.cle}><span>{d.libelle}</span>
          <ListeChoix options={(d.options ?? []).map((o) => ({ id: o.valeur, libelle: o.libelle }))} valeur={val(d.cle)} vide="— Choisir —" libelle={d.libelle}
            classe="cpl-liste" onChange={(v) => onChange(d.cle, v)} donnees={{ 'data-choix-complement': d.cle }} />
          {aide}
        </div>
      );
    case 'adresse':
      return (
        <fieldset className="cpl-champ" data-champ={d.cle}>
          <legend>{d.libelle}</legend>
          <div className="cpl-adresse">
            {PARTIES_ADRESSE.map((p) => (
              <label key={p} className="cpl-champ" htmlFor={`${id}-${p}`}>{p === 'voie' ? 'N° et voie' : p === 'codePostal' ? 'Code postal' : 'Commune'}
                <input id={`${id}-${p}`} type="text" value={val(`${d.cle}_${p}`)} onChange={(e) => onChange(`${d.cle}_${p}`, e.target.value)}
                  {...(p === 'codePostal' ? { inputMode: 'numeric' as const, maxLength: 5 } : { maxLength: p === 'voie' ? 200 : 100 })} />
              </label>
            ))}
          </div>
          {aide}
        </fieldset>
      );
    default: {
      const type = d.type === 'date' ? 'date' : d.type === 'email' ? 'email' : d.type === 'telephone' ? 'tel' : 'text';
      const extra = d.type === 'entier' ? { inputMode: 'numeric' as const, maxLength: 2 } : d.type === 'nombre' ? { inputMode: 'decimal' as const, maxLength: 12 }
        : d.type === 'email' ? { maxLength: 254 } : d.type === 'telephone' ? { maxLength: 20 } : { maxLength: d.max ?? 100 };
      return (
        <label className="cpl-champ" htmlFor={id} data-champ={d.cle}>{d.libelle}
          <input id={id} type={type} value={val(d.cle)} onChange={(e) => onChange(d.cle, e.target.value)} {...extra} />
          {aide}
        </label>
      );
    }
  }
}

/** Une valeur saisie pour ce champ (une adresse : ses trois parties, au moins une) ? PUR. */
export function champRempli(d: DescripteurChamp, valeurs: Readonly<Record<string, string>>): boolean {
  if (d.type === 'adresse') return PARTIES_ADRESSE.some((p) => (valeurs[`${d.cle}_${p}`] ?? '').trim() !== '');
  return (valeurs[d.cle] ?? '').trim() !== '';
}
