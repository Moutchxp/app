import type { Metadata } from 'next';
import { THEME_DEFAUT } from '../lib/admin/theme';
import { modeRecette, modeReelLocal, TEXTE_MODE_REEL } from '../lib/recette/mode';
import { etatEnvoiReel } from '../lib/recette/gardeSortie';
import { etatAdressePubliqueCourant, MOT_ADRESSE_INJOIGNABLE, MOT_SANS_ADRESSE_PUBLIQUE } from '../lib/recette/adressePublique';
import { hostname } from 'node:os';

/** L'interface admin ne doit jamais être indexée (EX-1, isolation du public). */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  /**
   * 🔴 Arno (15/11/2026) — iOS (Safari ET Chrome) transforme d'office les adresses e-mail, numéros et adresses du texte en liens : le DOM
   * reçu ne correspond plus à celui que React attend (« Hydration failed », pastille « 1 Issue » sur le compte rendu de pré-visite, à cause
   * de l'adresse du bandeau de recette). Dans l'admin, on coupe cette détection : nos liens sont posés par l'application elle-même.
   */
  formatDetection: { email: false, telephone: false, address: false, date: false },
};

/**
 * Layout du groupe (admin). NE rend PAS de <html>/<body> (fournis par le root layout).
 *
 * LOT 37 — porte la RACINE unique du thème admin : `.svv-adm-root` avec `data-theme`. Scope volontairement RESTREINT à l'admin
 * (jamais `:root`) → le tunnel public et le PDF du certificat ne basculent jamais. Le script anti-flash (`SCRIPT_INIT_THEME`, dans le
 * `<head>` du layout racine depuis le 21/10/2026) pose `data-theme` depuis localStorage AVANT le premier paint ;
 * `suppressHydrationWarning` car la valeur réelle (client) diffère du défaut SSR.
 */
export default function AdminGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="svv-adm-root" data-theme={THEME_DEFAUT} suppressHydrationWarning>
      {/* MODE RECETTE (lot RECETTE-MAC) : bandeau sur TOUTES les pages de l'admin locale, connexion comprise. Jamais en
          production (`modeRecette()` y est toujours faux, cf. app/lib/recette/mode.ts). */}
      {modeRecette() && (() => {
        // 🔴 Arno (15/11/2026) — l'exception d'envoi réel (`RECETTE_ENVOI_REEL_VERS`) : le bandeau passe au ROUGE et nomme l'adresse permise.
        const reel = etatEnvoiReel(process.env, hostname());
        // 🔴🔴 (Arno, 14/12/2026, (B)) les liens des mails s'ouvriront-ils hors de ce Mac ? (le dernier état de la sonde, sans attendre le réseau)
        const publique = etatAdressePubliqueCourant(process.env, { demarrer: true });
        return (
        <div
          id="bandeau-recette"
          role="status"
          data-envoi-reel={reel.actif ? reel.adresse : undefined}
          style={{ background: reel.actif ? 'var(--color-svv-red)' : 'var(--color-svv-ink)', color: '#fff', padding: '.5rem 1rem', textAlign: 'center', fontWeight: 800, fontSize: '.9rem', letterSpacing: '.02em' }}
        >
          {/* 🔴 Arno (15/11/2026) — l'ADRESSE n'est pas du texte de la page : Chrome sur iPhone transforme d'office toute adresse e-mail en lien
              (il ignore `format-detection`), le DOM ne correspondait plus à celui de React (« Hydration failed », pastille « 1 Issue »). Elle est
              affichée par le CSS, depuis l'attribut (calculée UNE fois, ici, au serveur) ; un lecteur d'écran la lit par `aria-label`. */}
          {reel.actif ? <>RECETTE — envois réels autorisés vers <span className="svv-adresse-css" data-adresse={reel.adresse} role="img" aria-label={reel.adresse} />
            {reel.clientEssai ? <> et <span className="svv-adresse-css" data-adresse={reel.clientEssai} role="img" aria-label={reel.clientEssai} /> (client d’essai)</> : null}</> : 'RECETTE — aucun envoi réel'}
          <span style={{ fontWeight: 400 }}>{reel.actif ? ' · tout autre mail, l’agenda et le Drive interceptés · ' : ' · mails, agenda et Drive interceptés · '}</span>
          <a href="/admin/recette" style={{ color: '#fff', textDecoration: 'underline' }}>boîte de test</a>
          {publique.etat === 'injoignable' && (
            <div role="alert" data-recette-adresse-publique="injoignable" style={{ marginTop: '.3rem', fontWeight: 900 }}>
              ⚠ {MOT_ADRESSE_INJOIGNABLE}<span style={{ fontWeight: 400 }}> · relancez le tunnel, puis la recette avec sa nouvelle adresse</span>
            </div>
          )}
          {publique.etat === 'absente' && (
            <div data-recette-adresse-publique="absente" style={{ marginTop: '.2rem', fontWeight: 400 }}>{MOT_SANS_ADRESSE_PUBLIQUE}</div>
          )}
        </div>
        );
      })()}
      {/* 🔴 Arno (11/11/2026) — HORS mode recette sur une machine qui n'est pas la production (le Mac) : un bandeau ROUGE, sur TOUTES les
          pages de l'admin, connexion comprise. Jamais en production (`modeReelLocal()` y est toujours faux, cf. app/lib/recette/mode.ts). */}
      {modeReelLocal() && (
        <div
          id="bandeau-mode-reel"
          role="alert"
          data-bandeau-mode-reel
          style={{ background: '#b30000', color: '#fff', padding: '.6rem 1rem', textAlign: 'center', fontWeight: 900, fontSize: '.95rem', letterSpacing: '.02em' }}
        >
          {TEXTE_MODE_REEL}
          <span style={{ fontWeight: 400 }}> · pour travailler sans effet réel, relancez le site avec « npm run recette »</span>
        </div>
      )}
      {children}
    </div>
  );
}
