import { NextResponse } from "next/server";

import { getBotRuntimeStatuses } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  const bots = await getBotRuntimeStatuses();
  return NextResponse.json({
    bots,
  });
}
