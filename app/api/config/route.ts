import { NextResponse } from "next/server";

import { getBotProfileSummaries, getCharacterManifest } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  const bots = await getBotProfileSummaries();
  const character = await getCharacterManifest();
  return NextResponse.json({
    bots,
    character,
    defaults: {
      model: bots[0]?.model ?? "GPT 5.4",
    },
  });
}
