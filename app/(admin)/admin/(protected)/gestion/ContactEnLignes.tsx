'use client';

import type { GestionnaireSyndic } from '../../../../lib/gestion/copropriete';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';
import { morceauxSurlignes } from '../../../../lib/gestion/rechercheContactSyndic';
import { cleEmailDoublon } from '../../../../lib/gestion/doublonEmailSyndic';

/* ══ 🔴🔴 (Arno, 29/11/2026) UN CONTACT EN LIGNES — le composant commun (contacts du syndic d'une copropriété, Habitants et gardiens, fiche syndic de la
   Location, contact ouvert de la fenêtre du syndic). Sorti de ContactsSyndicCopropriete.tsx (17h16) : la fenêtre du syndic s'en sert, et ce fichier
   importe déjà FicheSyndic.tsx — un module à part évite le cycle. Rien n'a changé dans son rendu. ══ */

export const nomGestionnaire = (g: Pick<GestionnaireSyndic, 'civilite' | 'prenom' | 'nom'>): string =>
  [g.civilite, g.prenom, (g.nom ?? '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ');

/**
 * 🔴 (Arno, 29/11/2026, 10h53, point 2) « la partie syndic est brouillon » — UN CONTACT EN LIGNES : ligne 1 = civilité, Prénom, NOM (en gras, la fonction
 * à la suite, comme avant), et `droite` au bout (le « − ») ; puis un téléphone par ligne (par paires, 9ec784e8), puis un e-mail par ligne. La même
 * présentation dans la liste des rattachés et dans les résultats de la recherche. CE QU'IL Y AVAIT : tout sur une ligne, séparé par « · ».
 */
/** 🔴 (Arno, 29/11/2026, 11h24, point 2) ce qu'il faut pour afficher un contact en lignes : un contact du syndic OU un habitant / gardien de l'immeuble. */
export interface ContactAffichable {
  id: number | null; civilite: string | null; prenom: string | null; nom: string | null; titre?: string | null;
  /** 🔴 (Arno, 29/11/2026, 16h49, point 1) `libelle` : « Standard », « Ligne directe », « Portable »… ou personnalisé — à droite de sa ligne ; absent : rien */
  coordonnees: ReadonlyArray<{ sorte: 'telephone' | 'email'; valeur: string; libelle?: string | null }>;
}
/** 🔴 (Arno, 29/11/2026, 11h50, point 0) le texte, la partie qui répond à la recherche surlignée (les règles de la recherche, rechercheContactSyndic). */
export function Surligne({ texte, terme, coupure = false }: { texte: string; terme: string;
  /** 🔴 (décision d'Arno, 29/11/2026) une valeur n'est jamais coupée au milieu : un e-mail ne peut passer à la ligne qu'APRÈS « @ » (point de coupure naturel) */
  coupure?: boolean }) {
  const t = (x: string): React.ReactNode => (coupure ? avecCoupures(x) : x);
  if (terme.trim() === '') return <>{t(texte)}</>;
  return <>{morceauxSurlignes(texte, terme).map((m, i) => (m.trouve ? <mark key={i} className="csc-trouve" data-csc-trouve>{t(m.texte)}</mark> : <span key={i}>{t(m.texte)}</span>))}</>;
}
/** « a@b » → « a@ », un point de coupure (wbr), « b ». Le texte lu et copié est inchangé. */
function avecCoupures(x: string): React.ReactNode {
  const morceaux = x.split('@');
  return morceaux.length === 1 ? x : morceaux.map((m, i) => (i < morceaux.length - 1 ? <span key={i}>{m}@<wbr /></span> : <span key={i}>{m}</span>));
}

/** 🔴 (Arno, 29/11/2026, 13h46, point 3) les libellés des lignes de coordonnées */
export const LIBELLE_TELEPHONE = 'Téléphone :';
export const LIBELLE_EMAIL = 'E-mail :';
type CoordAffichable = ContactAffichable['coordonnees'][number];
/**
 * 🔴 (Arno, 29/11/2026, 16h49 point 1 ; 17h16 points 2 et 3) LES LIGNES DE COORDONNÉES d'un contact : une par téléphone puis une par e-mail, « Téléphone : » /
 * « E-mail : » (colonne fixe), la valeur, le libellé de la coordonnée à DROITE, puis (s'il y en a) les gestes, alignés en colonne. Rendues par
 * ContactEnLignes, et seules sous l'en-tête d'un contact ouvert (la fenêtre du syndic de la Gestion).
 */
export function CoordonneesEnLignes({ coordonnees, surligne = '', emailsEnRouge = [], valeur, actions, ligne }: {
  coordonnees: readonly CoordAffichable[]; surligne?: string; emailsEnRouge?: readonly string[];
  valeur?: (k: CoordAffichable, texte: React.ReactNode) => React.ReactNode; actions?: (k: CoordAffichable) => React.ReactNode;
  /** les attributs d'une ligne (repères de l'écran) ; un `className` s'AJOUTE à celle de la ligne */
  ligne?: (k: CoordAffichable) => Record<string, string>;
}) {
  const tels = coordonnees.filter((k) => k.sorte === 'telephone');
  const mails = coordonnees.filter((k) => k.sorte === 'email');
  const habiller = (k: CoordAffichable, texte: React.ReactNode): React.ReactNode => (valeur ? valeur(k, texte) : texte);
  // avec des gestes, le libellé garde sa colonne (vide s'il n'y en a pas) : les gestes s'alignent d'une ligne à l'autre
  const gestes = (k: CoordAffichable): React.ReactNode => (actions ? <span className="csc-actions" data-csc-actions>{actions(k)}</span> : null);
  const etiquette = (l: string | null | undefined) => ((l ?? '').trim() === '' ? (actions ? <span className="csc-etiquette" aria-hidden="true" /> : null) : <span className="csc-etiquette" data-csc-etiquette>{(l ?? '').trim()}</span>);
  const attributs = (k: CoordAffichable) => {
    const { className, ...autres } = ligne?.(k) ?? {};
    return { ...autres, className: `csc-coord${actions ? ' csc-coord--actions' : ''}${className ? ` ${className}` : ''}` };
  };
  return (
    <>
      {/* 🔴 (Arno, 29/11/2026, 13h46, point 3) « Téléphone : » / « E-mail : » devant chaque ligne (libellé discret, valeur normale) ; la colonne des
          libellés a une largeur fixe : les valeurs s'alignent d'une ligne à l'autre et d'un contact à l'autre */}
      {tels.map((k, i) => (
        <span key={`t${i}`} {...attributs(k)}><span className="csc-libelle">{LIBELLE_TELEPHONE}</span>
          <span className="csc-valeur" data-csc-tel>{habiller(k, <Surligne texte={telephoneLisible(k.valeur)} terme={surligne} />)}</span>{etiquette(k.libelle)}{gestes(k)}</span>))}
      {mails.map((k, i) => {
        const rouge = emailsEnRouge.includes(cleEmailDoublon(k.valeur));
        return (
          <span key={`m${i}`} {...attributs(k)}><span className="csc-libelle">{LIBELLE_EMAIL}</span>
            <span className={`csc-valeur${rouge ? ' csc-coord--alerte' : ''}`} data-csc-mail {...(rouge ? { 'data-csc-mail-doublon': '' } : {})}>{habiller(k, <Surligne texte={k.valeur} terme={surligne} coupure />)}</span>{etiquette(k.libelle)}{gestes(k)}</span>);
      })}
    </>
  );
}

export function ContactEnLignes({ g, avant = null, droite = null, apres = null, surligne = '', emailsEnRouge = [], valeur, actions, ligne }: {
  g: ContactAffichable;
  /** (17h16, point 3) les attributs d'une ligne de coordonnée (les repères de l'écran qui la rend, p. ex. `data-ligne-tel`) */
  ligne?: (k: CoordAffichable) => Record<string, string>;
  /** 🔴 (Arno, 29/11/2026, 17h16, points 2 et 3) la valeur d'une coordonnée habillée par l'écran (le lien d'appel, « Écrire depuis gestion@ ») ; absente : le texte */
  valeur?: (k: CoordAffichable, texte: React.ReactNode) => React.ReactNode;
  /** 🔴 (17h16, point 3) les gestes d'une coordonnée (« Copier », la case, « Écrire »), à DROITE après le libellé, alignés en colonne */
  actions?: (k: CoordAffichable) => React.ReactNode;
  /** (point 2 de 11h24) le badge de statut d'un habitant (Gardien, Copropriétaire…), au début de la ligne 1 */ avant?: React.ReactNode;
  droite?: React.ReactNode; apres?: React.ReactNode;
  /** (point 0 de 11h50) la recherche : ce qui y répond est surligné (nom, prénom, fonction, téléphone, e-mail) */ surligne?: string;
  /** (point 1 de 12h04) les e-mails en cause d'un doublon (clés `cleEmailDoublon`), écrits en ROUGE */ emailsEnRouge?: readonly string[];
}) {
  const nom = nomGestionnaire({ civilite: g.civilite, prenom: (g.prenom ?? '').trim(), nom: (g.nom ?? '').trim() }) || '—';
  /* 🔴 (Arno, 29/11/2026, 13h46, point 1) « afficher le numéro de téléphone à partir de l'écriture du dessus et pas directement sous le cartouche ; la zone
     d'écriture doit commencer au même endroit pour tous les contacts affichés » : une GRILLE — colonne 1 le badge, colonne 2 le nom PUIS les téléphones et
     les e-mails (même bord gauche), colonne 3 l'action (« − », « Modifier ») sur toute la hauteur du contact. Dans une liste `csc-grille`, les colonnes sont
     PARTAGÉES par tous les contacts (subgrid) : la colonne du badge a la largeur du plus long, le bord est le même pour tous. */
  const lignes = 1 + g.coordonnees.length;
  return (
    <span className="csc-contact" data-csc-contact={g.id ?? ''}>
      {avant !== null && <span className="csc-badge">{avant}</span>}
      <span className="csc-l1">
        <span className="csc-texte"><strong><Surligne texte={nom} terme={surligne} /></strong>
          {g.titre ? <span className="loc-muet"> · <Surligne texte={g.titre} terme={surligne} /></span> : null}{apres}</span>
      </span>
      {droite !== null && <span className="csc-droite" style={{ gridRow: `1 / span ${lignes}` }}>{droite}</span>}
      {/* les téléphones puis les e-mails, une ligne chacun (16h49 : le libellé de la coordonnée à droite) */}
      <CoordonneesEnLignes coordonnees={g.coordonnees} surligne={surligne} emailsEnRouge={emailsEnRouge} valeur={valeur} actions={actions} ligne={ligne} />
    </span>
  );
}
/** La feuille d'un contact en lignes : rendue par le bloc des contacts du syndic ET par le bloc « Habitants et gardiens » (l'un peut être seul). */
export const CSS_CONTACT_EN_LIGNES = `
/* (Arno, 29/11/2026, 13h46, point 1) colonne 1 le badge, colonne 2 le nom puis les coordonnees (meme bord), colonne 3 l action ; dans une liste
   csc-grille les colonnes sont partagees par tous les contacts (subgrid) : un seul bord gauche pour tout le bloc */
.csc-contact{display:grid;grid-template-columns:max-content minmax(0,1fr) auto;align-items:baseline;min-width:0;flex:1 1 auto}
.csc-badge{grid-column:1;grid-row:1;margin-right:.5em}
.csc-l1{grid-column:2;grid-row:1;min-width:0}
.csc-droite{grid-column:3;align-self:start;margin-left:8px;display:flex;align-items:flex-start}
.csc-texte{min-width:0;overflow-wrap:anywhere}
.csc-coord{grid-column:2;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
/* (Arno, 29/11/2026, 13h46, point 3) le libelle discret dans une colonne de largeur FIXE (celle de « Telephone : »), la valeur ensuite : alignees partout */
.csc-coord{display:grid;grid-template-columns:5.6em minmax(0,1fr) auto;column-gap:.35em;align-items:baseline}
/* (Arno, 29/11/2026, 16h49, point 1) le libelle de la coordonnee, a droite de sa ligne, discret */
.csc-etiquette{grid-column:3;justify-self:end;text-align:right;color:var(--color-svv-muted);font-size:.85em;white-space:nowrap;padding-left:.6em}
/* ecran etroit : le numero d un seul tenant, le libelle de droite passe sur deux lignes s il le faut */
/* (decision d Arno, 29/11/2026) ecran etroit : le libelle de la coordonnee passe SOUS la valeur (petit, discret, aligne a gauche sous elle) ; le numero
   d un seul tenant. A l ordinateur, rien ne change (libelle a droite). */
@media (max-width: 600px){.csc-valeur[data-csc-tel]{white-space:nowrap}.csc-etiquette{grid-column:2;justify-self:start;text-align:left;padding-left:0;white-space:normal;font-size:.78em;line-height:1.2}}
/* (Arno, 29/11/2026, 17h16, point 3) avec des gestes : libelle | valeur | libelle de la coordonnee (colonne FIXE) | gestes (colonne FIXE) — alignes en colonnes */
.csc-coord--actions{grid-template-columns:5.6em minmax(0,1fr) 8.5em auto}
.csc-actions{grid-column:4;display:flex;align-items:center;justify-content:flex-end;gap:6px;padding-left:.6em}
/* ecran etroit : les gestes sous la ligne, au bord DROIT comme avant (les colonnes de Copier restent alignees : la place vide sur un telephone) */
@media (max-width: 600px){.csc-coord--actions{grid-template-columns:5.6em minmax(0,1fr) auto}.csc-coord--actions .csc-actions{grid-column:1 / -1;justify-content:flex-end;padding:2px 0 4px}}
.csc-libelle{color:var(--color-svv-muted);font-size:.85em;white-space:nowrap}
/* (decision d Arno, 29/11/2026) une valeur n est JAMAIS coupee au milieu : retour a la ligne aux seuls points de coupure naturels (espaces, apres « @ ») */
.csc-valeur{min-width:0;overflow-wrap:normal;word-break:normal}
ul.csc-grille{display:grid;grid-template-columns:max-content minmax(0,1fr) auto}
ul.csc-grille > li{grid-column:1 / -1;display:grid;grid-template-columns:subgrid}
/* (Arno, 29/11/2026, 13h46, point 2) interligne RESSERRE dans un contact (nom, telephones, e-mails) ; un espace plus GRAND entre deux contacts */
.csc-contact{line-height:1.3;row-gap:0}
ul.csc-grille{row-gap:14px}
ul.csc-grille > li{padding:0;margin:0}
ul.csc-grille > li > .csc-contact{grid-column:1 / -1;grid-template-columns:subgrid}
/* ecran etroit : la place ne permet pas le badge a gauche (le texte se couperait en plein mot) — le badge passe AU-DESSUS, le nom puis les coordonnees
   partent tous du meme bord gauche, sur toute la largeur ; l action reste a droite */
@media (max-width: 600px){
  ul.csc-grille,.csc-contact{grid-template-columns:minmax(0,1fr) auto}
  .csc-badge{grid-column:1;grid-row:1;margin:0 0 2px;justify-self:start}
  .csc-badge ~ .csc-l1{grid-row:2}
  .csc-l1{grid-column:1}
  .csc-droite{grid-column:2}
  /* (13h46, point 3) l action ne couvre que le haut du contact (badge et nom) : dessous, les coordonnees prennent toute la largeur (pas de coupure) */
  .csc-contact > .csc-droite{grid-row:1 / span 2 !important}
  .csc-coord{grid-column:1 / -1}
}
.csc-coord--alerte{color:var(--color-svv-red);font-weight:700}
.csc-trouve{background:color-mix(in srgb, var(--color-svv-red) 22%, transparent);color:inherit;border-radius:3px;padding:0 1px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
`;
