import { NextResponse } from "next/server";

import { getOfficeAgents } from "@/lib/openclaw";

export const dynamic = "force-dynamic";

export async function GET() {
  const agents = await getOfficeAgents();
  return NextResponse.json({
    agents,
  });
}
