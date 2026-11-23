import { NextResponse } from "next/server";
import { runAssistant } from "@/lib/ai";
import { getUserClient } from "@/lib/supabase/server";
import type { ChatMessage } from "@/lib/types";

export async function POST(req: Request) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });

  const { messages } = (await req.json()) as { messages: ChatMessage[] };
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: "Prazan zahtev" }, { status: 400 });
  }

  try {
    const reply = await runAssistant(messages);
    return NextResponse.json(reply);
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Greška AI asistenta" },
      { status: 500 },
    );
  }
}
