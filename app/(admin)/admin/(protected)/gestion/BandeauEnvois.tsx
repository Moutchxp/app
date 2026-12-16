'use client';

import { useCallback, useEffect, useState } from 'react';
import { etatAffiche, grouperEnvois, motEnAttente, motGroupeEnvoi, type EtatFile } from '../../../../lib/gestion/fileEnvoi';

/**
 * 🔴 LOT ENVOI-ARRIERE-PLAN — CE QUI N'EST PAS (ENCORE) PARTI.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴🔴 (Arno, 16/12/2026) QUATRE ÉTATS, « clairs et sans jargon », et un seul demande un geste :
 *   · « Envoi en cours » — neutre, quelques secondes, entre le clic et le départ ;
 *   · « Envoyé à 14h32 » — vert, quelques minutes : le mail est parti, la relève va le ranger dans « Envoyés » ;
 *   · « Envoi en attente — il partira automatiquement, prochaine tentative à 14h35 » — ORANGE, puis ROUGE au-delà de 30 min (la pastille rouge
 *     de la boîte) : une tentative a échoué, la cause en français est à côté, et « Réessayer maintenant » relance sans attendre. Plus JAMAIS de retour
 *     en brouillon : rien n'est perdu, rien à refaire ;
 *   · « Non envoyé » — ROUGE, avec sa cause et le lien vers le brouillon : les lignes d'AVANT ce lot, que « Ignorer » sert encore.
 * Et le COMPTEUR, en tête : « N mails en attente d'envoi ».
 *
 * 🔴 LE MOT PORTE L'INFORMATION, JAMAIS LA COULEUR SEULE : « Non envoyé » se lit en niveaux de gris comme il se lit
 * par un daltonien. La couleur n'est qu'un renfort — règle de tout le module.
 *
 * ⚠️ IL NE S'AFFICHE PAS QUAND IL N'Y A RIEN. Un bandeau permanent qui dit « rien à signaler » cesse d'être lu, et
 * le jour où il dit quelque chose, personne ne le voit.
 *
 * ⚠️ SANS LA MIGRATION 271, la route rend une liste vide : ce bandeau n'existe simplement pas, et l'envoi reste
 * synchrone comme avant.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

interface EnvoiEnCours {
  id: number;
  filId: number | null;
  objet: string;
  destinataires: string[];
  etat: EtatFile;
  demandeLe: string;
  cause: string | null;
  brouillonId: number | null;
  essais: number;
  prochaineTentativeLe: string | null;
  termineLe: string | null;
}

/**
 * ⚠️ RELU RÉGULIÈREMENT, MAIS PAS TROP. Un envoi ordinaire dure quelques secondes : cinq secondes suffisent à le
 * voir naître et disparaître. Interroger chaque seconde ferait quatre-vingts requêtes par minute pour une liste
 * presque toujours vide.
 */
const INTERVALLE_MS = 5000;

export function BandeauEnvois({ filId, sauf = null, onRouvrir }: {
  /** Borne l'affichage à un échange. `null` = tous, ce qu'on veut en tête du module. */
  filId?: number | null;
  /**
   * ══ 🔴🔴 LOT PJ-APRES-VIDAGE — L'ÉCHANGE DONT LE BANDEAU EST DÉJÀ À L'ÉCRAN ════════════════════════════════
   *
   * CONSTAT D'ARNO : le même échec s'affichait QUATRE fois — deux en tête de page, deux dans le fil. Deux causes,
   * et celle-ci est la première : `GestionVue` pose un bandeau GÉNÉRAL, `Conversation` en pose un BORNÉ au fil
   * ouvert. Quand on regarde justement ce fil, la même phrase est donc écrite deux fois à dix centimètres
   * d'intervalle — et rien n'y distingue l'une de l'autre, donc on croit à deux pannes.
   *
   * 🔴 C'EST LA TÊTE DE PAGE QUI SE TAIT, JAMAIS LE FIL. Le bandeau du fil est posé À CÔTÉ du message concerné,
   * là où se fait le geste ; celui de la tête n'est qu'un rappel pour les écrans où l'échange n'est pas visible.
   * Supprimer le mauvais des deux ferait disparaître l'échec de l'endroit où on le répare.
   *
   * `null` = on ne masque rien (aucun fil ouvert, ou bandeau déjà borné par `filId`).
   */
  sauf?: number | null;
  /** Rouvre le brouillon d'un envoi échoué. Absent = on affiche la cause sans proposer de geste. */
  onRouvrir?: (brouillonId: number) => void;
}) {
  const [lignes, setLignes] = useState<EnvoiEnCours[]>([]);
  /**
   * 🔴 LOT BANDEAU-ET-BROUILLONS — le lien « Ignorer » n'existe QUE si la migration 284 est appliquée. La route
   * le dit ; on ne le devine pas. Un lien qui ne fait rien est pire que pas de lien.
   */
  const [ignorable, setIgnorable] = useState(false);
  // 🔴 (16/12/2026) le compteur des mails pas encore partis (toute la boîte, même quand le bandeau est borné à un fil), et l'heure du SERVEUR
  const [enAttente, setEnAttente] = useState(0);
  const [maintenant, setMaintenant] = useState<string | null>(null);
  /**
   * 🔴 (16/12/2026) « Réessayer maintenant » : les lignes qu'on vient de relancer, avec leur compte de tentatives AU CLIC. Le mot change tout de
   * suite (« Nouvelle tentative lancée. ») et tient tant que la file n'a pas repris la ligne (même compte) ; dès qu'elle l'a reprise (une tentative
   * de plus : partie, ou de nouveau en attente avec sa cause), c'est la vérité de la base qui s'affiche.
   */
  const [relancees, setRelancees] = useState<Record<string, number>>({});

  const relire = useCallback(async () => {
    try {
      const q = filId ? `?fil=${filId}` : '';
      const res = await fetch(`/api/admin/gestion/envois-en-cours${q}`, { cache: 'no-store' });
      const d = (await res.json()) as { etat?: string; lignes?: EnvoiEnCours[]; ignorable?: boolean; enAttente?: number; maintenant?: string };
      // ⚠️ Une erreur laisse la liste TELLE QU'ELLE ÉTAIT : la vider ferait disparaître un « Non envoyé » à cause
      //   d'un hoquet de réseau, c'est-à-dire effacer l'alerte au lieu de la porter.
      if (d.etat === 'ok') {
        const suite = d.lignes ?? [];
        setLignes(suite); setIgnorable(d.ignorable === true);
        setEnAttente(typeof d.enAttente === 'number' ? d.enAttente : 0);
        setMaintenant(typeof d.maintenant === 'string' ? d.maintenant : null);
        // on oublie les relances des lignes qui ne sont plus là (parties et rangées) : la liste ne grossit jamais
        setRelancees((avant) => Object.fromEntries(Object.entries(avant).filter(([id]) => suite.some((l) => String(l.id) === id))));
      }
    } catch { /* silence : on garde ce qu'on affichait */ }
  }, [filId]);

  useEffect(() => {
    void relire();
    const t = setInterval(() => { void relire(); }, INTERVALLE_MS);
    return () => clearInterval(t);
  }, [relire]);

  /**
   * 🔴 DEUX RÉDUCTIONS, DANS CET ORDRE : on retire d'abord ce que le fil ouvert dit déjà, on regroupe ensuite les
   * tentatives identiques de ce qui reste. L'inverse compterait des tentatives qu'on s'apprête à ne pas montrer,
   * et annoncerait « 2 tentatives » au-dessus d'un bandeau qui n'en montre qu'une.
   */
  /**
   * ══ 🔴 « IGNORER » — LE BANDEAU SE TAIT POUR CET ÉCHEC, SANS RIEN SUPPRIMER ═══════════════════════════════
   *
   * ⚠️ ON RETIRE LES LIGNES DE L'ÉCRAN TOUT DE SUITE, avant même la réponse : la relecture n'a lieu que toutes
   * les cinq secondes, et un bandeau qui reste cinq secondes après qu'on a cliqué « Ignorer » fait recliquer.
   * En cas d'échec de la requête, la relecture suivante les ramènera — c'est-à-dire la vérité de la base.
   *
   * 🔴 UN GROUPE S'IGNORE EN ENTIER. Le bandeau dit « 2 tentatives non envoyées » : n'en taire qu'une laisserait
   * le bandeau à l'écran en disant « 1 tentative », ce qui se lirait comme un nouvel échec.
   */
  const ignorer = async (ids: readonly number[]) => {
    setLignes((avant) => avant.filter((l) => !ids.includes(l.id)));
    for (const id of ids) {
      try {
        await fetch('/api/admin/gestion/envois-en-cours', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, ignorer: true }),
        });
      } catch { /* silence : la relecture suivante ramènera ce qui n'a pas été pris */ }
    }
    await relire();
  };

  /** 🔴 (16/12/2026) « Réessayer maintenant » : tout le groupe (les mêmes tentatives) ; le mot change tout de suite, la relecture dit la suite. */
  const essaisDe = new Map(lignes.map((l) => [l.id, l.essais]));
  const reessayer = async (ids: readonly number[]) => {
    setRelancees((avant) => ({ ...avant, ...Object.fromEntries(ids.map((id) => [String(id), essaisDe.get(id) ?? 0])) }));
    for (const id of ids) {
      try {
        await fetch('/api/admin/gestion/envois-en-cours', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, reessayer: true }),
        });
      } catch { /* silence : la relecture suivante dira la vérité de la base */ }
    }
    await relire();
  };

  const visibles = sauf === null ? lignes : lignes.filter((l) => l.filId !== sauf);
  const groupes = grouperEnvois(visibles);

  if (groupes.length === 0 && enAttente === 0) return null;
  const horloge = maintenant === null ? new Date() : new Date(maintenant);

  return (
    <div className="bev-envois" role="status" aria-live="polite">
      <style>{CSS_BANDEAU_ENVOIS}</style>
      {/* 🔴 (16/12/2026) LE COMPTEUR : visible dès qu'un mail n'est pas parti, même si ce bandeau est borné à un autre fil */}
      {enAttente > 0 && <p className="bev-compteur" data-bev-compteur={enAttente}>{motEnAttente(enAttente)}</p>}
      {groupes.map(({ ligne: l, nb, ids }) => {
        const a = etatAffiche(l, horloge);
        // relancée, et la file ne l'a pas encore reprise (même compte de tentatives qu'au clic)
        const relancee = a.reessayable && ids.some((id) => relancees[String(id)] !== undefined && relancees[String(id)] === essaisDe.get(id));
        return (
          <p key={l.id} className={`bev-envoi bev-envoi--${a.ton}`} data-bev-etat={l.etat} data-bev-ton={a.ton}>
            {/* 🔴 LE MOT D'ABORD, toujours : c'est lui qui porte l'état, la couleur ne fait que l'appuyer. Et c'est
                LUI qui porte le nombre — « Non envoyé » lu deux fois ne dit pas « 2 tentatives non envoyées ». */}
            <span className="bev-envoi-mot" title={nb > 1 ? `Tentatives nos ${ids.join(', ')}` : undefined} data-bev-mot>
              {l.etat === 'echec' ? motGroupeEnvoi(l.etat, nb) : nb > 1 ? `${a.mot} (${nb})` : a.mot}
            </span>
            <span className="bev-envoi-objet" title={l.objet}>
              {l.objet.trim() === '' ? '(sans objet)' : l.objet}
            </span>
            {l.destinataires.length > 0 && (
              <span className="bev-envoi-dest">à {l.destinataires.join(', ')}</span>
            )}
            {/* La CAUSE, en français, à côté du mot : aller la chercher ailleurs ferait perdre du temps. */}
            {(l.etat === 'echec' || a.reessayable) && l.cause !== null && <span className="bev-envoi-cause" data-bev-cause>{l.cause}</span>}
            {/* 🔴 (16/12/2026) la phrase qui rassure, et l'heure de la prochaine tentative ; relancé : on le dit tout de suite */}
            {a.note !== null && <span className="bev-envoi-note" data-bev-note>{relancee ? 'Nouvelle tentative lancée.' : a.note}</span>}
            {a.reessayable && !relancee && (
              <button type="button" className="svv-btn svv-btn-outline bev-envoi-reessayer" onClick={() => void reessayer(ids)} data-bev-reessayer>
                Réessayer maintenant
              </button>
            )}
            {l.etat === 'echec' && l.brouillonId !== null && onRouvrir && (
              <button type="button" className="gst-lien-bouton" onClick={() => onRouvrir(l.brouillonId as number)}>
                Rouvrir le brouillon
              </button>
            )}
            {/* 🔴 LA PHRASE QUI RASSURE : le travail n'est pas perdu. Sans elle, on rouvre tout pour vérifier. */}
            {l.etat === 'echec' && <span className="bev-envoi-note">Le message est retourné dans les Brouillons.</span>}
            {/* ⚠️ « IGNORER » EN DERNIER, ET DISCRET : c'est le geste qu'on fait quand on a réglé la question
                autrement. Le mettre en avant inviterait à faire taire une alerte plutôt qu'à la traiter. */}
            {l.etat === 'echec' && ignorable && (
              <button type="button" className="gst-lien-bouton bev-envoi-ignorer"
                title="Masquer ce signalement. Rien n’est supprimé : la cause et l’heure restent enregistrées."
                onClick={() => void ignorer(ids)}>
                Ignorer
              </button>
            )}
          </p>
        );
      })}
    </div>
  );
}

export const CSS_BANDEAU_ENVOIS = `
.bev-envois{display:flex;flex-direction:column;gap:4px;margin:0 0 8px;min-width:0}
.bev-compteur{margin:0;padding:4px 10px;font-size:.82rem;font-weight:700;color:var(--color-svv-ink)}
.bev-envoi{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:0;padding:6px 10px;font-size:.82rem;
  color:var(--color-svv-ink);background:var(--color-svv-field);border-radius:.4rem;min-width:0}
/* 🔴 ROUGE = un geste attendu (« Non envoyé ») ou une attente trop longue (30 min, la pastille rouge) ; ORANGE = une attente qui se
   resout toute seule ; VERT = parti ; neutre = en cours (quelques secondes : en faire une alerte ferait paraitre anormal l'ordinaire). */
.bev-envoi--rouge{border-left:3px solid var(--color-svv-red);background:var(--color-svv-red-soft)}
.bev-envoi--orange{border-left:3px solid var(--color-svv-orange);background:var(--color-svv-orange-soft)}
.bev-envoi--vert{border-left:3px solid var(--color-svv-green);background:var(--color-svv-green-soft)}
.bev-envoi-mot{font-weight:700;white-space:nowrap}
.bev-envoi--rouge .bev-envoi-mot{color:var(--color-svv-red)}
.bev-envoi--orange .bev-envoi-mot{color:var(--color-svv-orange)}
.bev-envoi--vert .bev-envoi-mot{color:var(--color-svv-green-ink)}
.bev-envoi-objet{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:22rem}
.bev-envoi-dest,.bev-envoi-note{color:var(--color-svv-muted)}
/* Discret, et repousse a droite : on regle la panne, on ne fait pas taire l'alerte en premier reflexe. */
.bev-envoi-ignorer{margin-left:auto;color:var(--color-svv-muted);font-size:.78rem}
.bev-envoi-reessayer{width:auto;min-height:36px;padding:0 10px;font-size:.8rem}
.bev-envoi-cause{overflow-wrap:anywhere}
@media (max-width:480px){.bev-envoi-objet{max-width:100%}.bev-envoi-reessayer{min-height:44px}}
`;
