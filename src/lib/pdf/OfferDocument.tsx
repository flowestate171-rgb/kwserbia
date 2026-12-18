import path from "node:path";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Criteria, PropertyRow } from "../types";
import { portalInfo, PROPERTY_TYPE_LABEL, TRANSACTION_LABEL } from "../types";

const fontDir = path.join(process.cwd(), "src/assets/fonts");
Font.register({
  family: "Roboto",
  fonts: [
    { src: path.join(fontDir, "Roboto-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fontDir, "Roboto-Medium.ttf"), fontWeight: 500 },
    { src: path.join(fontDir, "Roboto-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const LOGO = path.join(process.cwd(), "public/kw-cvetkovic-roskov-logo.png");

const RED = "#B40101";
const INK = "#16181d";
const MUTED = "#6b7280";
const LINE = "#e5e7eb";

const s = StyleSheet.create({
  page: { fontFamily: "Roboto", fontSize: 9.5, color: INK, paddingTop: 0, paddingBottom: 48 },
  band: {
    backgroundColor: "white",
    paddingHorizontal: 36,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 3,
    borderBottomColor: RED,
  },
  logo: { width: 150, height: 49 },
  bandRight: { color: MUTED, fontSize: 9, textAlign: "right" },
  bandTitle: { color: INK, fontSize: 10, fontWeight: 700, textAlign: "right", marginBottom: 2 },
  body: { paddingHorizontal: 36, paddingTop: 24 },
  h1: { fontSize: 22, fontWeight: 700, marginBottom: 4 },
  sub: { color: MUTED, fontSize: 10, marginBottom: 16 },
  clientBox: {
    borderLeftWidth: 3,
    borderLeftColor: RED,
    backgroundColor: "#f9fafb",
    padding: 12,
    marginBottom: 18,
  },
  label: { color: MUTED, fontSize: 8, textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 },
  clientName: { fontSize: 15, fontWeight: 700, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginRight: 5,
    marginBottom: 4,
    fontSize: 8.5,
    backgroundColor: "white",
  },
  card: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 6,
    marginBottom: 12,
    overflow: "hidden",
  },
  img: { width: 190, height: 135, objectFit: "cover", backgroundColor: "#f3f4f6" },
  noImg: {
    width: 190,
    height: 135,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    color: MUTED,
  },
  desc: {
    width: 230,
    minHeight: 135,
    backgroundColor: "#f9fafb",
    borderRightWidth: 1,
    borderRightColor: LINE,
    padding: 11,
  },
  descLabel: { color: MUTED, fontSize: 7, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 },
  descText: { fontSize: 8.5, lineHeight: 1.45, color: "#374151" },
  info: { flex: 1, padding: 11, justifyContent: "space-between" },
  idx: { color: RED, fontWeight: 700, fontSize: 8, marginBottom: 2 },
  title: { fontSize: 11, fontWeight: 700, marginBottom: 3 },
  loc: { color: MUTED, fontSize: 8.5, marginBottom: 6 },
  price: { fontSize: 15, fontWeight: 700, color: RED },
  stats: { flexDirection: "row", marginTop: 6 },
  stat: { marginRight: 14 },
  statVal: { fontWeight: 500, fontSize: 10 },
  statLbl: { color: MUTED, fontSize: 7.5 },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  source: { fontSize: 7.5, color: MUTED },
  link: { fontSize: 8.5, color: RED, textDecoration: "none", fontWeight: 500 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: MUTED,
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingTop: 6,
  },
});

const fmt = (n: number | null | undefined, suffix = "") =>
  n == null ? "—" : `${new Intl.NumberFormat("sr-Latn-RS").format(Math.round(n))}${suffix}`;

export interface OfferProperty extends PropertyRow {
  imageData: string | null;
}

/** Client copy: drop agency listing codes such as "ID#4006" that let a client look the listing up. */
const clientTitle = (t: string | null) => (t ?? "").replace(/\s*ID\s*#\s*\S+/gi, "").trim();

const DESC_LIMIT = 330;

/** Listing description for the client copy: no links, contacts or listing codes, cut at a word with "...". */
export function clientDescription(text: string | null, limit = DESC_LIMIT) {
  const clean = (text ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/\S+@\S+\.\S+/g, "")
    .replace(/(?:\+|00)381[\d\s/-]{7,14}\d|\b0\d{1,2}[\s/-]?\d{3}[\s/-]?\d{3,4}\b/g, "")
    .replace(/\s*(?:agencijski\s+|šifra\s+)?ID\s*[#:]\s*\S+/gi, "")
    .replace(/^[\s,.;:–-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.7 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?–-]+$/, "")}...`;
}

export function OfferDocument({
  clientName,
  agentEmail,
  criteria,
  properties,
  forClient = false,
  hidePhotos = false,
}: {
  clientName: string;
  agentEmail: string;
  criteria: Criteria;
  properties: OfferProperty[];
  /** Client copy: no links to the original listings and no portal names. */
  forClient?: boolean;
  /** Client copy only: show the listing description where the photo would be. */
  hidePhotos?: boolean;
}) {
  const date = new Date().toLocaleDateString("sr-Latn-RS", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const chips = [
    TRANSACTION_LABEL[criteria.transaction],
    PROPERTY_TYPE_LABEL[criteria.propertyType],
    criteria.city,
    ...criteria.neighborhoods,
    criteria.maxPrice ? `do ${fmt(criteria.maxPrice, " €")}` : null,
    criteria.minArea || criteria.maxArea
      ? `${criteria.minArea ?? 0}–${criteria.maxArea ?? "∞"} m²`
      : null,
    criteria.minRooms ? `${criteria.minRooms}+ sobe` : null,
    ...criteria.keywords,
  ].filter(Boolean) as string[];

  return (
    <Document title={`Ponuda nekretnina – ${clientName}`} author="KW Serbia">
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={LOGO} style={s.logo} />
          <View>
            <Text style={s.bandTitle}>Ponuda nekretnina</Text>
            <Text style={s.bandRight}>{date}</Text>
          </View>
        </View>

        <View style={s.body}>
          <View>
            <Text style={s.h1}>Izdvojene nekretnine za Vas</Text>
            <Text style={s.sub}>
              Pažljivo odabrano {properties.length}{" "}
              {properties.length === 1 ? "nekretnina" : "nekretnina"} prema Vašim zahtevima.
            </Text>
            <View style={s.clientBox}>
              <Text style={s.label}>Pripremljeno za</Text>
              <Text style={s.clientName}>{clientName}</Text>
              <Text style={s.label}>Kriterijumi</Text>
              <View style={s.chips}>
                {chips.map((c, i) => (
                  <Text key={i} style={s.chip}>
                    {c}
                  </Text>
                ))}
              </View>
            </View>
          </View>

          {properties.map((p, i) => (
            <View key={p.id} style={s.card} wrap={false}>
              {hidePhotos ? (
                <View style={s.desc}>
                  <Text style={s.descLabel}>Opis</Text>
                  <Text style={s.descText}>{clientDescription(p.description) || "Opis nije dostupan."}</Text>
                </View>
              ) : p.imageData ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={p.imageData} style={s.img} />
              ) : (
                <View style={s.noImg}>
                  <Text>Bez fotografije</Text>
                </View>
              )}
              <View style={s.info}>
                <View>
                  <Text style={s.idx}>NEKRETNINA {i + 1}</Text>
                  <Text style={s.title}>{forClient ? clientTitle(p.title) : p.title}</Text>
                  {p.location ? <Text style={s.loc}>{p.location}</Text> : null}
                  <Text style={s.price}>
                    {fmt(p.price, ` ${p.currency === "EUR" || !p.currency ? "€" : p.currency}`)}
                    {criteria.transaction === "rent" ? " / mes." : ""}
                  </Text>
                  <View style={s.stats}>
                    <View style={s.stat}>
                      <Text style={s.statVal}>{fmt(p.area_m2, " m²")}</Text>
                      <Text style={s.statLbl}>Površina</Text>
                    </View>
                    <View style={s.stat}>
                      <Text style={s.statVal}>{p.rooms ?? "—"}</Text>
                      <Text style={s.statLbl}>Sobe</Text>
                    </View>
                    <View style={s.stat}>
                      <Text style={s.statVal}>
                        {p.price && p.area_m2 ? fmt(p.price / p.area_m2, " €") : "—"}
                      </Text>
                      <Text style={s.statLbl}>Cena po m²</Text>
                    </View>
                  </View>
                </View>
                {forClient ? null : (
                  <View style={s.foot}>
                    <Text style={s.source}>Izvor: {portalInfo(p.portal).label}</Text>
                    {p.url ? (
                      <Link src={p.url} style={s.link}>
                        Pogledaj oglas
                      </Link>
                    ) : null}
                  </View>
                )}
              </View>
            </View>
          ))}
        </View>

        <View style={s.footer} fixed>
          <Text>Keller Williams Serbia · Cvetković-Roškov · Vaš agent: {agentEmail}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
