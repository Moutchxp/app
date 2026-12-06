import { NextResponse } from "next/server";
import { adressesProches } from "../../lib/db/adressesProches";
import { refusDeRythme } from "../../lib/cadence/memoire";

export async function POST(request: Request) {
  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — route publique qui interroge la base : rythme borné (`cadence/memoire.ts`), large pour un humain.
  const tropVite = refusDeRythme("carte", request);
  if (tropVite) return tropVite;
  try {
    const body = await request.json();
    const { lat, lon } = body;
    if (typeof lat !== "number" || typeof lon !== "number") {
      return NextResponse.json({ ok: false, erreur: "lat/lon requis (number)" }, { status: 400 });
    }
    const adresses = await adressesProches(lat, lon);
    return NextResponse.json({ ok: true, adresses });
  } catch (e) {
    console.error("[adresses-proches]", (e as Error)?.message);
    return NextResponse.json({ ok: false, erreur: "erreur serveur" }, { status: 500 });
  }
}
