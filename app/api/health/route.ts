import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  return NextResponse.json(
    {
      status: "ok",
      imageGenerationConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      supabaseConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && supabaseKey?.trim()),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
