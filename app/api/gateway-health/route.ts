import { NextResponse } from "next/server";

import { getGateway } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getGateway());
}
