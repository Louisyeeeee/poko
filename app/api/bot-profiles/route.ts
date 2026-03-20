import { NextResponse } from "next/server";

import { getBotProfileSummaries, getCharacterManifest } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  const [bots, character] = await Promise.all([
    getBotProfileSummaries(),
    getCharacterManifest(),
  ]);

  return NextResponse.json({
    bots,
    character,
  });
}
