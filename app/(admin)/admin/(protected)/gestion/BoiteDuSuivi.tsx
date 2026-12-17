'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { API_PREAVIS_GESTION } from '../location/preavisSynchro';
import { EchangesLigne, libelleModeleVingt } from '../location/EchangesVingt';
import { CSS_VINGT_POURCENT, GestesLigne, useMailDeLaLigne } from '../location/VingtPourcent';
import { PlafondCtx, useMailEntretien } from '../location/MailEntretien';
import { CSS_ENTRETIENS } from '../location/Entretiens';
import { CSS_TAXE_FONCIERE } from '../location/BlocTaxeFonciere';
import { CSS_LOCATION_ECRANS } from '../location/commun';
import type { MailVingt } from '../location/MailVingtPourcent';
import { CONFIG_ENTRETIENS, configDuSuivi, type ConfigSuivi } from '../../../../lib/suivis/configSuivis';
import { libelleModeleSuivi, type CleSuiviAnnuel } from '../../../../lib/suivis/modelesSuivis';
import { libelleModeleEntretien } from '../../../../lib/location/mailEntretien';
import { phraseDernierMailEchange, type LigneVingtPourcent, type SuiviVingtLu } from '../../../../lib/location/vingtPourcent';
import type { LigneEntretien, SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';
import type { DossierDeSuivi, SuiviDuBien } from '../../../../lib/gestion/suivisDuBien';
import type { ModuleSuivi } from '../../../../lib/suivis/modulesSuivis';

/**
 * ══ 🔴🔴 LA BOÎTE MAIL D'UNE LIGNE « SUIVI <MODULE> » DE LA FICHE DU BIEN (Arno, 17/12/2026) ══════════════════════════════════════════════════════════
 *
 * « Ligne de suivi dépliée : la MÊME boîte mail que dans le module (même composant, mêmes données, AUCUNE copie en base) : liste des conversations et des
 * mails, pièces jointes, et possibilité de répondre / écrire comme depuis le module (mêmes destinataires par défaut, même clé par geste, même reprise
 * automatique). Un mail envoyé ou reçu ici apparaît aussitôt dans le module, dans la boîte générale et dans le flux de l'historique du bien — et inversement. »
 *
 *   · MÊMES DONNÉES : les lignes du module, lues par LA route des écrans de suivi de la Gestion (`/api/admin/gestion/preavis?<lecture du module>=1`, droit
 *     Gestion, lecture seule) — puis celles de CE bien (ses dossiers, ceux de la ligne « Suivi … ») ;
 *   · MÊME COMPOSANT : pour chaque dossier, LE code de la ligne du module — 20 % : `useMailDeLaLigne` (sous `GestesLigne`) ; Entretiens, Assurance locataire,
 *     PNO, taxe foncière : `useMailEntretien` (sous `PlafondCtx`) — le bouton « Envoyer un mail », les « Échanges » (`EchangesLigne`, avec « Répondre »,
 *     « Répondre à tous », « Transférer », les pièces) et le module d'écriture (`ModuleMailSuivi` → `Redaction` : ses destinataires proposés, sa bibliothèque
 *     de modèles, une clé par clic, la reprise automatique, la marque du suivi que la route d'envoi relit pour ranger le mail dans le module) ;
 *   · un dossier que le module ne montre plus (restitution faite, locataire parti…) : ses « Échanges » en lecture, comme le module montre une restitution
 *     faite (sans « Répondre ») — rien ne disparaît de l'historique.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
type Lu = { etat: 'lecture' } | { etat: 'erreur'; message: string } | { etat: 'ok'; vingt?: SuiviVingtLu; suivi?: SuiviEntretiensLu };

/** La configuration d'un suivi à moteur commun (Entretiens, Assurance locataire, PNO, taxe foncière). PUR. */
export const configDuModule = (m: Exclude<ModuleSuivi, 'vingt_pourcent'>): ConfigSuivi => (m === 'entretiens' ? CONFIG_ENTRETIENS : configDuSuivi(m) ?? CONFIG_ENTRETIENS);
/** Le paramètre de lecture du module sur la route des écrans de suivi (celui que son écran Gestion demande). PUR. */
export const parametreDeLecture = (m: ModuleSuivi): string => (m === 'vingt_pourcent' ? 'vingtPourcent' : configDuModule(m).parametreLecture);
/** Le libellé d'un modèle de mail du module (comme ses « Échanges » le disent). PUR. */
const libelleDuModule = (m: ModuleSuivi): ((x: string | null) => string) => (m === 'vingt_pourcent' ? libelleModeleVingt
  : m === 'entretiens' ? (x) => libelleModeleEntretien(x) : (x) => libelleModeleSuivi(m as CleSuiviAnnuel, x));

export const MENTION_DOSSIER_FAIT = 'Restitution faite : la conversation se lit ici, comme dans le module (sans « Répondre »).';
export const MENTION_DOSSIER_HORS_MODULE = 'Ce dossier n’est plus suivi dans le module : sa conversation reste lisible ici, et dans la boîte générale.';

export function BoiteDuSuivi({ lotId, s, mail, onRelire }: { lotId: number; s: SuiviDuBien & { module: ModuleSuivi }; mail: MailVingt | null; onRelire: () => void }) {
  const [lu, setLu] = useState<Lu>({ etat: 'lecture' });
  const [version, setVersion] = useState(0);
  const [maintenant] = useState(() => new Date());
  // un geste du module (mail lu, module refermé, mail envoyé) : le module se relit, et la ligne « Suivi … » avec lui (son nombre de mails)
  const relire = (): void => { setVersion((v) => v + 1); onRelire(); };
  useEffect(() => {
    let vivant = true;
    fetch(`${API_PREAVIS_GESTION}?${parametreDeLecture(s.module)}=1`, { cache: 'no-store' })
      .then(async (r) => ({ statut: r.status, d: await r.json() as { etat?: string; data?: unknown; message?: string } }))
      .then(({ statut, d }) => {
        if (!vivant) return;
        if (d.etat === 'ok' && d.data !== undefined && d.data !== null) {
          setLu(s.module === 'vingt_pourcent' ? { etat: 'ok', vingt: d.data as SuiviVingtLu } : { etat: 'ok', suivi: d.data as SuiviEntretiensLu });
        } else setLu({ etat: 'erreur', message: statut === 403 ? 'Accès refusé.' : d.message ?? 'Lecture impossible.' });
      })
      .catch(() => { if (vivant) setLu({ etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' }); });
    return () => { vivant = false; };
  }, [s.module, version]);
  const lecture = (d: DossierDeSuivi, mention: string, l: Parameters<typeof EchangesLigne>[0]['l'] = d) => (
    <DossierEnLecture key={d.cle} d={d} l={l} mention={mention} maintenant={maintenant} libelleModele={libelleDuModule(s.module)} />);
  let contenu: ReactNode;
  if (lu.etat === 'lecture') contenu = <p className="loc-muet" role="status" data-suivi-boite-lecture>Lecture du suivi…</p>;
  else if (lu.etat === 'erreur') {
    // le module illisible : ses conversations restent lisibles (la ligne « Suivi … » les connaît)
    contenu = <><p className="cp-refus" role="alert" data-suivi-boite-erreur>{lu.message}</p>{s.dossiers.map((d) => lecture(d, MENTION_DOSSIER_HORS_MODULE))}</>;
  } else if (s.module === 'vingt_pourcent' && lu.vingt !== undefined) {
    const v = lu.vingt;
    contenu = (
      <GestesLigne.Provider value={{ onFiche: () => {}, mail, onRelire: relire }}>
        {s.dossiers.map((d) => {
          const l = v.lignes.find((x) => String(x.sortieId) === d.cle);
          if (l !== undefined) return <DossierVingt key={d.cle} d={d} l={l} />;
          const faite = (v.faites ?? []).find((f) => String(f.sortieId) === d.cle);
          return faite !== undefined ? lecture(d, MENTION_DOSSIER_FAIT, faite) : lecture(d, MENTION_DOSSIER_HORS_MODULE);
        })}
      </GestesLigne.Provider>);
  } else if (s.module !== 'vingt_pourcent' && lu.suivi !== undefined) {
    const su = lu.suivi; const cfg = configDuModule(s.module);
    // Entretiens, Assurance locataire : la ligne du module a la clé du dossier ; PNO, taxe foncière : la ligne du module EST le bien
    const ligneDe = (d: DossierDeSuivi): LigneEntretien | undefined => (s.module === 'assurance_pno' || s.module === 'taxe_fonciere'
      ? su.lignes.find((x) => x.lotId === lotId) : su.lignes.find((x) => x.cle === d.cle));
    contenu = (
      <PlafondCtx.Provider value={su.plafond ?? null}>
        {s.dossiers.map((d) => {
          const l = ligneDe(d);
          return l !== undefined
            ? <DossierEntretien key={d.cle} d={d} l={l} lu={su} cfg={cfg} mail={mail} onRelire={relire} />
            : lecture(d, MENTION_DOSSIER_HORS_MODULE);
        })}
      </PlafondCtx.Provider>);
  } else contenu = s.dossiers.map((d) => lecture(d, MENTION_DOSSIER_HORS_MODULE));
  return (
    // `ent` : les règles des écrans de suivi qui s'appliquent DANS leur page (`.ent …` : l'année de l'avis de taxe foncière du module d'écriture)
    <div className="ent sdh-boite" data-suivi-boite={s.module}>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_ENTRETIENS + CSS_TAXE_FONCIERE}{CSS_BOITE_DU_SUIVI}</style>
      {contenu}
    </div>
  );
}

/** La tête d'un dossier : son intitulé, son dernier mail échangé, et le bouton du module (« Envoyer un mail »). */
function TeteDuDossier({ d, nombre, dernierLe, action }: { d: DossierDeSuivi; nombre: number; dernierLe: string | null; action?: ReactNode }) {
  const dernier = phraseDernierMailEchange(nombre, dernierLe);
  return (
    <div className="sdh-boite-tete">
      <span className="sdh-dossier-intitule" data-suivi-dossier-intitule>{d.intitule}</span>
      {dernier !== null && <span className="sdh-dossier-dernier">{dernier}</span>}
      {action}
    </div>
  );
}

/** Un dossier du 20 % : LE code de la ligne du module (`useMailDeLaLigne`) — « Échanges (N) » avec « Répondre », le module d'écriture. */
function DossierVingt({ d, l }: { d: DossierDeSuivi; l: LigneVingtPourcent }) {
  const { bouton, suite } = useMailDeLaLigne(l, false);
  return (
    <section className="sdh-boite-dossier" data-suivi-dossier={d.cle} data-suivi-dossier-module>
      <TeteDuDossier d={d} nombre={l.echanges?.nombre ?? d.echanges.nombre} dernierLe={l.echanges?.dernierLe ?? d.echanges.dernierLe} action={bouton} />
      {suite(true)}
    </section>
  );
}

/** Un dossier d'un suivi à moteur commun : LE code de la ligne du module (`useMailEntretien`) — « Échanges (N) » avec « Répondre », le module d'écriture. */
function DossierEntretien({ d, l, lu, cfg, mail, onRelire }: { d: DossierDeSuivi; l: LigneEntretien; lu: SuiviEntretiensLu; cfg: ConfigSuivi; mail: MailVingt | null; onRelire: () => void }) {
  const { bouton, echanges, module } = useMailEntretien(l, lu.aujourdhui, mail, false, onRelire, null, null, null, cfg, lu.lignes);
  const nombre = l.echanges?.nombre ?? d.echanges.nombre;
  return (
    <section className="sdh-boite-dossier" data-suivi-dossier={d.cle} data-suivi-dossier-module>
      <TeteDuDossier d={d} nombre={nombre} dernierLe={l.echanges?.dernierLe ?? d.echanges.dernierLe} action={bouton} />
      {/* le titre que le bloc « Échanges » de l'écran porte (ses échanges y sont rendus sans titre) */}
      <p className="vgp-coord-titre vgp-echanges-titre">Échanges ({nombre})</p>
      {echanges}
      {module}
    </section>
  );
}

/** Un dossier que le module ne montre pas (ou plus) : sa conversation, en lecture — `EchangesLigne`, comme une restitution faite dans le module. */
function DossierEnLecture({ d, l, mention, maintenant, libelleModele }: { d: DossierDeSuivi; l: Parameters<typeof EchangesLigne>[0]['l']; mention: string;
  maintenant: Date; libelleModele: (m: string | null) => string }) {
  return (
    <section className="sdh-boite-dossier" data-suivi-dossier={d.cle} data-suivi-dossier-lecture>
      <TeteDuDossier d={d} nombre={d.echanges.nombre} dernierLe={d.echanges.dernierLe} />
      <p className="loc-muet sdh-mention" data-suivi-dossier-mention>{mention}</p>
      <EchangesLigne l={l} maintenant={maintenant} libelleModele={libelleModele} />
    </section>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons seulement (Clair et Sombre). Un dossier = un cadre ; sa tete passe a la ligne sur telephone. */
export const CSS_BOITE_DU_SUIVI = `
.sdh-boite{display:flex;flex-direction:column;gap:10px;margin:6px 0 2px;min-width:0}
.sdh-boite-dossier{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px 10px;box-sizing:border-box;
  border:1px solid var(--color-svv-line);border-radius:.6rem;background:var(--color-svv-surface);overflow-wrap:anywhere}
.sdh-boite-tete{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;min-width:0}
.sdh-boite-tete .sdh-dossier-intitule{font-weight:700;color:var(--color-svv-ink);font-size:.88rem;flex:1 1 14rem;min-width:0}
.sdh-boite-tete .sdh-dossier-dernier{font-size:.82rem;color:var(--color-svv-muted)}
.sdh-boite-tete .vgp-envoyer-mail{width:auto;margin:0}
.sdh-mention{margin:0}
`;
