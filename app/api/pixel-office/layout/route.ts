import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const filePath = path.join(process.cwd(), "data", "office-layout.json");
  const raw = await readFile(filePath, "utf8");
  return NextResponse.json(JSON.parse(raw));
}
