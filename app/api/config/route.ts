import { NextResponse } from "next/server";

import { getBotProfiles, getCharacterManifest } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  const bots = await getBotProfiles();
  const character = await getCharacterManifest();
  return NextResponse.json({
    bots,
    character,
    defaults: {
      model: bots[0]?.model ?? "GPT 5.4",
    },
  });
}
