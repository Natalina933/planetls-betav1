import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json(
    { error: "Réglez votre prestation directement auprès du professionnel, selon les modalités convenues." },
    { status: 410 },
  );
}
