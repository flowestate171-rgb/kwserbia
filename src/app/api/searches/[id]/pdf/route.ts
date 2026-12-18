import { NextResponse } from "next/server";
import { createElement, type ReactElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import sharp from "sharp";
import { OfferDocument, type OfferProperty } from "@/lib/pdf/OfferDocument";
import { getUserClient } from "@/lib/supabase/server";
import type { PropertyRow } from "@/lib/types";

/** Downloads a listing photo and converts it to a compact JPEG (portals often serve WebP). */
async function loadImage(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return null;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(760, 540, { fit: "cover" })
      .jpeg({ quality: 72 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function POST(req: Request, ctx: RouteContext<"/api/searches/[id]/pdf">) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  const { supabase, user } = auth;
  const { id } = await ctx.params;
  const { propertyIds, variant, hidePhotos } = (await req.json()) as {
    propertyIds: string[];
    variant?: "agent" | "client";
    hidePhotos?: boolean;
  };
  const forClient = variant === "client";
  // Only the client copy can leave photos out; it shows the listing description instead.
  const noPhotos = forClient && hidePhotos === true;

  if (!Array.isArray(propertyIds) || propertyIds.length === 0) {
    return NextResponse.json({ error: "Izaberite bar jednu nekretninu" }, { status: 400 });
  }

  const { data: search } = await supabase.from("searches").select("*").eq("id", id).single();
  if (!search) return NextResponse.json({ error: "Pretraga nije pronađena" }, { status: 404 });

  const { data: rows } = await supabase
    .from("properties")
    .select("*")
    .eq("search_id", id)
    .in("id", propertyIds)
    .returns<PropertyRow[]>();

  // Keep the order the agent selected them in.
  const ordered = propertyIds
    .map((pid) => rows?.find((r) => r.id === pid))
    .filter((r): r is PropertyRow => Boolean(r));

  const properties: OfferProperty[] = await Promise.all(
    ordered.map(async (p) => ({ ...p, imageData: noPhotos ? null : await loadImage(p.image_url) })),
  );

  const doc = createElement(OfferDocument, {
    clientName: search.client_name,
    agentEmail: user.email ?? "",
    criteria: search.criteria,
    properties,
    forClient,
    hidePhotos: noPhotos,
  }) as unknown as ReactElement<DocumentProps>;
  const buffer = await renderToBuffer(doc);

  const fileName = `Ponuda-${search.client_name}${forClient ? "" : "-sa-linkovima"}`.replace(/[^\p{L}\p{N}-]+/gu, "-");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}.pdf`,
    },
  });
}
