'use client';

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour « Envoyer à la mairie » et sa reprise si le serveur n'est pas atteint (même clé : jamais deux mails à la mairie)
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, requeteAvecReprise } from '../../../../lib/gestion/gesteReprise';
import { LignesGesteReprise, useGesteAvecReprise, type AvecReprise } from '../location/GesteAvecReprise';
// Générateur + validateur PURS (aucun import serveur) → utilisables dans le bundle client pour l'aperçu et le pré-contrôle.
import { composerComplementPieces, problemeTexteComplement } from '../../../../lib/permis/complementPieces';
import { BlocRepliable } from './BlocRepliable'; // motif de repli PARTAGÉ de l'écran (fermé par défaut, sans mémoire, en-tête <button> accessible)
import { jourParisISO } from '../../../../lib/permis/horodatageParis'; // LOT 49 : jour d'une relance réelle en Europe/Paris (date déclarée laissée telle quelle)
// LOT 29 — sélecteur de destinataire : types CLIENT-SAFE (aucun import serveur) + regex e-mail partagée avec la validation base (CHECK).
import { LABEL_PROVENANCE, fusionnerOptions, type OptionDestinataire } from '../../../../lib/veille/optionsDestinataire';
import { FORME_EMAIL } from '../../../../lib/sitadel/reglagesVeille';
import { jourParis } from '../../../../lib/temps/paris';

/**
 * PART-3a/3c — DEMANDER À LA MAIRIE LES PIÈCES MANQUANTES, en DEUX TEMPS : (1) cocher les familles → « Préparer » AFFICHE l'objet et
 * le corps dans des champs ÉDITABLES ; (2) relire/modifier, puis ENVOYER (bouton distinct) — ou abandonner. Le texte affiché est
 * EXACTEMENT ce qui part (envoi verbatim côté serveur). Recocher une case RÉGÉNÈRE le texte, avec avertissement si des modifications
 * seraient perdues. No-reply / objet vide / corps vide / entité HTML → envoi refusé, motif affiché. Mobile-first, texte porteur.
 */
/**
 * Une pièce MANQUANTE proposée à la demande, issue du diagnostic (déjà ordonnée par le référentiel). `libelleCorps` + `ordre` servent à
 * composer le corps (phrase EN CLAIR + ordre) ; `code` identifie la case ; `libelle` est l'affichage court. Familles PILOTÉES en base.
 */
export interface PieceManquante { code: string; libelle: string; libelleCorps: string; ordre: number }

interface LigneHisto { id: number; le: string; mode: 'envoye' | 'declare'; dateRelance: string | null; objet: string | null; familles: string[] }
interface Adr { adresse: string; profil: string }
interface Etat { numDau: string | null; destinataire: string | null; repliable: boolean; motif: string | null; adresses: OptionDestinataire[]; destinataireDefaut: string | null; historique: LigneHisto[]; expedition: Adr | null; reception: Adr | null }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--color-svv-muted)' };
const styleChamp: React.CSSProperties = { width: '100%', padding: '.4rem .5rem', border: '1px solid var(--color-svv-line)', borderRadius: '.4rem', fontSize: 13, boxSizing: 'border-box' };

/**
 * Q9 — jour civil 'YYYY-MM-DD' en heure LOCALE, JAMAIS `toISOString().slice(0,10)` : le soir, l'instant UTC bascule d'un jour et le
 * champ afficherait la veille/le lendemain (exactement le piège du butoir corrigé au LOT 1). Composition depuis les champs LOCAUX de
 * la Date (getFullYear/getMonth/getDate), déterministe et sans dépendance de locale. Le back ancre ensuite à 12:00 Europe/Paris (LOT 1).
 */
export function jourCivilLocal(d: Date): string {
  return jourParis(d); // jour civil de PARIS (lot PRÉPARATION-PORTABILITÉ) : identique pour Arno, indépendant du fuseau de la machine
}

/**
 * LOT 30 (②) — OPTION « cet envoi manuel compte-t-il comme la relance automatique suivante ? ». Vocabulaire pour un non-développeur :
 *   on dit la CONSÉQUENCE, jamais le mécanisme de cascade. Défaut décoché (« ne compte pas » = statu quo : l'automatique part quand même).
 *   Mobile-first (case + texte qui se replient), sans animation → prefers-reduced-motion respecté d'office.
 */
function OptionCompteRelance({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ marginTop: '.3rem', fontSize: 12 }}>
      <label htmlFor={id} style={{ display: 'flex', gap: '.4rem', alignItems: 'flex-start', cursor: 'pointer' }}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: '.15rem' }} />
        <span>Compter cet envoi comme la relance automatique suivante</span>
      </label>
      <p style={{ ...muted, margin: '.15rem 0 0 1.4rem' }}>
        {checked
          ? 'La prochaine relance automatique ne partira pas : celle-ci prend sa place, puis la cascade reprend normalement.'
          : 'Envoi supplémentaire : la relance automatique partira quand même à sa date.'}
      </p>
    </div>
  );
}

/**
 * LOT 29/32 — SÉLECTEUR DE DESTINATAIRE(S), COMPOSANT PARTAGÉ (même comportement dans « demander les pièces » ET « déclarer une relance »).
 *   • LOT 32 — MULTI-SÉLECTION : des CASES À COCHER (pas de liste déroulante native multiple, illisible sur mobile). TOUTES les adresses
 *     connues de la commune (jeu règle B : répondants + adresse d'envoi + contacts confirmés + PRADA + ajouts main), chacune avec sa
 *     PROVENANCE (l'écran ne laisse pas croire que toutes ont répondu). Tous les cochés partent en To (jamais Cci, décision Arno LOT 32).
 *   • AJOUT d'une adresse absente : format validé (FORME_EMAIL, miroir du CHECK base), dédoublonné insensible à la casse ; si déjà
 *     présente → simplement cochée ; sinon ajoutée à la liste de session (marquée 'ajout') ET pré-cochée (Arno vient de la saisir).
 *   • Ne bloque JAMAIS l'ajout : sans aucune adresse connue, la saisie reste possible et l'écran le dit. Au moins un coché est exigé
 *     (garde côté parent). Mobile-first, sans hover, sans animation.
 */
function SelecteurDestinataire({ options, ajoutees, valeurs, disabled, onBasculer, onAjouter }: {
  options: OptionDestinataire[];      // du serveur (jeu règle B, défaut règle A en tête)
  ajoutees: OptionDestinataire[];     // ajoutées à la main pendant la session (avant le prochain rechargement serveur)
  valeurs: string[];                  // adresses COCHÉES (multi)
  disabled?: boolean;
  onBasculer: (adresse: string) => void; // coche/décoche une adresse
  onAjouter: (adresse: string) => void;   // nouvelle adresse (absente) : à mémoriser côté parent (provenance 'ajout') + pré-cocher
}) {
  const [saisie, setSaisie] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const toutes = fusionnerOptions(options, ajoutees);
  const estCochee = (a: string) => valeurs.some((v) => v.toLowerCase() === a.toLowerCase());
  const ajouter = () => {
    const a = saisie.trim();
    if (!FORME_EMAIL.test(a)) { setErr('Adresse e-mail invalide.'); return; }
    const existe = toutes.some((o) => o.adresse.toLowerCase() === a.toLowerCase());
    if (existe) { if (!estCochee(a)) onBasculer(a); } else onAjouter(a); // déjà présente → cocher si besoin ; sinon ajout (pré-coché)
    setSaisie(''); setErr(null);
  };
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
      <legend style={{ ...muted, padding: 0 }}>Destinataires (cochez une ou plusieurs adresses)</legend>
      {toutes.length === 0 && <span style={muted}>Aucune adresse connue de cette mairie — saisissez-en une ci-dessous.</span>}
      {toutes.map((o) => (
        <label key={o.adresse} style={{ display: 'flex', gap: '.4rem', alignItems: 'baseline', fontSize: 13, minWidth: 0 }}>
          <input type="checkbox" checked={estCochee(o.adresse)} onChange={() => onBasculer(o.adresse)} disabled={disabled} style={{ flex: '0 0 auto' }} />
          <span style={{ minWidth: 0, wordBreak: 'break-all' }}>{o.adresse} <span style={muted}>({LABEL_PROVENANCE[o.provenance]})</span></span>
        </label>
      ))}
      {toutes.length > 0 && valeurs.length === 0 && <span style={{ fontSize: 12, color: 'var(--color-svv-red)' }}>Cochez au moins un destinataire.</span>}
      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '.15rem' }}>
        <input type="email" inputMode="email" value={saisie} onChange={(e) => { setSaisie(e.target.value); if (err) setErr(null); }}
          placeholder="ajouter une autre adresse…" aria-label="Ajouter une adresse de destinataire" disabled={disabled}
          style={{ ...styleChamp, width: 'auto', flex: '1 1 12rem', minWidth: 0 }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ajouter(); } }} />
        <button type="button" className="svv-btn svv-btn-outline" style={{ width: 'auto', padding: '.3rem .7rem', whiteSpace: 'nowrap' }}
          disabled={disabled || saisie.trim() === ''} onClick={ajouter}>Ajouter</button>
      </div>
      {err && <span style={{ fontSize: 12, color: 'var(--color-svv-red)' }}>{err}</span>}
    </fieldset>
  );
}

/** Libellé lisible d'une réponse d'erreur. La barrière d'accès émet 401 (session expirée, via le proxy) OU 403 (compte
 * révoqué / non-admin / changement de mot de passe requis, via la garde de route) : les DEUX doivent inviter à se reconnecter,
 * JAMAIS afficher le code machine brut (« INTERDIT », « ACCES_REVOQUE »…). Tout autre statut → message métier de la route, sinon repli. */
function libelleErreur(status: number, erreur: string | undefined, repli: string): string {
  if (status === 401 || status === 403) return 'Session expirée ou accès non autorisé : reconnectez-vous, puis recommencez.';
  return erreur ?? repli;
}

/**
 * AFFICHAGE SEUL, avant l'envoi : d'où PARTIRA le message (adresse d'expédition réelle = reply-to, + profil de la demande) et dans quelle
 * BOÎTE la mairie a écrit (profil_boite + son adresse), quand c'est connu. Si les deux diffèrent, une phrase NEUTRE le dit — sans alerte,
 * sans blocage, Arno décide. Ne fabrique jamais une adresse : `reception` est `null` si la boîte n'est pas résoluble → on n'affiche rien.
 * Mobile-first : `wordBreak` coupe proprement les adresses longues (jamais de scroll horizontal de la page).
 */
function AcheminementInfo({ expedition, reception }: { expedition: Adr | null; reception: Adr | null }) {
  if (!expedition && !reception) return null;
  const casse = (a: string) => a.trim().toLowerCase();
  const divergent = expedition !== null && reception !== null && casse(expedition.adresse) !== casse(reception.adresse);
  const brk: React.CSSProperties = { wordBreak: 'break-all' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.1rem', minWidth: 0 }}>
      {expedition && <span style={muted}>Le message partira de <strong style={brk}>{expedition.adresse}</strong> (profil {expedition.profil}).</span>}
      {reception && <span style={muted}>La mairie a écrit à <strong style={brk}>{reception.adresse}</strong> (boîte {reception.profil}).</span>}
      {divergent && (
        <span role="note" style={{ fontSize: 12, color: 'var(--color-svv-ink)', background: 'var(--color-svv-field)', border: '1px solid var(--color-svv-line)', borderRadius: '.35rem', padding: '.3rem .45rem', minWidth: 0 }}>
          À noter : la mairie a écrit à <strong style={brk}>{reception!.adresse}</strong> ; la réponse partira de <strong style={brk}>{expedition!.adresse}</strong>.
        </span>
      )}
    </div>
  );
}

export function BlocDemandePieces({ dossierId, famillesManquantes }: { dossierId: number; famillesManquantes: PieceManquante[] }) {
  const codesManquants = famillesManquantes.map((f) => f.code);
  const [coches, setCoches] = useState<Set<string>>(() => new Set(codesManquants));
  const [etat, setEtat] = useState<Etat | null>(null);
  const [mode, setMode] = useState<'cases' | 'apercu'>('cases');
  const [objet, setObjet] = useState('');
  const [corps, setCorps] = useState('');
  const [genere, setGenere] = useState<{ objet: string; corps: string }>({ objet: '', corps: '' });
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // PART-3e — DÉCLARATION d'une relance faite hors outil (aucun envoi) : sélection + date propres au constat.
  const [compteEnvoi, setCompteEnvoi] = useState(false); // LOT 30 (②) — cet envoi compte-t-il comme la relance auto suivante ? Défaut « non » (statu quo).
  const [cochesDecl, setCochesDecl] = useState<Set<string>>(() => new Set(codesManquants));
  const [dateDecl, setDateDecl] = useState('');
  const [compteDecl, setCompteDecl] = useState(false); // LOT 30 (②) — idem pour une relance DÉCLARÉE hors outil.
  const [enCoursDecl, setEnCoursDecl] = useState(false);
  const [messageDecl, setMessageDecl] = useState<string | null>(null);
  // LOT 29 — destinataire choisi pour l'ENVOI et pour la DÉCLARATION (états séparés, MÊME sélecteur) + adresses ajoutées à la main
  //   pendant la session (partagées par les deux sélecteurs ; le prochain rechargement serveur les fera revenir de la base).
  const [selDestEnvoi, setSelDestEnvoi] = useState<string[]>([]); // LOT 32 : multi-sélection (liste d'adresses cochées)
  const [selDestDecl, setSelDestDecl] = useState<string[]>([]);
  const [ajoutees, setAjoutees] = useState<OptionDestinataire[]>([]);

  // Applique l'état reçu + PRÉSÉLECTION (règle A) des deux sélecteurs s'ils sont encore vierges (jamais d'écrasement d'un choix déjà
  //   fait par l'utilisateur). Appelé APRÈS un await (résolution du fetch) → pas de setState synchrone dans un corps d'effet.
  const appliquerEtat = useCallback((e: Etat) => {
    setEtat(e);
    // LOT 32 — PRÉSÉLECTION = la SEULE adresse par défaut (règle A) ; le multiple reste un choix délibéré. Jamais d'écrasement d'un choix déjà fait.
    const d = e.destinataireDefaut ?? e.destinataire ?? '';
    if (d) { setSelDestEnvoi((p) => p.length ? p : [d]); setSelDestDecl((p) => p.length ? p : [d]); }
  }, []);
  useEffect(() => {
    let annule = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/permis/demander-pieces?dossierId=${dossierId}`, { cache: 'no-store' });
        if (!annule && res.ok) appliquerEtat((await res.json()) as Etat);
      } catch { /* état indisponible : le bloc reste affiché, l'envoi dira le motif */ }
    })();
    return () => { annule = true; };
  }, [dossierId, appliquerEtat]);
  const memoriserAjout = useCallback((a: string) => setAjoutees((prev) => prev.some((o) => o.adresse.toLowerCase() === a.toLowerCase()) ? prev : [...prev, { adresse: a, provenance: 'ajout' }]), []);
  // LOT 32 — bascule (coche/décoche) une adresse dans une liste de sélection ; ajout d'une adresse à la main = mémoriser + pré-cocher.
  const basculer = useCallback((setter: Dispatch<SetStateAction<string[]>>) => (a: string) =>
    setter((prev) => prev.some((x) => x.toLowerCase() === a.toLowerCase()) ? prev.filter((x) => x.toLowerCase() !== a.toLowerCase()) : [...prev, a]), []);
  const ajouterDest = useCallback((setter: Dispatch<SetStateAction<string[]>>) => (a: string) => {
    memoriserAjout(a);
    setter((prev) => prev.some((x) => x.toLowerCase() === a.toLowerCase()) ? prev : [...prev, a]);
  }, [memoriserAjout]);
  // Sous-liste des adresses SÉLECTIONNÉES qui ont été ajoutées à la main (à enregistrer au carnet commune côté serveur).
  const ajoutesParmi = useCallback((sel: string[]) => sel.filter((a) => ajoutees.some((o) => o.adresse.toLowerCase() === a.toLowerCase())), [ajoutees]);
  const chargerEtat = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/permis/demander-pieces?dossierId=${dossierId}`, { cache: 'no-store' });
      if (res.ok) appliquerEtat((await res.json()) as Etat);
    } catch { /* refetch best-effort */ }
  }, [dossierId, appliquerEtat]);

  const numDau = etat?.numDau ?? '';
  const repliable = etat?.repliable ?? false;
  const texteModifie = objet !== genere.objet || corps !== genere.corps;

  // Génère l'objet + le corps depuis un ensemble de CODES de familles ; met à jour l'aperçu. Retourne false si aucune famille. Les
  //   phrases EN CLAIR (`libelleCorps`) et l'ordre viennent du référentiel (portés par `famillesManquantes`) → aucun texte en dur ici.
  const regenerer = useCallback((codes: Set<string>): boolean => {
    const pieces = famillesManquantes.filter((f) => codes.has(f.code)).map((f) => ({ code: f.code, libelleCorps: f.libelleCorps, ordre: f.ordre }));
    const r = composerComplementPieces(numDau, pieces);
    if (r === null) return false;
    setObjet(r.objet); setCorps(r.corps); setGenere({ objet: r.objet, corps: r.corps }); setMessage(null);
    return true;
  }, [numDau, famillesManquantes]);

  const preparer = () => { if (regenerer(coches)) setMode('apercu'); };

  // Recocher : si le texte a été modifié à la main, PRÉVENIR avant de perdre les modifications. Ensemble vidé → retour aux cases.
  // Applique une NOUVELLE sélection (une case, ou « tout cocher/décocher ») : en aperçu, prévient avant de perdre des modifications à
  //   la main, puis régénère (ou revient aux cases si plus rien n'est coché). Chemin UNIQUE pour la case et les deux boutons de masse.
  const appliquerSelection = (suivant: Set<string>) => {
    if (mode === 'apercu' && texteModifie && !window.confirm('Vos modifications du texte seront perdues et le message sera régénéré. Continuer ?')) return;
    setCoches(suivant);
    if (mode === 'apercu') { if (suivant.size === 0) setMode('cases'); else regenerer(suivant); }
  };
  const basculerCase = (f: string) => {
    const suivant = new Set(coches); if (suivant.has(f)) suivant.delete(f); else suivant.add(f);
    appliquerSelection(suivant);
  };
  // « Tout cocher » ne coche QUE les familles MANQUANTES (= `famillesManquantes`, jamais les pièces déjà reçues) ; « Tout décocher » vide.
  const toutCocher = () => appliquerSelection(new Set(codesManquants));
  const toutDecocher = () => appliquerSelection(new Set());

  /* 🔴🔴 (17/12/2026) « Envoyer à la mairie » fabrique une clé neuve ; le même corps repart tant que le serveur n'est pas atteint (le bloc le dit) ; dix minutes :
     « non abouti », « Réessayer maintenant » reprend la MÊME clé — jamais deux mails à la mairie (573) */
  const g = useGesteAvecReprise();
  const envoyer = useCallback(async (cleExistante: string | null = null) => {
    const probleme = problemeTexteComplement(objet, corps); // pré-contrôle client (le serveur revalide)
    if (probleme !== null) { setMessage(`Envoi refusé : ${probleme}.`); return; }
    setEnvoi(true); setMessage(null);
    const cle = cleExistante ?? nouvelleCleGeste('permis-demander-pieces');
    const body = JSON.stringify({ cleIdempotence: cle, dossierId, familles: [...coches], objet, corps, compteCommeRelance: compteEnvoi, destinataires: selDestEnvoi, destinatairesAjoutes: ajoutesParmi(selDestEnvoi) });
    try {
      const i = await g.executer<AvecReprise & { statut?: number; ok?: boolean; d?: unknown }>({ cle, libelle: `Demande de pièces à la mairie (dossier n° ${dossierId})` }, async (reprise) => {
        const x = await requeteAvecReprise(() => fetch('/api/admin/permis/demander-pieces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }), reprise);
        return x.issue === 'reponse' ? { essais: x.essais, statut: x.res.status, ok: x.res.ok, d: x.d } : { reprise: x.issue, essais: x.essais };
      });
      if (i.reprise === 'limite') return; // la ligne « non abouti » le dit (« Réessayer maintenant », même clé)
      if (i.reprise === 'arret') { setMessage(MOTIF_ARRET_REPRISE); return; }
      const d = (typeof i.d === 'object' && i.d !== null ? i.d : {}) as { ok?: boolean; destinataire?: string; erreur?: string };
      if (i.ok && d.ok) { setMessage(`Demande envoyée à ${d.destinataire}.`); setMode('cases'); await chargerEtat(); }
      else setMessage(libelleErreur(i.statut ?? 0, d.erreur, 'envoi impossible'));
    } catch { setMessage('envoi impossible'); } finally { setEnvoi(false); }
  }, [dossierId, coches, objet, corps, compteEnvoi, selDestEnvoi, ajoutesParmi, chargerEtat, g]);

  const peutEnvoyer = repliable && objet.trim() !== '' && corps.trim() !== '' && selDestEnvoi.length > 0 && !envoi; // LOT 32 : au moins un destinataire

  const basculerCaseDecl = (f: string) => setCochesDecl((s) => { const n = new Set(s); if (n.has(f)) n.delete(f); else n.add(f); return n; });

  // DÉCLARER une relance faite hors outil : AUCUN envoi (action 'declarer'). On pose date + familles ; le serveur valide les bornes.
  const declarer = useCallback(async () => {
    setEnCoursDecl(true); setMessageDecl(null);
    try {
      const res = await fetch('/api/admin/permis/demander-pieces', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'declarer', dossierId, familles: [...cochesDecl], dateRelance: dateDecl, compteCommeRelance: compteDecl, destinataires: selDestDecl, destinatairesAjoutes: ajoutesParmi(selDestDecl) }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string };
      if (res.ok && d.ok) { setMessageDecl('Relance déclarée (aucun e-mail envoyé).'); await chargerEtat(); }
      else setMessageDecl(libelleErreur(res.status, d.erreur, 'déclaration impossible'));
    } catch { setMessageDecl('déclaration impossible'); } finally { setEnCoursDecl(false); }
  }, [dossierId, cochesDecl, dateDecl, compteDecl, selDestDecl, ajoutesParmi, chargerEtat]);

  // ANNULER une relance déclarée (réversibilité).
  const annulerDecl = useCallback(async (journalId: number) => {
    if (!window.confirm('Annuler cette relance déclarée ?')) return;
    try {
      const res = await fetch('/api/admin/permis/demander-pieces', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'annuler', journalId }),
      });
      if (res.ok) await chargerEtat(); else setMessageDecl('annulation impossible');
    } catch { setMessageDecl('annulation impossible'); }
  }, [chargerEtat]);

  const peutDeclarer = dateDecl.trim() !== '' && cochesDecl.size > 0 && selDestDecl.length > 0 && !enCoursDecl; // LOT 32 : au moins un destinataire

  return (
    <div className="flex flex-col gap-2" style={{ minWidth: 0, marginTop: '.4rem', paddingTop: '.4rem', borderTop: '1px solid var(--color-svv-line)' }}>
      <h4 style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>Demander les pièces manquantes à la mairie</h4>
      {etat === null
        ? <span style={muted} aria-live="polite">Chargement…</span>
        : (
          <>
            {/* LOT 29 — l'annonce reflète le destinataire RÉELLEMENT sélectionné (règle A par défaut), et se met à jour au changement. */}
            {repliable && selDestEnvoi.length > 0 && <span style={muted}>Sera envoyé dans le fil du dernier message, à {selDestEnvoi.join(', ')}.</span>}
            {!repliable && <p role="note" style={{ margin: 0, fontSize: 12, color: 'var(--color-svv-red)' }}>Envoi impossible : {etat.motif ?? 'destinataire non répondable'}.</p>}

            {/* Transparence AVANT ENVOI (affichage seul) : d'où PARTIRA le message + dans quelle BOÎTE la mairie a écrit. Valeurs lues côté
                serveur à la MÊME source que l'envoi. Adresses coupées proprement sur mobile (wordBreak) — jamais de scroll horizontal. */}
            <AcheminementInfo expedition={etat.expedition} reception={etat.reception} />

            <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
              <legend style={{ ...muted, padding: 0 }}>Pièces à demander (décochez ce que vous ne voulez pas) :</legend>
              {/* Sélection en MASSE — ne coche QUE les familles manquantes ; utile quand elles sont nombreuses. Cibles ≥ 40 px (mobile). */}
              {famillesManquantes.length > 1 && (
                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.15rem' }}>
                  <button type="button" className="svv-btn svv-btn-outline" style={{ width: 'auto', padding: '.4rem .7rem', minHeight: 40 }}
                    disabled={!repliable || coches.size === codesManquants.length} onClick={toutCocher}>Tout cocher</button>
                  <button type="button" className="svv-btn svv-btn-outline" style={{ width: 'auto', padding: '.4rem .7rem', minHeight: 40 }}
                    disabled={!repliable || coches.size === 0} onClick={toutDecocher}>Tout décocher</button>
                </div>
              )}
              {famillesManquantes.map((f) => (
                <label key={f.code} style={{ display: 'flex', gap: '.5rem', alignItems: 'center', fontSize: 13, minHeight: 40 }}>
                  <input type="checkbox" checked={coches.has(f.code)} onChange={() => basculerCase(f.code)} disabled={!repliable} style={{ width: 18, height: 18 }} />
                  {f.libelle}
                </label>
              ))}
            </fieldset>

            {mode === 'cases' && (
              <>
                <button type="button" className="svv-btn svv-btn-primary" style={{ width: 'auto', padding: '.3rem .7rem', alignSelf: 'flex-start' }}
                  disabled={!repliable || coches.size === 0} onClick={preparer}>Préparer le message</button>
                {coches.size === 0 && repliable && <span style={muted}>Cochez au moins une pièce.</span>}
              </>
            )}

            {mode === 'apercu' && (
              <div className="flex flex-col gap-2">
                <span style={muted}>Relisez et modifiez si besoin. Le message envoyé sera EXACTEMENT ce texte.</span>
                {/* LOT 29/32 — sélecteur MULTI de destinataires AU-DESSUS de l'objet. Désactivé si l'envoi est impossible (non répondable). */}
                <SelecteurDestinataire options={etat.adresses} ajoutees={ajoutees} valeurs={selDestEnvoi} disabled={!repliable}
                  onBasculer={basculer(setSelDestEnvoi)} onAjouter={ajouterDest(setSelDestEnvoi)} />
                <label style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', fontSize: 12 }}>
                  <span style={muted}>Objet</span>
                  <input type="text" value={objet} onChange={(e) => setObjet(e.target.value)} style={styleChamp} aria-label="Objet du message" />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', fontSize: 12 }}>
                  <span style={muted}>Corps du message</span>
                  <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={14} style={{ ...styleChamp, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.4 }} aria-label="Corps du message" />
                </label>
                <OptionCompteRelance id="compte-envoi" checked={compteEnvoi} onChange={setCompteEnvoi} />
                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="svv-btn svv-btn-primary" style={{ width: 'auto', padding: '.3rem .7rem' }} disabled={!peutEnvoyer} onClick={() => void envoyer()}>
                    {envoi ? 'Envoi…' : 'Envoyer à la mairie'}
                  </button>
                  <button type="button" className="svv-btn svv-btn-outline" style={{ width: 'auto', padding: '.3rem .7rem' }} onClick={() => { setMode('cases'); setMessage(null); }}>Abandonner</button>
                </div>
                {(objet.trim() === '' || corps.trim() === '') && <span style={{ fontSize: 12, color: 'var(--color-svv-red)' }}>L’objet et le corps ne peuvent pas être vides.</span>}
              </div>
            )}

            {message && <div role="status" style={{ fontSize: 12, color: 'var(--color-svv-ink)' }}>{message}</div>}
            {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé) */}
            <LignesGesteReprise g={g} onReessayer={(cle) => { void envoyer(cle); }} />

            {/* PART-3e — DÉCLARER une relance faite HORS de l'outil (constat, AUCUN envoi). REPLI PUR : même motif `BlocRepliable` que les
                autres blocs de l'écran, FERMÉ PAR DÉFAUT (geste rare) et sans mémoire d'ouverture. Contenu + comportement INCHANGÉS une
                fois déplié. Le libellé de la ligne dit que c'est un CONSTAT (aucun e-mail ne part), lisible sans l'ouvrir. */}
            <BlocRepliable titre="Déclarer une relance déjà envoyée (hors outil) — constat, aucun e-mail n’en part">
              {() => (
                <div style={{ padding: '.5rem', border: '1px dashed var(--color-svv-line)', borderRadius: '.4rem', background: 'var(--color-svv-field)' }}>
                  <p style={{ ...muted, margin: '0 0 .3rem' }}>Constat, pas un envoi : aucun e-mail ne part. Enregistre une relance que vous avez faite vous-même depuis votre boîte.</p>
              <div style={{ display: 'flex', gap: '.4rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', fontSize: 12, maxWidth: 220 }}>
                  <span style={muted}>Date de la relance</span>
                  <input type="date" value={dateDecl} onChange={(e) => setDateDecl(e.target.value)} style={styleChamp} aria-label="Date de la relance déjà envoyée" />
                </label>
                {/* Q9 — raccourci « Aujourd'hui » : remplit le champ au jour LOCAL (jamais UTC). N'a aucun autre effet (peutDeclarer suit dateDecl). */}
                <button type="button" className="svv-btn svv-btn-outline" style={{ width: 'auto', padding: '.35rem .7rem', whiteSpace: 'nowrap' }}
                  onClick={() => setDateDecl(jourCivilLocal(new Date()))}>Aujourd’hui</button>
              </div>
              <fieldset style={{ border: 0, margin: '.3rem 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
                <legend style={{ ...muted, padding: 0 }}>Pièces alors demandées :</legend>
                {famillesManquantes.map((f) => (
                  <label key={f.code} style={{ display: 'flex', gap: '.5rem', alignItems: 'center', fontSize: 13, minHeight: 40 }}>
                    <input type="checkbox" checked={cochesDecl.has(f.code)} onChange={() => basculerCaseDecl(f.code)} style={{ width: 18, height: 18 }} />
                    {f.libelle}
                  </label>
                ))}
              </fieldset>
              {/* LOT 29/32 — MÊME sélecteur MULTI : à qui la relance a été envoyée (constat). Non bloqué par « répondable » (aucun envoi ici). */}
              <div style={{ marginTop: '.3rem' }}>
                <SelecteurDestinataire options={etat.adresses} ajoutees={ajoutees} valeurs={selDestDecl}
                  onBasculer={basculer(setSelDestDecl)} onAjouter={ajouterDest(setSelDestDecl)} />
                {selDestDecl.length > 0 && <span style={{ ...muted, display: 'block', marginTop: '.15rem' }}>Relance déclarée comme envoyée à {selDestDecl.join(', ')}.</span>}
              </div>
              <OptionCompteRelance id="compte-decl" checked={compteDecl} onChange={setCompteDecl} />
              {/* POLISH (Arno) : fond PLEIN dès qu'une date valide rend le geste cliquable ; fond clair tant qu'il est inactif. Libellé inchangé. */}
              <button type="button" className={`svv-btn ${peutDeclarer ? 'svv-btn-primary' : 'svv-btn-outline'}`} style={{ width: 'auto', padding: '.3rem .7rem', marginTop: '.3rem' }}
                disabled={!peutDeclarer} onClick={() => void declarer()}>{enCoursDecl ? 'Enregistrement…' : 'Déclarer cette relance'}</button>
              {dateDecl.trim() === '' && <span style={{ ...muted, display: 'block', marginTop: '.2rem' }}>Indiquez la date de la relance.</span>}
              {messageDecl && <div role="status" style={{ fontSize: 12, color: 'var(--color-svv-ink)', marginTop: '.2rem' }}>{messageDecl}</div>}
                </div>
              )}
            </BlocRepliable>

            {etat.historique.length > 0 && (
              <div style={{ ...muted, marginTop: '.2rem' }}>
                Relances déjà tracées :
                <ul style={{ margin: '.1rem 0 0', paddingLeft: '1.1rem' }}>
                  {etat.historique.map((h) => (
                    <li key={h.id}>
                      {(h.dateRelance ?? jourParisISO(h.le))} —{' '}
                      {h.mode === 'declare'
                        ? <><strong>déclarée</strong> (contenu non connu du système){h.familles.length > 0 ? ` — ${h.familles.join(', ')}` : ''}{' '}
                            <button type="button" className="svv-link" style={{ width: 'auto', padding: '0 .3rem', color: 'var(--color-svv-red)' }} onClick={() => void annulerDecl(h.id)}>annuler</button></>
                        : <><strong>envoyée par l’outil</strong>{h.objet ? ` — ${h.objet}` : ''}</>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
    </div>
  );
}
