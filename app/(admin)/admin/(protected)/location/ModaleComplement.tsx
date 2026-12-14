'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BLOCS_BIEN_PRINCIPAL, CATALOGUE, descripteur, groupesRubriques, lireCleAnnexe, rangees, TITRE_IDENTITE_INTERNE, type BlocComplement, type DescripteurChamp } from '../../../../lib/location/complement/catalogue';
import type { Famille } from '../../../../lib/location/bienComplet';
import { CIVILITES_CHOIX, CSS_CHAMPS_COMPLEMENT, sorteCivilite } from '../../../../lib/location/complement/style';
import { useVerrouDefilement } from '../_composants/verrouDefilement';
import { avecConfirmations, ChampComplement, champRempli, saisiesAConfirmerDe, valeursAEnvoyer } from './ChampsComplement';
import { CSS_CONFIRMATION_SAISIE, useConfirmationsSaisie } from './ConfirmationSaisie';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { ListeChoix } from './ListeChoix';
import { CSS_AGO_CONNUES, EnteteAgoConnues } from './EnteteAgoConnues';
import type { AgoConnues } from '../../../../lib/location/complement/agoConnues';

/**
 * ══ 🔴🔴 LA MODALE « COMPLÉTER LE DOSSIER » À L'ENREGISTREMENT (Arno, 05/12/2026 ; remplace « Il manque des informations ») ══════════════════════
 *
 * a. Le résumé de ce qui manque (et, en rouge, ce qui BLOQUE l'enregistrement : le socle).
 * b. Chaque information manquante se remplit ici ; une information remplie n'est plus envoyable au propriétaire.
 * c. Les blocs encore incomplets, tels que dans le formulaire, chacun avec « À demander au propriétaire » COCHÉE par défaut (seuls les champs
 *    envoyables) ; les autres : « À compléter par l'agence ».
 * d. UN destinataire parmi les propriétaires (jamais plusieurs) : il ne reçoit que SES champs d'identité et ceux du bien. Sans e-mail : on le
 *    saisit ici ; sans e-mail valide, « Enregistrer et envoyer » est inactif et dit pourquoi.
 * e. Le rythme (chaque jour … une fois par semaine) et le nombre maximum de relances (1 … sans limite) ; par défaut tous les 2 jours, 5 relances.
 * f. Un message personnel facultatif.
 * g. « Annuler » (rien n'est enregistré) · « Valider sans envoyer » · « Enregistrer et envoyer la demande au propriétaire ».
 */
export interface ProprietaireModale {
  /** clé stable dans la modale (« id-12 », « carte-0 ») */
  cle: string;
  id: number | null;
  nom: string;
  prenom: string | null;
  /** ses champs d'identité manquants (prenom, adresseResidence, telephone, email) */
  manques: string[];
  emails: string[];
  /** 🔴 (Arno, 05/12/2026) la civilité de la fiche (« M. », « Mme », « Sté »…) ; absente : à choisir ici avant d'envoyer */
  civilite?: string | null;
}

export interface ResultatModale {
  valeursBien: Record<string, string>;
  identites: { cle: string; valeurs: Record<string, string> }[];
  envoi: null | { destinataire: string; email: string; champs: string[]; rythmeJours: number; relancesMax: number | null; message: string; civilite: string | null };
}

export const RYTHMES_LIBELLES: [number, string][] = [[1, 'Chaque jour'], [2, 'Tous les 2 jours'], [3, 'Tous les 3 jours'], [4, 'Tous les 4 jours'],
  [5, 'Tous les 5 jours'], [6, 'Tous les 6 jours'], [7, 'Une fois par semaine']];
export const PLAFONDS: [string, string][] = [...Array.from({ length: 10 }, (_, i): [string, string] => [String(i + 1), `${i + 1} relance${i > 0 ? 's' : ''} au maximum`]),
  ['sans_limite', 'Sans limite']];
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** Les manques qui ne se remplissent PAS dans la modale (composants dédiés du formulaire) : dits, à compléter dans le formulaire. */
/** 🔴 (05/12/2026) les données qui ont leur propre écriture dans le formulaire (syndic, digicode, taxe foncière, entretien) : demandables, remplies dans le formulaire. */
const DANS_LE_FORMULAIRE = new Set(['syndic', 'entretien', 'digicode', 'taxeFonciereMontant', 'taxeFonciereAnnee']);

export function ModaleComplement({ objet, bloquants, manquesBien, proprietaires, disponible, motifIndisponible, copieA, enCours, onAnnuler, onValider, famille = null,
  proposees = [], ago = null }: {
  /**
   * 🔴🔴 (Arno, 14/12/2026) ce qui se PROPOSE même quand rien n'y manque — les deux AGO (« On doit pouvoir cocher les deux ») : une case chacune, jamais
   * cochée d'office (une AGO qui MANQUE, elle, l'est)
   */
  proposees?: readonly string[];
  /** 🔴🔴 (Arno, 14/12/2026) les AGO connues de la COPROPRIÉTÉ, en tête du bloc AGO ; `null` : rien à dire */
  ago?: AgoConnues | null;
  /** 🔴 (Arno, 05/12/2026) la famille choisie dans le formulaire : l'intitulé de l'encart du bien (« Logement loué », « Local loué », « Parking loué ») */
  famille?: Famille | null;
  /** ce qu'on enregistre : « le bien », « le propriétaire », « le propriétaire et le bien » */
  objet: string;
  bloquants: string[];
  manquesBien: string[];
  proprietaires: ProprietaireModale[];
  disponible: boolean; motifIndisponible: string | null;
  copieA: string | null;
  enCours: boolean;
  onAnnuler: () => void;
  onValider: (r: ResultatModale) => void;
}) {
  useVerrouDefilement();
  const idTitre = useId();
  const premier = useRef<HTMLButtonElement | null>(null);
  const annulerRef = useRef(onAnnuler);
  useEffect(() => { annulerRef.current = onAnnuler; }, [onAnnuler]);
  useEffect(() => {
    premier.current?.focus();
    // 🔴 (05/12/2026) Échap dans la modale de confirmation (étage, digicode) ne ferme qu'elle
    const touche = (e: KeyboardEvent): void => { if (e.key === 'Escape' && document.querySelector('[data-modale-issue]') === null) { e.stopImmediatePropagation(); annulerRef.current(); } };
    window.addEventListener('keydown', touche, true);
    return () => window.removeEventListener('keydown', touche, true);
  }, []);

  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [identite, setIdentite] = useState<Record<string, Record<string, string>>>({});
  const [demander, setDemander] = useState<Record<string, boolean>>({});
  const avecEmail = proprietaires.find((p) => p.emails.length > 0);
  const [destinataire, setDestinataire] = useState<string | null>(avecEmail?.cle ?? proprietaires[0]?.cle ?? null);
  const [emailSaisi, setEmailSaisi] = useState('');
  const [emailChoisi, setEmailChoisi] = useState<string | null>(null);
  const [rythme, setRythme] = useState(2);
  const [plafond, setPlafond] = useState('5');
  const [message, setMessage] = useState('');
  const [civiliteChoisie, setCiviliteChoisie] = useState<Record<string, string>>({});

  const coche = (cle: string): boolean => demander[cle] !== false;
  const dest = proprietaires.find((p) => p.cle === destinataire) ?? null;
  // L'e-mail : celui choisi parmi les siens ; sans aucun, celui saisi ici (ou dans le bloc d'identité de la modale).
  const emailSaisiIdentite = dest !== null ? (identite[dest.cle]?.email ?? '').trim() : '';
  const email = dest === null ? '' : dest.emails.length > 0 ? (emailChoisi !== null && dest.emails.includes(emailChoisi) ? emailChoisi : dest.emails[0]!)
    : (emailSaisi.trim() || emailSaisiIdentite);
  const emailValide = EMAIL.test(email) && email.length <= 254;

  // Les manques du bien, par bloc, après la saisie de la modale.
  const champsBien = useMemo(() => manquesBien.map((c) => descripteur(c)).filter((d): d is DescripteurChamp => d !== undefined), [manquesBien]);
  const restantsBien = champsBien.filter((d) => !champRempli(d, valeurs));
  /* 🔴🔴 (Arno, 14/12/2026) LE BLOC « ASSEMBLÉE GÉNÉRALE (AGO) » : DEUX cases indépendantes, cochables ensemble — « Dernière AGO » et « Prochaine AGO (si
     elle est connue) ». Une AGO qui MANQUE est cochée d'office (et se remplit aussi ici) ; une AGO seulement proposée se coche à la main. */
  const proposeesAgo = useMemo(() => proposees.filter((c) => descripteur(c)?.bloc === 'ago' && !manquesBien.includes(c)), [proposees, manquesBien]);
  const caseAgo = (cle: string): string => `ago-${cle}`;
  const cocheAgo = (cle: string): boolean => (manquesBien.includes(cle) ? demander[caseAgo(cle)] !== false : demander[caseAgo(cle)] === true);
  // 🔴 (Arno, 05/12/2026) chaque ANNEXE incomplète est un bloc à part (intitulé rouge « Annexe — Parking »…), sa case « À demander » cochée par défaut
  // 🔴🔴 (Arno, 05/12/2026) le bien principal : UN encart (« Logement loué »…), sous-groupes discrets ; UNE case « À demander » par bloc (plus de case par champ)
  const blocsBien = useMemo(() => groupesRubriques([...manquesBien, ...proposeesAgo], { famille }).filter((b) => b.bloc !== 'identite'), [manquesBien, proposeesAgo, famille]);
  // le résumé ne dit que ce qui MANQUE (une AGO seulement proposée n'y figure pas)
  const blocsManques = useMemo(() => groupesRubriques(manquesBien, { famille }).filter((b) => b.bloc !== 'identite'), [manquesBien, famille]);
  const groupeDe = (d: DescripteurChamp): string => { const a = lireCleAnnexe(d.cle); return a !== null ? `annexe_${a.repere}` : BLOCS_BIEN_PRINCIPAL.includes(d.bloc) ? 'bien' : d.bloc; };
  const envoyablesBien = [
    ...restantsBien.filter((d) => d.envoyable && (d.bloc === 'ago' ? cocheAgo(d.cle) : coche(`bien-${groupeDe(d)}`))).map((d) => d.cle),
    ...proposeesAgo.filter((c) => descripteur(c)?.envoyable === true && cocheAgo(c)),
  ];
  const identiteDest = dest === null ? [] : dest.manques.filter((c) => {
    const d = descripteur(c);
    return d !== undefined && d.envoyable && coche(`id-${dest.cle}`) && !champRempli(d, identite[dest.cle] ?? {})
      // l'e-mail saisi pour envoyer la demande n'est plus à demander
      && !(c === 'email' && emailValide);
  });
  const champsEnvoi = [...identiteDest, ...envoyablesBien];
  const agence = [
    ...restantsBien.filter((d) => !d.envoyable).map((d) => d.libelle),
    ...proprietaires.flatMap((p) => (p.cle === destinataire && coche(`id-${p.cle}`) ? [] : p.manques
      .map((c) => descripteur(c)).filter((d): d is DescripteurChamp => d !== undefined && !champRempli(d, identite[p.cle] ?? {}))
      .map((d) => `${d.libelle} (${[p.prenom, p.nom].filter(Boolean).join(' ')})`))),
  ];
  const resume = [
    ...proprietaires.filter((p) => p.manques.length > 0).map((p) => `${TITRE_IDENTITE_INTERNE} ${[p.prenom, p.nom].filter(Boolean).join(' ')} : ${p.manques.map((c) => minus(descripteur(c)?.libelle ?? c)).join(', ')}`),
    ...blocsManques.map((b) => `${b.titre} : ${b.champs.map((d) => minus(d.libelle)).join(', ')}`),
  ];
  const nbManques = champsBien.length + proprietaires.reduce((n, p) => n + p.manques.length, 0);

  // 🔴 (Arno, 05/12/2026) la civilité du destinataire : sans elle (fiche vide ou illisible), à choisir ici ; elle sera enregistrée sur sa fiche
  const civiliteManque = dest !== null && sorteCivilite(dest.civilite ?? null, dest.nom) === 'inconnue';
  const civiliteEnvoi = dest !== null && civiliteManque ? (civiliteChoisie[dest.cle] ?? null) : null;
  // 🔴🔴 (Arno, 05/12/2026) RIEN N'EST MASQUÉ : un verrou du socle grise les boutons, et la raison est écrite juste à côté
  const raisonBloquante = raisonDuSocle(bloquants);
  const pourquoiPasEnvoi = raisonBloquante
    ?? (!disponible ? (motifIndisponible ?? 'La page sécurisée n’est pas en service.')
      : dest === null ? 'Choisissez le propriétaire destinataire.'
        : !emailValide ? (dest.emails.length === 0 ? 'Ce propriétaire n’a pas d’adresse e-mail : saisissez-en une valide pour envoyer la demande.' : 'Adresse e-mail non valide.')
          : civiliteManque && civiliteEnvoi === null ? 'Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.'
            : champsEnvoi.length === 0 ? 'Aucune information à demander : cochez « À demander au propriétaire » sur au moins un bloc.' : null);

  const resultat = (envoi: boolean): ResultatModale => ({
    // 🔴 (Arno, 05/12/2026) l'étage inhabituel confirmé : son indicateur part avec la valeur (le formulaire ne le redemande pas)
    valeursBien: avecConfirmations(valeursAEnvoyer(Object.fromEntries(Object.entries(valeurs).filter(([, v]) => v.trim() !== '')))),
    identites: Object.entries(identite).map(([cle, v]) => ({ cle, valeurs: valeursAEnvoyer(Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim() !== ''))) }))
      .filter((x) => Object.keys(x.valeurs).length > 0),
    envoi: envoi && dest !== null ? { destinataire: dest.cle, email, champs: champsEnvoi, rythmeJours: rythme, relancesMax: plafond === 'sans_limite' ? null : Number(plafond), message,
      civilite: civiliteEnvoi } : null,
  });

  // 🔴🔴 (Arno, 05/12/2026) un étage inhabituel saisi ici se CONFIRME d'abord (modale « Modifier » / « Confirmer »)
  const { demander: demanderConfirmation, modale: modaleConfirmation } = useConfirmationsSaisie();
  const valider = async (envoi: boolean): Promise<void> => {
    if (!(await demanderConfirmation(saisiesAConfirmerDe(valeursAEnvoyer(Object.fromEntries(Object.entries(valeurs).filter(([, v]) => v.trim() !== ''))), 'cplm')))) return;
    onValider(resultat(envoi));
  };
  const caseDemander = (cle: string, mot = 'À demander au propriétaire') => (
    <label className="cplm-demander"><input type="checkbox" checked={coche(cle)} onChange={(e) => setDemander((x) => ({ ...x, [cle]: e.target.checked }))} data-demander={cle} /> {mot}</label>
  );
  let numero = 0;
  const pastille = () => <span className="cpl-pastille" aria-hidden="true">{++numero}</span>;

  const contenu = (
    <div className="cplm-voile" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onAnnuler(); }}>
      <style>{CSS_CHAMPS_COMPLEMENT + CSS_CHAMP_ADRESSE + CSS_MODALE_COMPLEMENT + CSS_CONFIRMATION_SAISIE + CSS_AGO_CONNUES}</style>
      {modaleConfirmation}
      <div className="cplm" role="dialog" aria-modal="true" aria-labelledby={idTitre} data-modale-complement>
        <h2 id={idTitre} className="cplm-titre">Il manque des informations</h2>
        <div className="cplm-corps">
          {bloquants.length > 0 && (
            <section className="cplm-bloquant" role="alert" data-bloquants>
              <p><strong>Impossible d’enregistrer {objet} sans :</strong></p>
              <ul>{bloquants.map((b) => <li key={b}>{b}</li>)}</ul>
              <p>Revenez au formulaire pour les renseigner (ils sont signalés en rouge).</p>
            </section>
          )}
          {nbManques > 0 && (
            <section className="cplm-resume" data-resume-manques>
              <p><strong>{nbManques === 1 ? '1 information manque' : `${nbManques} informations manquent`}</strong> — vous pouvez les remplir ici, ou les demander au propriétaire.</p>
              <ul>{resume.map((r) => <li key={r}>{r}</li>)}</ul>
            </section>
          )}
          {proprietaires.filter((p) => p.manques.length > 0).map((p) => {
            const estDest = p.cle === destinataire;
            return (
              <section key={p.cle} className="cpl-bloc" data-bloc-identite={p.cle}>
                <h3>{pastille()}{TITRE_IDENTITE_INTERNE} — {[p.prenom, p.nom].filter(Boolean).join(' ')}</h3>
                {estDest ? caseDemander(`id-${p.cle}`) : <p className="cplm-note">À compléter par l’agence : la demande ne part qu’à un seul propriétaire, et il ne reçoit que ses propres informations.</p>}
                <div className="cpl-grille">
                  {p.manques.map((c) => descripteur(c)).filter((d): d is DescripteurChamp => d !== undefined).map((d) => (
                    <ChampComplement key={d.cle} d={d} prefixe={`cplm-${p.cle}`} valeurs={identite[p.cle] ?? {}}
                      onChange={(nom, v) => setIdentite((x) => ({ ...x, [p.cle]: { ...(x[p.cle] ?? {}), [nom]: v } }))} />
                  ))}
                </div>
              </section>
            );
          })}
          {blocsBien.map((b) => {
            // 🔴🔴 (Arno, 14/12/2026) le bloc AGO : l'en-tête des AGO connues de la copropriété, puis UNE case par AGO
            if (b.bloc === 'ago') return (
              <section key={b.groupe} className="cpl-bloc" data-bloc-bien={b.groupe}>
                <h3>{pastille()}{b.titre}</h3>
                {ago !== null && <EnteteAgoConnues ago={ago} />}
                <div className="cplm-ago-cases">
                  {b.champs.map((d) => (
                    <div key={d.cle} className="cplm-ago-case" data-ago-case={d.cle} data-ago-manque={manquesBien.includes(d.cle) ? '' : undefined}>
                      <label className="cplm-demander"><input type="checkbox" checked={cocheAgo(d.cle)} data-demander={caseAgo(d.cle)}
                        onChange={(e) => setDemander((x) => ({ ...x, [caseAgo(d.cle)]: e.target.checked }))} /> {d.libelle} — à demander au propriétaire</label>
                      {/* une AGO qui manque se remplit aussi ici (la fiche l'enregistre avec la copropriété) */}
                      {manquesBien.includes(d.cle) && (
                        <div className="cpl-grille"><div className="cplm-champ">
                          <ChampComplement d={d} valeurs={valeurs} onChange={(nom, v) => setValeurs((x) => ({ ...x, [nom]: v }))} />
                        </div></div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
            const avecEnvoyable = b.champs.some((d) => d.envoyable);
            return (
              <section key={b.groupe} className="cpl-bloc" data-bloc-bien={b.groupe}>
                <h3>{pastille()}{b.intitule !== null
                  ? <span className="cpl-intitule-bloc" data-intitule-annexe><span aria-hidden="true">◆ </span>{b.intitule}</span> : b.titre}</h3>
                {avecEnvoyable && caseDemander(`bien-${b.groupe}`)}
                {(b.sousGroupes ?? [{ bloc: b.bloc, titre: null, champs: b.champs }]).map((g) => (
                  <div key={g.bloc} className={b.sousGroupes !== undefined ? 'cpl-sous-groupe' : undefined} data-sous-groupe={b.sousGroupes !== undefined ? g.bloc : undefined}>
                    {b.sousGroupes !== undefined && <p className="cpl-sous-groupe-titre">{g.titre}</p>}
                    <div className="cpl-grille">
                      {/* 🔴 (Arno, 05/12/2026) DPE, PNO, époque et chauffage : chacun sur SA ligne, ses deux champs côte à côte */}
                      {rangees(g.champs.filter((d) => !DANS_LE_FORMULAIRE.has(d.cle))).map((r, k) => {
                        const champs = r.champs.map((d) => (
                          <div key={d.cle} className="cplm-champ">
                            <ChampComplement d={d} valeurs={valeurs} onChange={(nom, v) => setValeurs((x) => ({ ...x, [nom]: v }))} />
                            {!d.envoyable && <small className="cplm-agence">À compléter par l’agence</small>}
                          </div>
                        ));
                        return r.rangee === null ? champs : (
                          <div key={`r-${k}`} className="cpl-rangee" data-rangee={r.rangee}>
                            {r.titre !== null && <p className="cpl-rangee-titre">{r.titre}</p>}
                            <div className="cpl-rangee-champs">{champs}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {b.champs.filter((d) => DANS_LE_FORMULAIRE.has(d.cle)).map((d) => (
                  <p key={d.cle} className="cplm-note" data-dans-formulaire={d.cle}>{d.libelle} : {d.envoyable ? 'se remplit dans le formulaire, ou se demande au propriétaire (réponse « À valider »).' : 'à compléter par l’agence, dans le formulaire.'}</p>
                ))}
              </section>
            );
          })}
          {agence.length > 0 && (
            <section className="cplm-agence-liste" data-agence>
              <p><strong>À compléter par l’agence</strong> (jamais demandé au propriétaire) :</p>
              <ul>{agence.map((a) => <li key={a}>{a}</li>)}</ul>
            </section>
          )}
          {/* 🔴 (Arno, 05/12/2026) toujours visible, même quand un verrou du socle subsiste : le destinataire, le rythme, le message se préparent */}
          {(
            <section className="cpl-bloc" data-envoi>
              <h3>{pastille()}La demande au propriétaire</h3>
              {proprietaires.length > 1 && (
                <fieldset className="cpl-champ">
                  <legend>Envoyer la demande à (un seul propriétaire)</legend>
                  <div className="cpl-pilules">
                    {proprietaires.map((p) => (
                      <label key={p.cle}><input type="radio" name="cplm-dest" checked={destinataire === p.cle} onChange={() => { setDestinataire(p.cle); setEmailChoisi(null); }} data-destinataire={p.cle} />
                        <span>{[p.prenom, p.nom].filter(Boolean).join(' ')}</span></label>
                    ))}
                  </div>
                </fieldset>
              )}
              {dest !== null && (dest.emails.length > 1 ? (
                <div className="cpl-champ"><span>Adresse e-mail</span>
                  <ListeChoix options={dest.emails.map((e) => ({ id: e, libelle: e }))} valeur={email} vide={null} libelle="Adresse e-mail" classe="cpl-liste"
                    onChange={(v) => setEmailChoisi(v)} donnees={{ 'data-email-choisi': '' }} />
                </div>
              ) : dest.emails.length === 1 ? (
                <p className="cplm-dest" data-email-destinataire>À : <strong>{[dest.prenom, dest.nom].filter(Boolean).join(' ')}</strong> &lt;{dest.emails[0]}&gt;</p>
              ) : (
                <label className="cpl-champ">Adresse e-mail du propriétaire (elle sera ajoutée à sa fiche)
                  <input type="email" maxLength={254} value={emailSaisi} onChange={(e) => setEmailSaisi(e.target.value)} data-email-saisi />
                </label>
              ))}
              {dest !== null && civiliteManque && (
                <fieldset className="cpl-champ" data-civilite-a-choisir>
                  <legend>Civilité du propriétaire <span className="cplm-oblig">(obligatoire : le mail le salue par son nom ; elle sera enregistrée sur sa fiche)</span></legend>
                  <div className="cpl-pilules">
                    {CIVILITES_CHOIX.map((c) => (
                      <label key={c.valeur}><input type="radio" name={`cplm-civilite-${dest.cle}`} checked={civiliteChoisie[dest.cle] === c.valeur}
                        onChange={() => setCiviliteChoisie((x) => ({ ...x, [dest.cle]: c.valeur }))} data-civilite={c.valeur} /><span>{c.libelle}</span></label>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="cpl-grille">
                <div className="cpl-champ"><span>Rythme des relances</span>
                  <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={String(rythme)} vide={null} libelle="Rythme des relances"
                    classe="cpl-liste" onChange={(v) => setRythme(Number(v))} donnees={{ 'data-rythme': '' }} />
                </div>
                <div className="cpl-champ"><span>Nombre de relances</span>
                  <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafond} vide={null} libelle="Nombre de relances"
                    classe="cpl-liste" onChange={(v) => setPlafond(v)} donnees={{ 'data-plafond': '' }} />
                </div>
              </div>
              <label className="cpl-champ">Message personnel (facultatif, ajouté au mail)
                <textarea maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} data-message />
              </label>
              {champsEnvoi.length > 0 && <p className="cplm-note" data-champs-envoi>Le propriétaire recevra {champsEnvoi.length === 1 ? 'une rubrique' : `${champsEnvoi.length} rubriques`} à compléter : {champsEnvoi.map((c) => minus(descripteur(c)?.libelle ?? c)).join(', ')}.{copieA !== null ? ` Une copie (lien désactivé) vous est envoyée (${copieA}).` : ''}</p>}
            </section>
          )}
        </div>
        <div className="cplm-boutons">
          {pourquoiPasEnvoi !== null && <p className="cplm-pourquoi" data-pourquoi-pas-envoi>{pourquoiPasEnvoi}</p>}
          <button ref={premier} type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onAnnuler} data-complement-annuler>{bloquants.length > 0 ? 'Revenir au formulaire' : 'Annuler'}</button>
          {/* 🔴🔴 (Arno, 05/12/2026) les deux boutons restent AFFICHÉS : grisés tant qu'un verrou du socle subsiste, la raison juste au-dessus */}
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours || raisonBloquante !== null} onClick={() => void valider(false)}
            title={raisonBloquante ?? undefined} data-complement-sans-envoi>Valider sans envoyer</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours || pourquoiPasEnvoi !== null} onClick={() => void valider(true)}
            title={pourquoiPasEnvoi ?? undefined} data-complement-envoyer>{enCours ? 'Enregistrement…' : 'Enregistrer et envoyer la demande au propriétaire'}</button>
        </div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? contenu : createPortal(contenu, document.querySelector('.svv-adm-root') ?? document.body);
}

const minus = (s: string): string => (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) && !/^(DPE|PNO)/.test(s) ? s[0]!.toLocaleLowerCase('fr') + s.slice(1) : s);

/**
 * La raison écrite près des boutons grisés (Arno, 05/12/2026 : « Renseignez d'abord l'adresse du logement »). PUR.
 * Un seul manque « … est obligatoire » → « Renseignez d'abord … » ; sinon la liste, telle que le formulaire la dit.
 */
export function raisonDuSocle(bloquants: readonly string[]): string | null {
  if (bloquants.length === 0) return null;
  const m = bloquants.length === 1 ? /^(.+) est obligatoire\.?$/.exec(bloquants[0]!) : null;
  if (m !== null) return `Renseignez d’abord ${m[1]![0]!.toLocaleLowerCase('fr')}${m[1]!.slice(1)}.`;
  return `Avant d’enregistrer : ${bloquants.map((b) => b.replace(/\.$/, '')).join(' · ')}.`;
}

/** Le catalogue d'un bloc (pour les épreuves). */
export const champsDuBloc = (bloc: BlocComplement): DescripteurChamp[] => CATALOGUE.filter((d) => d.bloc === bloc);

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; plein ecran au telephone ; boutons fixes en bas, contenu qui defile. */
export const CSS_MODALE_COMPLEMENT = `
.cplm-voile{position:fixed;inset:0;z-index:92;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent);display:flex;align-items:center;justify-content:center;padding:20px}
.cplm{box-sizing:border-box;width:min(940px,100%);max-height:calc(100dvh - 40px);display:flex;flex-direction:column;background:var(--color-svv-bg);color:var(--color-svv-ink);border-radius:22px;border:2px solid var(--color-svv-line);box-shadow:0 30px 60px -20px color-mix(in srgb, var(--color-svv-ink) 45%, transparent);overflow:hidden}
.cplm-titre{flex:0 0 auto;margin:0;padding:20px 24px 12px;font-size:1.35rem;font-weight:800;color:var(--color-svv-red)}
.cplm-corps{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 24px 12px;display:flex;flex-direction:column;gap:14px}
.cplm-corps > *{flex-shrink:0}
.cplm-corps .cpl-bloc{margin:0}
.cplm-resume,.cplm-bloquant,.cplm-agence-liste{border-radius:14px;padding:12px 16px;border:1px solid var(--color-svv-line);background:var(--color-svv-surface)}
.cplm-resume p,.cplm-bloquant p,.cplm-agence-liste p{margin:0 0 6px}
.cplm-resume ul,.cplm-bloquant ul,.cplm-agence-liste ul{margin:0;padding-left:1.2rem;line-height:1.5}
.cplm-bloquant{border:2px solid var(--color-svv-red);color:var(--color-svv-ink)}
.cplm-bloquant ul{font-weight:700;color:var(--color-svv-red)}
.cplm-demander{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-weight:700;cursor:pointer}
.cplm-demander input{width:22px;height:22px;accent-color:var(--color-svv-red)}
.cplm-note{margin:0;font-size:.95rem;color:var(--color-svv-muted)}
.cplm-agence{font-size:.85rem;font-weight:700;color:var(--color-svv-muted)}
.cplm-champ{display:flex;flex-direction:column;gap:4px;min-width:0}
.cplm-ago-cases{display:flex;flex-direction:column;gap:8px}
.cplm-ago-case{display:flex;flex-direction:column;gap:4px}
.cplm-dest{margin:0;font-size:1.02rem}
.cplm-oblig{font-weight:600;color:var(--color-svv-red);font-size:.9rem}
.cpl-champ .lch-champ.cpl-liste{min-height:58px;font-size:1.1rem;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px}
.cplm-boutons{flex:0 0 auto;display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;align-items:center;padding:14px 24px 18px;border-top:1px solid var(--color-svv-line);background:var(--color-svv-surface)}
.cplm-boutons .svv-btn{width:auto;min-height:48px;margin:0}
.cplm-pourquoi{flex:1 1 100%;margin:0;text-align:right;font-weight:700;color:var(--color-svv-red)}
@media (max-width:640px){
  .cplm-voile{padding:0;align-items:flex-end}
  .cplm{width:100%;max-height:100dvh;border-radius:20px 20px 0 0}
  .cplm-corps{padding:4px 14px 12px}
  .cplm-boutons{flex-direction:column-reverse;align-items:stretch;padding:12px 14px calc(14px + env(safe-area-inset-bottom))}
  .cplm-boutons .svv-btn{width:100%}
  .cplm-pourquoi{text-align:left}
}
`;
