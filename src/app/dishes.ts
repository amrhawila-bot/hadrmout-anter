import { DISH } from "./dish-images";
import { PIECE } from "./piece-images";

// Every menu item has its own picture matching its name, quantity and
// components: a quarter chicken is one quarter piece (grilled with char
// marks, mandi golden), portion sizes grow visually, mixes show their
// actual components, and no two different items share one image.
// Admin-uploaded photos always override, and an admin-chosen specific
// illustration kind wins over the name rules.
const SPECIFIC_KINDS = new Set([
  "fakhara", "tagine-okra", "tagine-potato", "tagine-freekeh", "kawarea",
  "tamees", "malouh", "soup-orzo", "soup-antar", "molokhia", "feast-tray",
  "quarter-leg", "chicken-half", "chicken-whole", "kofta-kilo", "tarb-kilo",
]);

type ItemLike = { name: string; imageKind: string; imageUrl: string | null; categoryId: number };
type CatLike = { id: number; slug: string };

const has = (name: string, ...words: string[]) => words.some((w) => name.includes(w));

function dishNameFor(name: string, slug: string): string {
  const n = name;
  // Named trays and family offers: each picture shows that tray's own
  // printed components together; no tray borrows another tray's picture.
  if (has(n, "صينية التوفير")) return "tray-tawfeer";
  if (has(n, "ليلة العمر")) return "tray-laylat";
  if (has(n, "الصينية الملكية")) return "tray-royal";
  if (has(n, "عرض التورتة")) return "tray-torta";
  if (has(n, "صينية العريس")) return "tray-arees";
  if (has(n, "صينية الوحوش")) return "tray-wohosh";
  if (has(n, "صينية الحبايب")) return "tray-habayeb";
  if (has(n, "6 أفراد")) return "family-6";
  if (has(n, "8 أفراد")) return "family-8";
  // Chicken combos show the quarter piece AND its side together.
  if (has(n, "ربع فرخة") && has(n, "بشاميل")) return "quarter-bechamel";
  if (has(n, "ربع فرخة") && has(n, "محشي")) return "quarter-mahshi";
  // Sandwiches and breads as themselves, before their fillings' rules.
  if (has(n, "سندوتش كفتة")) return "sandwich-kofta";
  if (has(n, "سندوتش كبدة")) return "sandwich-liver";
  if (has(n, "حواوشي")) return "hawawshi";
  if (has(n, "تميس بالسمن")) return "tamees-ghee";
  if (has(n, "تميس بسكوت")) return "tamees-biscuit";
  // The Turkish fakhara is a deep clay jar (zal'a), never a flat tray.
  if (has(n, "فخارة")) return "fakhara";
  // Moza family: fatta versions show the whole shank ON the fatta rice,
  // kandouz is boneless slices, lawha is the shoulder blade piece.
  if (has(n, "موزة بالفتة")) return "moza-fatta";
  if (has(n, "كندوز")) return "kandouz-fatta";
  if (has(n, "لوحة ضاني")) return "lawha-rice";
  if (has(n, "فتة موزة")) return "fatta-moza-grill";
  if (has(n, "أوزي")) return "ouzi";
  if (has(n, "موزة") && has(n, "زبيب")) return "shank-rice";
  if (has(n, "موزة")) return "moza-rice-grill";
  // Tagines and clay pots (they may mention pigeon/kawarea/steak inside).
  if (has(n, "طاجن فريك بالحمام")) return "tagine-freekeh";
  if (has(n, "طاجن فريك")) return "tagine-freekeh-meat";
  if (has(n, "طاجن بامية")) return "tagine-okra";
  if (has(n, "طاجن بطاطس")) return "tagine-potato";
  if (has(n, "طاجن خضار")) return "tagine-veg";
  if (has(n, "طاجن بصل")) return "tagine-onion";
  if (has(n, "طاجن كوارع")) return "kawarea";
  if (has(n, "طاجن عكاوي")) return "tagine-akawi";
  if (has(n, "ديناميت")) return "dynamite";
  if (has(n, "ورق عنب بالكوارع")) return "vine-kawarea";
  if (has(n, "ورق عنب بالعكاوي")) return "vine-akawi";
  if (has(n, "ورق عنب بالاستيك")) return "vine-steak";
  if (has(n, "ورق كرنب")) return "cabbage-steak";
  if (has(n, "أرز معمر")) return "rice-moammar";
  // Feasts: sheep is not goat, turkey/duck show their free kofta gift.
  if (has(n, "خروف")) return "sheep-whole";
  if (has(n, "ديك رومي")) return "turkey-kofta";
  if (has(n, "بطة")) return "duck-kofta";
  if (has(n, "جوز حمام")) return "pigeon-pair";
  if (has(n, "حمام")) return "pigeon-one";
  // Mixes: chicken portion + the actual grilled components, by quantity.
  if (slug === "mixes" || (has(n, "فرخة") && has(n, "كفتة", "طرب", "قطعة لحم"))) {
    const half = has(n, "نصف فرخة");
    if (has(n, "قطعة لحم")) return half ? "mix-h-meat" : "mix-q-meat";
    if (has(n, "طرب")) {
      if (has(n, "ربع طرب")) return half ? "mix-h-tarb4" : "mix-q-tarb4";
      return half ? "mix-h-tarb2" : "mix-q-tarb";
    }
    if (has(n, "ربع كفتة")) return half ? "mix-h-kofta4" : "mix-q-kofta4";
    return half ? "mix-h-kofta2" : "mix-q-kofta2";
  }
  // Chicken by portion and cooking style.
  if (has(n, "فرخة مشوية + العيش", "فرخة كاملة")) return "chicken-whole";
  if (has(n, "نصف فرخة شيش")) return "chicken-half-shish";
  if (has(n, "ربع فرخة شيش")) return "chicken-quarter-shish";
  if (has(n, "نصف فرخة كبسة")) return "chicken-half-kabsa";
  if (has(n, "ربع فرخة كبسة")) return "chicken-quarter-kabsa";
  if (has(n, "نصف فرخة")) return "chicken-half";
  if (has(n, "ربع فرخة") && has(n, "العيش")) return "chicken-quarter-bread";
  if (has(n, "ربع فرخة")) return "quarter-leg";
  // Grills: every cut and every quantity its own picture.
  if (has(n, "مشكل كباب")) return has(n, "نصف") ? "mixgrill-half" : "mixgrill-quarter";
  if (has(n, "فلتو")) return has(n, "نصف") ? "filet-half" : "filet-quarter";
  if (has(n, "استيك")) return has(n, "نصف") ? "steak-half" : "steak-quarter";
  if (has(n, "شيش طاووق")) return has(n, "نصف") ? "shish-tawook-half" : "shish-tawook-quarter";
  if (has(n, "ورقة سجق")) return "warqa-sausage";
  if (has(n, "سجق")) return has(n, "نصف") ? "sausage-half" : "sausage-quarter";
  if (has(n, "كفتة ضاني")) return has(n, "نصف") ? "kofta-dani-half" : "kofta-dani-quarter";
  if (has(n, "كيلو كفتة") && has(n, "العيش")) return "kofta-kilo-bread";
  if (has(n, "كيلو كفتة")) return "kofta-kilo";
  if (has(n, "نصف كفتة", "نصف كيلو كفتة")) return "kofta-half";
  if (has(n, "ربع كفتة")) return "kofta-quarter";
  if (has(n, "ثمن كفتة")) return "kofta-8th";
  if (has(n, "كباب")) return has(n, "نصف") ? "kebab-half" : "kebab-quarter";
  if (has(n, "ريش")) return has(n, "ثلث") ? "ribs-third" : "ribs-half";
  if (has(n, "نيفه")) return has(n, "نصف") ? "naifa-half" : "naifa-quarter";
  if (has(n, "كيلو طرب") && has(n, "العيش")) return "tarb-kilo-bread";
  if (has(n, "كيلو طرب")) return "tarb-kilo";
  if (has(n, "نصف طرب")) return "tarb-half";
  if (has(n, "ربع طرب")) return "tarb-quarter";
  if (has(n, "ثمن طرب")) return "tarb-8th";
  // Pan and foil parcels.
  if (has(n, "ورقة لحمة")) return "warqa-meat";
  if (has(n, "ورقة كبدة")) return "warqa-liver";
  if (has(n, "مخاصي")) return "makhasi-pan";
  if (has(n, "كبدة")) return "liver-pan";
  // Goat: Hadrami (meats) and mandi (feasts) are different printed items
  // with different prices, so each gets its own trays by portion.
  if (has(n, "حضرمي")) {
    if (has(n, "ثمن")) return "hadrami-8th";
    if (has(n, "ربع")) return "hadrami-quarter";
    if (has(n, "نصف")) return "hadrami-half";
    return "hadrami-whole";
  }
  if (has(n, "تيس")) {
    // Same printed name in اللحوم and العزائم: different trays so the two
    // listings never show one identical picture.
    if (has(n, "ثمن")) return slug === "meats" ? "hadrami-8th" : "goat-8th";
    if (has(n, "ربع")) return "goat-quarter";
    if (has(n, "نصف")) return "goat-half";
    return "goat-whole";
  }
  if (has(n, "نفر لحم اسبيشيل")) return "nafar-special";
  if (has(n, "نفر لحم سوبر")) return "meat-mandi";
  if (has(n, "نفر لحم")) return "nafar-meat";
  // Kitchen sides, each in its own vessel.
  if (has(n, "شوربة لسان")) return "soup-orzo";
  if (has(n, "شوربة")) return "soup-antar";
  if (has(n, "خضار مشكل")) return "veg-side";
  if (has(n, "ملوخية")) return "molokhia";
  if (has(n, "سمبوسك")) return "sambosa";
  if (has(n, "كيلو ممبار")) return "mombar-kilo";
  if (has(n, "ممبار")) return "mombar";
  if (has(n, "فتة سادة")) return "fatta-plain";
  if (has(n, "كيلو ورق عنب")) return "vine-kilo";
  if (has(n, "كيلو محشي")) return "mahshi-kilo";
  if (has(n, "طبق محشي")) return "mahshi-plate";
  if (has(n, "محشي", "ورق عنب")) return "mahshi";
  if (has(n, "بشاميل")) return "bechamel";
  if (has(n, "أرز بسمتي")) return "rice-bowl";
  if (has(n, "أرز مصري")) return "rice-masri";
  if (has(n, "ملوح")) return "malouh";
  if (has(n, "تميس", "عيش")) return "tamees";
  if (has(n, "مكسرات")) return "nuts-bowl";
  const bySlug: Record<string, string> = {
    chicken: "quarter-leg", grills: "kofta", meats: "nafar-meat",
    moza: "shank-rice", tagines: "tagine-okra", pan: "liver-pan",
    kitchen: "rice-bowl", feasts: "goat-whole", mixes: "mix-q-kofta2",
    trays: "feast-tray", family: "family-6",
  };
  return bySlug[slug] ?? "feast-tray";
}

export function itemDish(
  item: ItemLike,
  categories: CatLike[],
  items: ItemLike[],
): string {
  if (item.imageUrl) return item.imageUrl;
  if (SPECIFIC_KINDS.has(item.imageKind) && DISH[item.imageKind]) return DISH[item.imageKind]!;
  const slug = categories.find((c) => c.id === item.categoryId)?.slug ?? "";
  void items;
  return DISH[dishNameFor(item.name, slug)] ?? DISH["feast-tray"]!;
}

// Grilled vs mandi for the chicken portions sold both ways: grilled shows
// charcoal marks, mandi shows the golden spiced skin.
export function chickenVariants(item: ItemLike): { grilled: string; mandi: string } | null {
  if (item.imageUrl) return null;
  if (item.name.includes("ربع فرخة (مشوي أو مندي)")) {
    return { grilled: DISH["quarter-leg"]!, mandi: DISH["quarter-mandi"]! };
  }
  if (item.name.startsWith("نصف فرخة + الأرز")) {
    return { grilled: DISH["half-grilled"]!, mandi: DISH["half-mandi"]! };
  }
  return null;
}

// Tray-builder stage: the rice base tray and each component's own picture,
// so the customer watches the tray being built piece by piece.
export function trayBaseImg(name: string): string {
  if (name.includes("فتة")) return DISH["base-fatta"]!;
  if (name.includes("مصري")) return DISH["base-masri"]!;
  return DISH["base-basmati"]!;
}

export function trayComponentImg(name: string): string {
  const rules: [string, string][] = [
    ["ربع فرخة", "quarter-leg"], ["كفتة", "kofta-8th"], ["طرب", "tarb-8th"],
    ["حمام", "pigeon-one"], ["ممبار", "mombar"], ["سمبوسك", "sambosa"],
    ["ورق عنب", "mahshi"], ["ملوخية", "molokhia"], ["شوربة", "soup-antar"],
    ["تميس", "tamees"], ["مكسرات", "nuts-bowl"], ["محشي", "mahshi-plate"],
    ["بشاميل", "bechamel"], ["كباب", "kebab-quarter"], ["ريش", "ribs-third"],
    ["سجق", "sausage-quarter"], ["شيش", "shish-tawook-quarter"],
    ["موزة", "moza-rice-grill"], ["لحم", "nafar-meat"], ["فرخة", "chicken-half"],
  ];
  for (const [word, img] of rules) if (name.includes(word)) return DISH[img]!;
  return DISH["feast-tray"]!;
}

// Tray-builder stage pieces: the food itself only — no plate, bowl, clay pot
// or rice bed — so a chosen component lands directly on the tray's rice.
// A composite menu item expands into its actual component pieces (a mix is
// the chicken piece plus the kofta/tarb/meat pieces, a named tray is its
// printed components), never a small whole dish sitting on the tray.
const piece = (name: string) => PIECE[name] ?? PIECE["mixed-grill"]!;

// Portion counts the owner specified: ثمن الكفتة = سيخ واحد (ربع = 2،
// نصف = 4، كيلو = 8)، ثمن الطرب = قطعتين (ربع = 4، نصف = 8، كيلو = 16)،
// ربع الممبار = 4 قطع (كيلو = 16). Every picture and every piece laid on
// the builder tray follows these numbers.
export function portionCount(name: string): number {
  const n = name;
  if (has(n, "سندوتش")) return 1;
  if (has(n, "كفتة")) {
    if (has(n, "كيلو")) return has(n, "نصف كيلو", "نصف كفتة") ? 4 : 8;
    if (has(n, "نصف")) return 4;
    if (has(n, "ربع")) return 2;
    return 1; // ثمن كفتة = سيخ واحد
  }
  if (has(n, "طرب")) {
    if (has(n, "كيلو")) return 16;
    if (has(n, "نصف")) return 8;
    if (has(n, "ربع")) return 4;
    return 2; // ثمن طرب = قطعتين
  }
  if (has(n, "ممبار")) {
    if (has(n, "كيلو")) return 16;
    return 4; // ربع / طلب ممبار = 4 قطع
  }
  return 1;
}

// How many visible pieces one builder addition lays on the tray.
export function trayComponentCount(name: string): number {
  return portionCount(name);
}

const repeat = (img: string, n: number) => Array.from({ length: n }, () => img);

export function trayPieceImg(name: string): string {
  const n = name;
  // The fakhara is served in its deep clay pot, also on the builder tray.
  if (has(n, "فخارة")) return DISH["fakhara"]!;
  if (has(n, "سندوتش كفتة")) return piece("sandwich-kofta");
  if (has(n, "سندوتش كبدة")) return piece("sandwich-liver");
  if (has(n, "حواوشي")) return piece("hawawshi");
  if (has(n, "ربع فرخة")) return piece(has(n, "مندي") ? "chicken-quarter-mandi" : "chicken-quarter-grilled");
  if (has(n, "نصف فرخة")) return piece(has(n, "مندي") ? "chicken-half-mandi" : "chicken-half-grilled");
  if (has(n, "فرخة")) return piece("chicken-whole");
  if (has(n, "سمبوسك")) return piece("sambosa");
  if (has(n, "كفتة")) return piece("kofta");
  if (has(n, "طرب")) return piece("tarb");
  if (has(n, "حمام")) return piece("pigeon");
  if (has(n, "ممبار")) return piece("mombar");
  if (has(n, "ورق عنب", "ورق كرنب")) return piece("vine");
  if (has(n, "محشي")) return piece("mahshi");
  if (has(n, "ملوخية")) return piece("molokhia");
  if (has(n, "شوربة")) return piece("soup");
  if (has(n, "تميس", "ملوح", "عيش")) return piece("tamees");
  if (has(n, "مكسرات")) return piece("nuts");
  if (has(n, "بشاميل")) return piece("bechamel");
  if (has(n, "فتة")) return piece("fatta");
  if (has(n, "كباب", "فلتو", "استيك")) return piece("kebab");
  if (has(n, "ريش", "نيفه")) return piece("ribs");
  if (has(n, "سجق")) return piece("sausage");
  if (has(n, "شيش")) return piece("shish");
  if (has(n, "موزة", "أوزي", "لوحة")) return piece("moza");
  if (has(n, "كوارع", "عكاوي")) return piece("kawarea");
  if (has(n, "كبدة", "مخاصي")) return piece("liver");
  if (has(n, "خضار", "سلطة")) return piece("veg");
  if (has(n, "أرز", "رز")) return piece("rice");
  if (has(n, "تيس", "خروف")) return piece("goat");
  if (has(n, "لحم", "لحمة")) return piece("meat");
  return piece("mixed-grill");
}

export function itemPieceImgs(
  item: ItemLike,
  categories: CatLike[],
  variant = "",
): string[] {
  const n = item.name;
  const slug = categories.find((c) => c.id === item.categoryId)?.slug ?? "";
  const chickenPiece = () => {
    if (has(n, "نصف فرخة")) {
      return piece(variant === "مندي" || has(n, "مندي", "كبسة") ? "chicken-half-mandi" : "chicken-half-grilled");
    }
    return piece(variant === "مندي" || has(n, "مندي", "كبسة") ? "chicken-quarter-mandi" : "chicken-quarter-grilled");
  };
  // Named trays and family offers: their printed components as pieces.
  if (has(n, "صينية التوفير")) return [piece("goat"), ...repeat(piece("kofta"), 8), piece("chicken-whole")];
  if (has(n, "ليلة العمر")) return [piece("goat"), ...repeat(piece("pigeon"), 4), ...repeat(piece("kofta"), 8), piece("chicken-whole"), piece("chicken-whole"), ...repeat(piece("tarb"), 8)];
  if (has(n, "الصينية الملكية")) return [piece("goat"), ...repeat(piece("kofta"), 8), piece("chicken-whole"), piece("kebab"), piece("ribs"), ...repeat(piece("tarb"), 8), ...repeat(piece("mombar"), 16)];
  if (has(n, "عرض التورتة")) return [piece("goat"), ...repeat(piece("kofta"), 8), ...repeat(piece("pigeon"), 5), ...repeat(piece("tarb"), 16), piece("vine")];
  if (has(n, "صينية العريس")) return [...repeat(piece("pigeon"), 4), piece("meat"), ...repeat(piece("kofta"), 4), piece("duck"), ...repeat(piece("mombar"), 5), piece("vine")];
  if (has(n, "صينية الوحوش")) return [piece("goat"), ...repeat(piece("kofta"), 8), ...repeat(piece("tarb"), 8), piece("chicken-whole"), piece("chicken-whole")];
  if (has(n, "صينية الحبايب")) return [piece("goat"), ...repeat(piece("kofta"), 8), ...repeat(piece("tarb"), 8), piece("sausage"), piece("shish"), piece("chicken-whole")];
  if (has(n, "6 أفراد")) return [piece("meat"), ...repeat(piece("kofta"), 4)];
  if (has(n, "8 أفراد")) return [piece("meat"), ...repeat(piece("kofta"), 8)];
  // Mixes and chicken combos: the chicken piece plus its companion pieces.
  if (slug === "mixes" || (has(n, "فرخة") && has(n, "كفتة", "طرب", "قطعة لحم"))) {
    if (has(n, "قطعة لحم")) return [chickenPiece(), piece("meat"), piece("meat")];
    const extra = has(n, "طرب") ? piece("tarb") : piece("kofta");
    return [chickenPiece(), ...repeat(extra, portionCount(n))];
  }
  // Fakhara in its clay pot; tagines in their clay tagine — also here.
  if (has(n, "فخارة")) return [DISH["fakhara"]!];
  if (slug === "tagines" || has(n, "طاجن")) return [itemDish(item, categories, [])];
  if (has(n, "ربع فرخة") && has(n, "بشاميل")) return [chickenPiece(), piece("bechamel")];
  if (has(n, "ربع فرخة") && has(n, "محشي")) return [chickenPiece(), piece("mahshi")];
  if (has(n, "سندوتش كفتة")) return [piece("sandwich-kofta")];
  if (has(n, "سندوتش كبدة")) return [piece("sandwich-liver")];
  if (has(n, "حواوشي")) return [piece("hawawshi")];
  // Dishes served «+ العيش» lay the bread itself on the tray too.
  if (has(n, "العيش")) {
    if (has(n, "كفتة")) return [...repeat(piece("kofta"), portionCount(n)), piece("tamees")];
    if (has(n, "طرب")) return [...repeat(piece("tarb"), portionCount(n)), piece("tamees")];
    if (has(n, "ربع فرخة")) return [chickenPiece(), piece("tamees")];
    if (has(n, "فرخة")) return [piece("chicken-whole"), piece("tamees")];
    return [trayPieceImg(n), piece("tamees")];
  }
  if (has(n, "ديك رومي")) return has(n, "كفتة") ? [piece("turkey"), ...repeat(piece("kofta"), 8)] : [piece("turkey")];
  if (has(n, "بطة")) return has(n, "كفتة") ? [piece("duck"), ...repeat(piece("kofta"), 4)] : [piece("duck")];
  if (has(n, "جوز حمام")) return [piece("pigeon"), piece("pigeon")];
  if (has(n, "حمام") && !has(n, "طاجن")) return [piece("pigeon")];
  if (has(n, "فرخة مشوية + العيش", "فرخة كاملة")) return [piece("chicken-whole")];
  if (has(n, "شيش") && has(n, "فرخة")) return [piece("shish")];
  if (has(n, "فرخة")) return [chickenPiece()];
  if (has(n, "فخارة", "موزة", "أوزي", "لوحة", "كندوز")) {
    return has(n, "فتة") ? [piece("moza"), piece("fatta")] : [piece("moza")];
  }
  if (has(n, "ورق عنب بالكوارع")) return [piece("vine"), piece("kawarea")];
  if (has(n, "ورق عنب بالعكاوي")) return [piece("vine"), piece("kawarea")];
  if (has(n, "ورق عنب بالاستيك", "ورق كرنب")) return [piece("vine"), piece("kebab")];
  if (has(n, "طاجن فريك بالحمام")) return [piece("pigeon"), piece("stew")];
  if (has(n, "طاجن كوارع", "طاجن عكاوي", "ديناميت")) return [piece("kawarea")];
  if (has(n, "طاجن")) return [piece("stew")];
  if (has(n, "أرز معمر")) return [piece("rice")];
  if (has(n, "مشكل كباب")) return [piece("mixed-grill")];
  if (has(n, "فلتو", "استيك", "كباب")) return [piece("kebab")];
  if (has(n, "شيش طاووق")) return [piece("shish")];
  if (has(n, "ورقة سجق", "سجق")) return [piece("sausage")];
  if (has(n, "كفتة")) return repeat(piece("kofta"), portionCount(n));
  if (has(n, "طرب")) return repeat(piece("tarb"), portionCount(n));
  if (has(n, "ريش", "نيفه")) return [piece("ribs")];
  if (has(n, "ورقة لحمة")) return [piece("meat")];
  if (has(n, "ورقة كبدة", "مخاصي", "كبدة")) return [piece("liver")];
  if (has(n, "تيس", "خروف")) return [piece("goat")];
  if (has(n, "نفر لحم")) return [piece("meat")];
  if (has(n, "شوربة")) return [piece("soup")];
  if (has(n, "خضار")) return [piece("veg")];
  if (has(n, "ملوخية")) return [piece("molokhia")];
  if (has(n, "سمبوسك")) return [piece("sambosa")];
  if (has(n, "ممبار")) return repeat(piece("mombar"), portionCount(n));
  if (has(n, "فتة")) return [piece("fatta")];
  if (has(n, "ورق عنب")) return [piece("vine")];
  if (has(n, "محشي")) return [piece("mahshi")];
  if (has(n, "بشاميل")) return [piece("bechamel")];
  if (has(n, "أرز", "رز")) return [piece("rice")];
  if (has(n, "تميس", "ملوح", "عيش")) return [piece("tamees")];
  if (has(n, "مكسرات")) return [piece("nuts")];
  return [trayPieceImg(n)];
}

// Reverse lookup from a piece picture back to its kind, so the tray
// builder can group every piece of the same kind (all the kofta skewers,
// all the tarb, all the mombar…) into one forma on the tray, wherever
// the piece came from — a tray component or a menu item's components.
const KIND_BY_IMG = new Map<string, string>([
  ...Object.entries(DISH),
  ...Object.entries(PIECE),
].map(([kind, img]) => [img, kind] as [string, string]));

export function trayPieceKind(img: string): string {
  return KIND_BY_IMG.get(img) ?? img;
}

export const feastTrayImg = DISH["feast-tray"]!;
export const sofraDishImg = DISH["goat-half"]!;

// The seven sofra tray pictures: preloaded at high priority the moment
// the page opens, before the menu data arrives, so the trays are never
// empty discs waiting on the network.
export const TRAY_PRELOAD_IMGS: string[] = [
  "tray-tawfeer", "tray-laylat", "tray-royal", "tray-torta",
  "tray-arees", "tray-wohosh", "tray-habayeb",
].map((k) => DISH[k]!).filter(Boolean);

// Every picture preloads in the background after the intro, strictly
// trickling (three at a time, low priority — see App): builder bases,
// family trays and pieces first, then the whole menu, so any category
// or dish the visitor opens is already in cache and appears instantly.
// The trickle never floods the connection or competes with the
// high-priority pictures actually on screen (that flood is what once
// made pictures "disappear" while loading).
export const IDLE_PRELOAD_IMGS: string[] = [
  ...new Set([
    DISH["base-basmati"]!, DISH["base-masri"]!, DISH["base-fatta"]!,
    DISH["family-6"]!, DISH["family-8"]!, DISH["turkey-kofta"]!, DISH["duck-kofta"]!,
    ...Object.values(PIECE),
    ...Object.values(DISH),
  ].filter(Boolean)),
];
