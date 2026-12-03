'use client';

import { useCallback, useState } from 'react';
import { LienRetour } from '../_composants/NavigationRetour';
import { useContexteRedaction } from '../gestion/useContexteRedaction';
import { mailVingtDuContexte } from './MailVingtPourcent';
import { EcranEntretiens } from './Entretiens';
import { configDuSuivi, type CleSuivi } from '../../../../lib/suivis/configSuivis';

/**
 * 🔴🔴 (Arno, 03/12/2026) « on doit être en capacité de répondre à tous les mails reçus sur l'ensemble des natures de suivis avec les 3 boutons Répondre,
 * Répondre à tous, Transférer […] depuis tous les suivis (20 %, entretien, assurance locataire, PNO et taxe foncière). » Comme la pleine page des 20 %
 * (27/11/2026) : c'est le DROIT D'ENVOI qui décide, pas la tuile. La page prend le contexte d'écriture de la boîte Gestion (`useContexteRedaction`) :
 * « Envoyer un mail » de la ligne et les trois gestes sous chaque mail des « Échanges », depuis gestion@, contrôlés au serveur à chaque envoi.
 */
function useMailDeLaPage() {
  const redaction = useContexteRedaction();
  const [message, setMessage] = useState<string | null>(null);
  const onGeste = useCallback((m: string) => { if (m.trim() !== '') setMessage(m); }, []);
  return { mail: mailVingtDuContexte(redaction, onGeste), message };
}
const Retour = ({ message }: { message: string | null }) => <>
  <p className="loc-retour"><LienRetour href="/admin/location" mot="Location" /></p>
  {message !== null && <p className="gst-info" role="status" data-ent-geste-mail>{message}</p>}
</>;

/** « Entretiens » dans la tuile Location (pleine page) ; retour à l'accueil Location (le même écran que la Gestion). */
export function PageEntretiens() {
  const { mail, message } = useMailDeLaPage();
  return <EcranEntretiens api="/api/admin/location" mail={mail} retour={<Retour message={message} />} />;
}

/** 🔴🔴 (Arno, 01/12/2026, 21h28) un suivi annuel de justificatif en pleine page de la Location : le même écran (le moteur commun), sa configuration. */
export function PageSuivi({ suivi }: { suivi: CleSuivi }) {
  const { mail, message } = useMailDeLaPage();
  const config = configDuSuivi(suivi);
  if (config === null) return null;
  return <EcranEntretiens api="/api/admin/location" config={config} mail={mail} retour={<Retour message={message} />} />;
}
