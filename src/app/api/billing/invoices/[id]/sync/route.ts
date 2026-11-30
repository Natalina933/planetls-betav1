import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json(
    { error: "Ce lien ne permet plus de confirmer un règlement. Consultez le statut de votre facture." },
    { status: 410 },
  );
}
