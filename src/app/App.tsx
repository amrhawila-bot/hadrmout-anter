import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";

import { Admin } from "./Admin";
import { Scene3D, type SceneItem, type VesselKind } from "./Scene3D";
import { itemDish, chickenVariants, trayBaseImg, itemPieceImgs, trayPieceImg, trayComponentCount, trayPieceKind, TRAY_PRELOAD_IMGS, IDLE_PRELOAD_IMGS } from "./dishes";

setFailureNoticeText((_error, message) => `حصلت مشكلة: ${message}`);

type Menu = ApiResponse<typeof api, "getMenu">;
type Item = Menu["items"][number];
type Category = Menu["categories"][number];

const fmt = (n: number) => `${n.toLocaleString("ar-EG-u-nu-latn")} ج.م`;
const num = (n: number) => n.toLocaleString("ar-EG-u-nu-latn");
const minPrice = (i: Item) => Math.min(...i.sizes.map((s) => s.price));
// High-priority picture prefetch, deduped: touching a category or a
// dish starts its pictures downloading before the tap even lands.
const prefetchedImgs = new Set<string>();
function prefetchImg(src: string) {
  if (!src || prefetchedImgs.has(src)) return;
  prefetchedImgs.add(src);
  const img = new Image();
  img.fetchPriority = "high";
  img.decoding = "async";
  img.src = src;
  // Decode now, not on tap, so the tray paints the instant it opens.
  img.decode().catch(() => {});
}
// Critical pictures (the seven trays + everything on the opening sofra)
// are tracked to decode, so the carpet-roll intro can show the real
// loading progress and only finish once every opening dish is ready to
// paint — when the roll ends, the items are already down, no loading.
const trackedImgs = new Map<string, Promise<void>>();
function trackImg(src: string): Promise<void> {
  const existing = trackedImgs.get(src);
  if (existing) return existing;
  prefetchedImgs.add(src);
  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.fetchPriority = "high";
    img.decoding = "async";
    img.onload = () => { img.decode().catch(() => {}).finally(() => resolve()); };
    img.onerror = () => resolve();
    img.src = src;
  });
  trackedImgs.set(src, promise);
  return promise;
}
// Rice-tray bases are named with their price («صينية رز بـ250 جنيه»); the
// price is shown beside the name anyway, so display the name without it.
const baseLabel = (name: string) => name.replace(/\s*بـ?\s*\d+\s*جنيه\s*$/, "").trim() || name;

const SHORT_LABEL: Record<string, string> = {
  mixes: "ميكسات عنتر", trays: "صواني عنتر", family: "عروض العائلات", chicken: "الدجاج",
  feasts: "العزائم", meats: "اللحوم", moza: "الموزة", tagines: "الطواجن",
  pan: "الطاسة والجريل", grills: "المشويات", kitchen: "المطبخ",
};

// «التسويات» and «الركن اليمني» were deleted by the owner. They are filtered
// on the server and again here by slug and by name, so they cannot appear in
// the category strip, scene, search, tray builder or admin in any state.
function isDeletedCategory(cat: Category): boolean {
  const slug = cat.slug.trim().toLowerCase();
  const name = cat.name.replace(/\s+/g, " ").trim();
  return slug.includes("taswiyat") || slug.includes("tasweya") || slug.includes("taswiat")
    || slug.includes("yemeni") || slug.includes("yemen")
    || name.includes("التسويات") || name.includes("الركن اليمني") || name === "اليمني";
}

// The main scene is the full sofra from the reference video: the red
// carpet fills the screen, one huge tray in the centre, the other big
// trays/feasts around it, and rows of small kitchen bowls along the
// edges. Everything else is reached from the category strip and search.
function sceneSofra(data: Menu): { item: Item; size: "center" | "main" | "small" }[] {
  const byName = (name: string) => data.items.find((i) => i.name === name);
  const inCat = (slug: string, idx: number) => {
    const cat = data.categories.find((c) => c.slug === slug);
    return cat ? data.items.filter((i) => i.categoryId === cat.id)[idx] : undefined;
  };
  const center = byName("الصينية الملكية") ?? inCat("trays", 0);
  const mains = [
    byName("صينية التوفير"), byName("صينية ليلة العمر"), byName("عرض التورتة"),
    byName("صينية الحبايب"), byName("صينية العريس"), byName("صينية الوحوش"),
    inCat("family", 1), data.items.find((i) => i.name.startsWith("ديك رومي")),
  ];
  const smallNames = [
    "شوربة عنتر", "ملوخية سادة", "سمبوسك 4 قطع", "طبق ورق عنب",
    "طبق محشي مشكل", "مكرونة بشاميل", "فتة سادة", "شوربة لسان عصفور",
    "خضار مشكل", "أرز بسمتي", "أرز مصري", "طلب ممبار",
  ];
  const small = smallNames.map(byName);
  const out: { item: Item; size: "center" | "main" | "small" }[] = [];
  const used = new Set<number>();
  const push = (item: Item | undefined, size: "center" | "main" | "small") => {
    if (item && !used.has(item.id)) { used.add(item.id); out.push({ item, size }); }
  };
  push(center, "center");
  mains.forEach((i) => push(i, "main"));
  small.forEach((i) => push(i, "small"));
  // top up from the trays/kitchen if the owner renamed things in admin
  for (const i of data.items) {
    if (out.length >= 21) break;
    push(i, out.length < 9 ? "main" : "small");
  }
  return out.slice(0, 21);
}

type TrayExtra = { itemId: number; sizeIndex: number; qty: number; chest: boolean; variant: string };
type TrayCustom = TrayExtra & { key: string; title: string; detail: string; unitPrice: number };

export function App() {
  const menu = useQuery({ queryKey: ["menu"], queryFn: () => api.getMenu({}) });
  const [view, setView] = useState<"scene" | "admin">("scene");
  // Opening: the 3D carpet roll unrolls, then the trays fly in (Scene3D).
  const [phase, setPhase] = useState<"intro" | "done">("intro");
  const [skipSignal, setSkipSignal] = useState(0);
  const [detailImg, setDetailImg] = useState<string | null>(null);
  const [webglOk, setWebglOk] = useState(true);
  const [activeCatId, setActiveCatId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [trayBaseId, setTrayBaseId] = useState<number | null>(null);
  const [trayCounts, setTrayCounts] = useState<Record<number, number>>({});
  const [trayCustom, setTrayCustom] = useState<TrayCustom[]>([]);
  const [toast, setToast] = useState("");
  const [topQuery, setTopQuery] = useState("");
  const [criticalTotal, setCriticalTotal] = useState(0);
  const [criticalDone, setCriticalDone] = useState(0);
  const [forceReady, setForceReady] = useState(false);
  const [introGone, setIntroGone] = useState(false);
  const criticalSeen = useRef(new Set<string>());
  const trackCritical = (srcs: string[]) => {
    const fresh = srcs.filter((s) => s && !criticalSeen.current.has(s));
    if (fresh.length === 0) return;
    fresh.forEach((s) => criticalSeen.current.add(s));
    setCriticalTotal((t) => t + fresh.length);
    fresh.forEach((s) => { void trackImg(s).then(() => setCriticalDone((d) => d + 1)); });
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const builderRef = useRef<HTMLElement>(null);
  const reduced = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  // The seven tray pictures download immediately at high priority, in
  // parallel with the menu request. After that the connection stays
  // clear for whatever the visitor actually opens: a category's
  // pictures prefetch at high priority the moment its button is
  // touched, and every remaining picture trickles in behind them at
  // idle (three at a time, low priority) so categories open from cache.
  // (Flooding the connection with all ~180 pictures at once is what
  // made on-screen pictures wait and "disappear" while loading.)
  useEffect(() => {
    trackCritical(TRAY_PRELOAD_IMGS);
    // Safety: never trap the visitor behind the roll if a picture hangs.
    const safety = window.setTimeout(() => setForceReady(true), 7000);
    return () => window.clearTimeout(safety);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (phase !== "done") return;
    const conn = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (conn?.saveData || /2g/.test(conn?.effectiveType ?? "")) return;
    let cancelled = false;
    const queue = IDLE_PRELOAD_IMGS.filter((src) => !prefetchedImgs.has(src));
    const start = () => {
      let next = 0;
      const pump = () => {
        if (cancelled || next >= queue.length) return;
        const src = queue[next++];
        if (!src) return;
        prefetchedImgs.add(src);
        const img = new Image();
        img.fetchPriority = "low";
        img.decoding = "async";
        img.onload = img.onerror = () => pump();
        img.src = src;
      };
      for (let i = 0; i < 3; i++) pump();
    };
    // Start right away (low priority, six at a time): waiting for idle
    // meant a fast tap into a category could still catch its pictures
    // downloading. High-priority on-screen pictures always win the
    // connection over this background queue.
    start();
    return () => { cancelled = true; };
  }, [phase]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const data = useMemo<Menu | undefined>(() => {
    if (!menu.data) return undefined;
    const categories = menu.data.categories.filter((c) => !isDeletedCategory(c));
    const visibleIds = new Set(categories.map((c) => c.id));
    return {
      ...menu.data,
      categories,
      items: menu.data.items.filter((i) => visibleIds.has(i.categoryId)),
    };
  }, [menu.data]);

  useEffect(() => {
    if (!data) return;
    trackCritical(sceneSofra(data).map(({ item }) => itemDish(item, data.categories, data.items)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.items.length]);
  // Loading progress shown by the carpet roll: the menu itself is the
  // first stretch, then every opening picture decoding.
  const assetsReady = Boolean(data)
    && (forceReady || (criticalTotal > 0 && criticalDone >= criticalTotal));
  const loadProgress = !data
    ? (criticalTotal > 0 ? (criticalDone / criticalTotal) * 0.3 : 0)
    : 0.3 + 0.7 * (criticalTotal > 0 ? criticalDone / criticalTotal : 1);
  useEffect(() => {
    if (reduced) { setIntroGone(true); setPhase("done"); }
  }, [reduced]);

  function goFull() {
    setActiveCatId(null); setSelectedId(null); setTopQuery("");
  }
  function goCategory(cat: Category) {
    setPhase("done"); setSkipSignal((n) => n + 1); setActiveCatId(cat.id); setSelectedId(null); setTopQuery("");
    scrollRef.current?.scrollTo({ top: 0 });
  }
  function goItem(item: Item) {
    setPhase("done"); setSkipSignal((n) => n + 1); setDetailImg(null); setActiveCatId(item.categoryId); setSelectedId(item.id); setTopQuery("");
    scrollRef.current?.scrollTo({ top: 0 });
  }
  function prefetchCategory(cat: Category) {
    if (!data) return;
    for (const item of data.items.filter((i) => i.categoryId === cat.id).slice(0, 24)) {
      prefetchImg(itemDish(item, data.categories, data.items));
    }
  }
  function prefetchItemById(id: number) {
    const item = data?.items.find((i) => i.id === id);
    if (!item || !data) return;
    prefetchImg(itemDish(item, data.categories, data.items));
    const variants = chickenVariants(item);
    if (variants) { prefetchImg(variants.grilled); prefetchImg(variants.mandi); }
  }
  const trayBases = data?.trayOptions.filter((t) => t.kind === "base" && t.available) ?? [];
  const trayComps = data?.trayOptions.filter((t) => t.kind === "component" && t.available) ?? [];
  const trayBase = trayBases.find((b) => b.id === trayBaseId) ?? trayBases[0] ?? null;
  const trayTotal = (trayBase?.price ?? 0)
    + trayComps.reduce((sum, c) => sum + c.price * (trayCounts[c.id] ?? 0), 0)
    + trayCustom.reduce((sum, c) => sum + c.unitPrice * c.qty, 0);
  const trayCount = trayComps.reduce((sum, c) => sum + (trayCounts[c.id] ?? 0), 0)
    + trayCustom.reduce((sum, c) => sum + c.qty, 0);
  function addToTray(extra: TrayCustom, scrollToBuilder = false) {
    setTrayCustom((prev) => {
      const found = prev.find((c) => c.key === extra.key);
      if (found) return prev.map((c) => c.key === extra.key ? { ...c, qty: c.qty + extra.qty } : c);
      return [...prev, extra];
    });
    setToast(`اتضاف «${extra.title}» لصنيتك`);
    if (scrollToBuilder) {
      // No side tab: adding from a dish takes the customer down to the
      // «شكّل صنيتك» section to see the piece land on the rice.
      window.setTimeout(() => builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    }
  }
  function addCustomItem(item: Item) {
    const size = item.sizes[0];
    if (!size) return;
    addToTray({
      key: `${item.id}-0-0-`, itemId: item.id, sizeIndex: 0, qty: 1, chest: false, variant: "",
      title: item.name, detail: size.label, unitPrice: size.price,
    });
  }
  if (menu.isPending) {
    // The intro starts immediately: the carpet roll spreads the runner
    // while the menu and pictures load behind it.
    return <div dir="rtl" className="floor-dark relative h-dvh overflow-hidden">
      <IntroRoll progress={loadProgress} ready={false} onDone={() => {}} />
    </div>;
  }
  if (menu.error || !data) {
    return <div dir="rtl" className="floor-dark flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-lg font-bold text-[#fffaf0]">تعذّر تحميل المنيو</p>
      <button type="button" onClick={() => menu.refetch()}
        className="rounded-md bg-[var(--gold)] px-6 py-2 font-extrabold text-[var(--gold-ink)]">حاول تاني</button>
    </div>;
  }
  if (view === "admin" && data.isOwner) {
    return <Admin data={data} onBack={() => setView("scene")} />;
  }

  const activeCat = data.categories.find((c) => c.id === activeCatId) ?? null;
  const selected = data.items.find((i) => i.id === selectedId) ?? null;
  const zoomed = Boolean(activeCat || selected);
  const searchNeedle = topQuery.trim();
  const inCategorySearch = Boolean(activeCat && !selected);
  // Search always lists the matching items WITH their price (inside a
  // category it lists that category's matches), so a searched item is
  // known by name and price before it is even opened.
  const searchResults = searchNeedle
    ? data.items.filter((i) => (!inCategorySearch || i.categoryId === activeCat?.id)
        && (i.name.includes(searchNeedle) || i.description.includes(searchNeedle))).slice(0, 12)
    : [];
  // Only the seven named trays sit on a metal tray; every other dish is
  // served in the vessel that suits it (rice plate, fatta bowl, clay
  // tagine, fakhara pot, iron pan, parchment for sandwiches/breads).
  const vesselFor = (item: Item): VesselKind => {
    const slug = data.categories.find((c) => c.id === item.categoryId)?.slug ?? "";
    const n = item.name;
    // Named/family trays on a shallow iron tray with the food heaped
    // above its rim; ALL poultry (chicken, mixes, pigeon, duck, turkey)
    // and every tagine dish in a clay tagine (طاجن فخار); the fakhara in
    // its deep clay pot; sheep/goat feasts on an iron tray.
    // Named/family trays too: their picture already shows the whole
    // tray with its thin rim — one tray only, never a tray inside a tray.
    if (slug === "trays" || slug === "family") return "plate";
    if (n.includes("فخارة")) return "pot";
    // Goat/sheep feasts and kilo grills: their picture already shows the
    // whole oval tray — no golden disc around it eating the food.
    if (/خروف|تيس|حضرمي/.test(n) || /^كيلو/.test(n.trim())) return "plate";
    if (slug === "tagines" || /طاجن|ورق عنب بال|ورق كرنب|ديناميت|معمر/.test(n)) return "clay";
    if (slug === "chicken" || slug === "mixes" || /فرخة|حمام|بطة|ديك رومي/.test(n)) return "clay";
    if (/سندوتش|حواوشي|تميس|ملوح/.test(n)) return "parchment";
    if (slug === "pan") return n.includes("ورقة") ? "parchment" : "pan";
    if (/شوربة|ملوخية|خضار مشكل|مكسرات|فتة|بشاميل/.test(n)) return "bowl";
    if (/^أرز (بسمتي|مصري)$/.test(n.trim())) return "bowl";
    return "plate";
  };
  const toSceneItem = (item: Item): SceneItem => ({
    id: item.id, name: item.name, price: minPrice(item),
    img: itemDish(item, data.categories, data.items), available: item.available,
    vessel: vesselFor(item),
  });
  const sceneTrayItems = sceneSofra(data).map(({ item, size }) => ({ ...toSceneItem(item), size }));
  // A tray opened from the full sofra keeps the full carpet dimmed behind
  // it; any other dish keeps its category region dimmed behind it.
  const categorySceneItems = activeCat && !(selected && activeCat.slug === "trays")
    ? data.items
        .filter((i) => i.categoryId === activeCat.id)
        .filter((i) => !searchNeedle || selected
          || i.name.includes(searchNeedle) || i.description.includes(searchNeedle))
        .map(toSceneItem)
    : null;

  return (
    <div ref={scrollRef} dir="rtl" lang="ar" className="floor-dark relative h-dvh scroll-pb-28 overflow-x-hidden overflow-y-auto text-[#fffaf0]">
      <SafeAreaTopScrim backgroundColor="transparent" />

      <section aria-label="سفرة حضرموت عنتر"
        className="relative h-dvh shrink-0 overflow-hidden">
      {/* Logo on top, then one big wide search field: inside a
          category it filters that category, elsewhere it searches the menu. */}
      <header className="absolute inset-x-0 top-0 z-40 mx-auto w-full max-w-[1100px] px-3 pt-safe">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 shrink pt-2.5">
            <p className="font-ruqaa text-[15px] leading-6 font-bold whitespace-nowrap text-[var(--gold)] drop-shadow-[0_2px_8px_rgba(0,0,0,.9)] sm:text-[20px]">
              حضرموت عنتر
            </p>
            <p className="-mt-1 text-[9px] font-bold text-[#fff1cf]/90 drop-shadow">أصل المندي في مصر</p>
          </div>
          <div className="flex min-w-0 items-center gap-1 pt-3">
            {zoomed ? (
              <button type="button" onClick={goFull}
                className="min-h-0 rounded-md bg-[#fff6e6] px-3 py-1.5 text-[11.5px] font-black whitespace-nowrap text-[#7d0a16] shadow-lg">
                السفرة كاملة
              </button>
            ) : (
              <button type="button"
                onClick={() => builderRef.current?.scrollIntoView({ behavior: "smooth" })}
                className="min-h-0 rounded-md bg-[var(--gold)] px-3 py-1.5 text-[11.5px] font-black whitespace-nowrap text-[var(--gold-ink)] shadow-lg">
                شكّل صنيتك ↓
              </button>
            )}
            {data.isOwner && !zoomed && (
              <button type="button" onClick={() => setView("admin")}
                className="min-h-0 rounded-full bg-[#1c0708]/55 px-2.5 py-1.5 text-[11px] font-extrabold whitespace-nowrap text-[#fffaf0] shadow-lg backdrop-blur">الإدارة</button>
            )}
          </div>
        </div>
        <div className="relative mt-1">
          <label className="relative block">
            <span className="sr-only">{inCategorySearch && activeCat ? `ابحث في قسم ${activeCat.name}` : "ابحث عن صنف في المنيو"}</span>
            <SearchIcon className="pointer-events-none absolute z-10 top-1/2 right-3.5 h-5 w-5 -translate-y-1/2 text-[var(--accent)]" />
            <input
              value={topQuery}
              onChange={(e) => setTopQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setTopQuery(""); }}
              placeholder={inCategorySearch && activeCat ? `ابحث في ${activeCat.name}…` : "ابحث عن صنف… كفتة أو صينية"}
              className={`h-11 w-full rounded-full border-2 border-[var(--gold)] bg-[#fff6e6]/95 pr-11 text-[15px] font-extrabold text-[#351114] shadow-2xl outline-none placeholder:text-[#8a5a4a] focus:bg-white ${topQuery ? "pl-16" : "pl-4"}`}
            />
          </label>
          {topQuery && (
            <button type="button" onClick={() => setTopQuery("")} aria-label="امسح البحث"
              className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-[#fff6e6] px-3 py-1.5 text-[12px] font-black text-[#7d0a16] shadow">
              امسح
            </button>
          )}
          {searchNeedle && (
            <div className="absolute inset-x-0 top-[48px] z-50 max-h-[52dvh] overflow-y-auto rounded-3xl border border-[var(--gold)]/50 bg-[#1c0708]/97 p-2 shadow-2xl backdrop-blur">
              {searchResults.length === 0 ? (
                <p role="status" className="px-3 py-5 text-center text-[15px] font-extrabold text-[#fff1cf]">
                  مفيش صنف بالاسم ده
                </p>
              ) : (
                <ul>
                  {searchResults.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 border-b border-[#fff6e6]/10 py-1.5 last:border-0">
                      <button type="button" disabled={!item.available} onClick={() => goItem(item)}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 text-right disabled:opacity-50">
                        <img src={itemDish(item, data.categories, data.items)} alt="" loading="lazy" decoding="async" className="h-14 w-14 shrink-0 object-contain" />
                        <span className="min-w-0">
                          <span className="block text-[15px] leading-5 font-extrabold text-balance text-[#fffaf0]">{item.name}</span>
                          <span className="block text-[12px] leading-4 font-bold text-[#fff1cf]/75">
                            {data.categories.find((c) => c.id === item.categoryId)?.name ?? ""}
                          </span>
                          <span className="block text-[14px] font-black text-[#ffd51e]">
                            {item.available ? fmt(minPrice(item)) : "غير متوفر حاليًا"}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </header>

      {/* The sofra is one real 3D scene filling the whole screen like
          the reference: the huge diagonal roll unrolls the carpet, the
          dishes fly in and land around the central tray, category
          selection flies the camera along the carpet, and a tapped dish
          spins up steaming on one side of the screen. */}
      <main className="absolute inset-0 overflow-hidden">
        <Scene3D
          trays={sceneTrayItems}
          categoryItems={categorySceneItems}
          categoryId={activeCatId}
          selected={selected ? toSceneItem(selected) : null}
          detailImg={detailImg}
          reduced={reduced}
          skipSignal={skipSignal}
          externalIntro
          onSelectItem={(id) => {
            const item = data.items.find((i) => i.id === id);
            if (item) goItem(item);
          }}
          onPrefetchItem={prefetchItemById}
          onIntroDone={() => { /* the carpet-roll overlay owns the intro */ }}
          onFallback={() => setWebglOk(false)}
        />
        <div aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_105%_90%_at_50%_45%,transparent_78%,rgba(5,0,2,.16)_100%)]" />
        {!activeCat && !selected && phase === "done" && (
          <p className="pointer-events-none absolute inset-x-0 bottom-[134px] z-[35] px-4 text-center">
            <span className="inline-block rounded-full bg-[#1c0708]/62 px-3.5 py-1 text-[11.5px] font-black text-[#fff1cf] backdrop-blur">
              اسحب لفوق وتحت على السجادة • دوس على الصينية لاسمها ومكوناتها وسعرها
            </span>
          </p>
        )}
        {activeCat && !selected && (
          <div className="pointer-events-none absolute inset-x-0 top-[116px] z-[2] px-4 text-center">
            <h2 className="font-ruqaa text-[25px] leading-8 font-bold text-[#ffd51e] drop-shadow-[0_2px_8px_rgba(0,0,0,.95)]">
              {activeCat.name}
            </h2>
            <p className="text-[11.5px] font-bold text-[#fff1cf] [text-shadow:0_1px_4px_rgba(0,0,0,.95)]">
              دوس على أي طبق عشان تعرف اسمه ومكوناته وسعره
            </p>
            {(activeCat.slug === "chicken" || activeCat.slug === "mixes") && (
              <p className="text-[11px] font-bold text-[#fff1cf] [text-shadow:0_1px_4px_rgba(0,0,0,.95)]">
                يُضاف مع الصدر 5 جنيه
              </p>
            )}
            {searchNeedle && (
              <p role="status" className="mt-0.5 text-[11.5px] font-bold text-[#fff1cf] [text-shadow:0_1px_4px_rgba(0,0,0,.95)]">
                {(categorySceneItems?.length ?? 0) > 0
                  ? `${categorySceneItems?.length} صنف مطابق في ${activeCat.name}`
                  : `مفيش صنف بالاسم ده في ${activeCat.name}`}
              </p>
            )}
            {(categorySceneItems?.length ?? 0) === 0 && (
              <div className="pointer-events-auto mt-10">
                <p className="font-bold text-[#fff1cf]">
                  {searchNeedle ? "جرّب اسم تاني أو امسح البحث" : "لا توجد أصناف في هذا القسم بعد"}
                </p>
                {searchNeedle && (
                  <button type="button" onClick={() => setTopQuery("")}
                    className="mt-3 rounded-full bg-[var(--gold)] px-5 py-2 text-sm font-black text-[var(--gold-ink)] shadow">
                    عرض أطباق القسم كاملة
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {sceneTrayItems.length === 0 && !activeCat && phase === "done" && (
          <p className="absolute inset-x-0 top-1/2 z-[2] px-6 text-center font-bold text-[#fff1cf]">
            لا توجد صواني في قسم الصواني بعد
          </p>
        )}
      {selected && (
        <DishFocus
          key={selected.id}
          item={selected}
          categories={data.categories}
          showImg={!webglOk}
          onVariantImg={setDetailImg}
          imgSrc={itemDish(selected, data.categories, data.items)}
          chestApplies={["chicken", "mixes"].includes(data.categories.find((c) => c.id === selected.categoryId)?.slug ?? "")}
          backLabel={data.categories.find((c) => c.id === selected.categoryId)?.slug === "trays" ? "صواني عنتر" : "أطباق القسم"}
          onClose={goFull}
          onBackToCategory={() => setSelectedId(null)}
          categoryName={data.categories.find((c) => c.id === selected.categoryId)?.name ?? ""}
          onAddToTray={(extra) => { addToTray(extra, true); setSelectedId(null); }}
        />
      )}
      </main>

      {toast && (
        <p role="status" className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[92vw] rounded-md bg-[#1c0708]/85 px-4 py-2 text-center text-sm leading-5 font-bold text-balance text-[var(--gold)]">
          {toast}
        </p>
      )}

      {/* Categories: one small text row directly under the carpet strip */}
      <nav aria-label="أقسام المنيو"
        className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#120202]/92 via-[#120202]/72 to-transparent pb-safe">
        <div data-cat-strip className="no-scrollbar flex items-center gap-0.5 overflow-x-auto px-1.5 pt-3 pb-1.5">
          <div className="flex items-center gap-0.5 pb-1">
            {data.categories.map((cat) => (
              <CatButton key={cat.id} label={SHORT_LABEL[cat.slug] ?? cat.name}
                active={activeCatId === cat.id} onClick={() => goCategory(cat)}
                onPrefetch={() => prefetchCategory(cat)} />
            ))}
          </div>
        </div>
      </nav>

      </section>

      {/* The builder mounts only after the intro trays land, so its
          images never compete with the seven tray pictures on load. */}
      {phase === "done" ? (
      <TrayBuilderSection
        sectionRef={builderRef} data={data}
        bases={trayBases} comps={trayComps} base={trayBase}
        onBase={(id) => setTrayBaseId(id)}
        counts={trayCounts} setCounts={setTrayCounts}
        custom={trayCustom} setCustom={setTrayCustom}
        total={trayTotal} count={trayCount}
        onAddItem={(item) => addCustomItem(item)}
      />
      ) : (
        <div aria-hidden="true" className="carpet-cloth min-h-[70dvh]" />
      )}
      <ContactFooter data={data} />
      {!introGone && (
        <IntroRoll progress={loadProgress} ready={assetsReady}
          onDone={() => { setIntroGone(true); setPhase("done"); }} />
      )}
    </div>
  );
}

// The opening, visible from the first moment: one big carpet roll
// spreads the long narrow runner down the screen while the menu and
// the opening pictures load. The roll's travel IS the loading bar —
// it only finishes (and leaves the screen) once every opening dish
// has decoded, so when the roll ends the items are already down on
// the carpet with no loading left. A minimum travel time keeps the
// unrolling clearly visible even when everything is cached.
let introStartedAt = 0;
let introDisplay = 0; // survives the pending -> main remount, no jump back
function IntroRoll({ progress, ready, onDone }: {
  progress: number; ready: boolean; onDone: () => void;
}) {
  const [display, setDisplay] = useState(introDisplay);
  const [leaving, setLeaving] = useState(false);
  const targetRef = useRef(0);
  targetRef.current = ready ? 1.14 : Math.min(0.94, progress);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    if (!introStartedAt) introStartedAt = performance.now();
    let raf = 0;
    let current = introDisplay;
    let finished = false;
    const tick = () => {
      const elapsed = (performance.now() - introStartedAt) / 1000;
      const timeCap = (elapsed / 1.9) * 1.14;
      const target = Math.min(targetRef.current, timeCap);
      current += (target - current) * 0.14;
      if (Math.abs(target - current) < 0.001) current = target;
      introDisplay = current;
      setDisplay(current);
      if (!finished && targetRef.current > 1 && current > 1.1) {
        finished = true;
        setLeaving(true);
        window.setTimeout(() => onDoneRef.current(), 380);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const p = Math.min(1, Math.max(0, display));
  const percent = Math.round(p * 100);
  return (
    <div role="status" aria-label={`بنفرش السفرة، التحميل ${percent}%`}
      onClick={() => { if (ready) introStartedAt = performance.now() - 2000; }}
      className={`intro-overlay floor-dark fixed inset-0 z-[70] overflow-hidden ${leaving ? "leaving" : ""}`}>
      {/* the runner being spread: long and narrow, heritage bands on
          both sides, revealed behind the roll's seam */}
      <div aria-hidden="true" className="absolute inset-y-0 left-1/2 -translate-x-1/2"
        style={{ width: "min(76vw, 580px)", clipPath: `inset(0 0 ${((1 - p) * 100).toFixed(2)}% 0)` }}>
        <div className="carpet-cloth absolute inset-0"
          style={{ clipPath: "polygon(13% 0, 87% 0, 100% 100%, 0 100%)" }}>
          <div className="band-pattern absolute inset-y-0 left-[4%] w-[22px] -skew-x-[4deg]" />
          <div className="band-pattern absolute inset-y-0 right-[4%] w-[22px] skew-x-[4deg]" />
        </div>
      </div>
      {/* the roll itself, thinning as the cloth leaves it */}
      <div aria-hidden="true" className="intro-roll absolute left-1/2 z-20"
        style={{
          top: `${(display * 100).toFixed(2)}%`,
          width: `min(${(86 - p * 6).toFixed(1)}vw, 640px)`,
          height: `clamp(52px, ${(13 - p * 3.5).toFixed(1)}vw, 96px)`,
          transform: "translate(-50%, -50%)",
        }}>
        <span className="intro-roll-cap absolute top-1/2 -left-2 h-[112%] -translate-y-1/2" />
        <span className="intro-roll-cap absolute top-1/2 -right-2 h-[112%] -translate-y-1/2" />
      </div>
      <div className="absolute inset-x-0 bottom-[3.5dvh] z-30 px-4 text-center">
        <p className="font-ruqaa text-[30px] leading-10 font-bold text-[var(--gold)] drop-shadow-[0_2px_10px_rgba(0,0,0,.95)]">
          حضرموت عنتر
        </p>
        <p className="mx-auto w-fit rounded-full bg-[#1c0708]/72 px-4 py-1 text-[13px] font-black text-[#fff1cf] backdrop-blur">
          بنفرش السفرة… <span dir="ltr">{percent}%</span>
        </p>
      </div>
    </div>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
      strokeLinecap="round" className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8" />
    </svg>
  );
}

function CatButton({ label, active, onClick, onPrefetch }: { label: string; active: boolean; onClick: () => void; onPrefetch?: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Center the active category inside its own strip only — never scroll
    // the page itself, or the scene header slides off the top.
    const btn = ref.current;
    const strip = btn?.closest("[data-cat-strip]") as HTMLElement | null;
    if (!active || !btn || !strip) return;
    const b = btn.getBoundingClientRect();
    const r = strip.getBoundingClientRect();
    strip.scrollBy({ left: b.left - r.left - r.width / 2 + b.width / 2, behavior: "smooth" });
  }, [active]);
  return (
    <button ref={ref} type="button" onClick={onClick} onPointerDown={onPrefetch} onPointerEnter={onPrefetch} aria-pressed={active}
      className={`min-h-[36px] shrink-0 rounded-lg px-3.5 py-2 text-[12.5px] font-black whitespace-nowrap shadow transition-colors ${
        active ? "bg-[var(--gold)] text-[var(--gold-ink)]" : "bg-[#1c0708]/72 text-[#fff6e6] backdrop-blur"}`}>
      {label}
    </button>
  );
}

function DishFocus({ item, categories, imgSrc, showImg, onVariantImg, chestApplies, backLabel, categoryName, onClose, onBackToCategory, onAddToTray }: {
  item: Item; categories: Menu["categories"]; imgSrc: string; showImg: boolean; onVariantImg: (src: string) => void;
  chestApplies: boolean; backLabel: string;
  categoryName: string;
  onClose: () => void; onBackToCategory: () => void;
  onAddToTray: (extra: TrayCustom) => void;
}) {
  const [sizeIndex, setSizeIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [chest, setChest] = useState(false);
  const variants = chickenVariants(item);
  const [variant, setVariant] = useState<"مشوي" | "مندي">("مشوي");
  const shownImg = variants ? (variant === "مشوي" ? variants.grilled : variants.mandi) : imgSrc;
  // The dish itself is the 3D body spinning on the other side of the
  // screen; report the grilled/mandi picture so its surface can swap.
  useEffect(() => { onVariantImg(shownImg); }, [shownImg, onVariantImg]);
  const size = item.sizes[sizeIndex] ?? item.sizes[0];
  const unit = (size?.price ?? 0) + (chest && chestApplies ? 5 : 0);
  return (
    <div className="absolute inset-0 z-30 overflow-y-auto">
      <section role="dialog" aria-label={item.name}
        className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-stretch px-4 pt-[104px] pb-20">
        {/* The tray spins a full turn in the 3D scene as it grows into its
            side of the screen, steaming, while the details open opposite
            it and the rest of the carpet stays dimmed behind. The flat
            picture only appears when WebGL is unavailable. */}
        <div aria-hidden={!showImg} className="pointer-events-none mx-auto h-[40dvh] w-full max-w-[520px] shrink-0">
          {showImg && (
            <span className="relative block">
              <span aria-hidden="true" className="steam-wisp" style={{ left: "34%", animationDelay: "0s" }} />
              <span aria-hidden="true" className="steam-wisp" style={{ left: "46%", animationDelay: ".65s" }} />
              <span aria-hidden="true" className="steam-wisp" style={{ left: "57%", animationDelay: "1.3s" }} />
              <span aria-hidden="true" className="steam-wisp" style={{ left: "68%", animationDelay: "1.95s" }} />
              <img key={shownImg} src={shownImg} alt={item.name} draggable={false}
                className="detail-dish-in dish-cutout h-[38dvh] w-full object-contain" />
            </span>
          )}
        </div>

        {/* Soft dark backdrop: the name/description often cross the
            carpet's heritage band, which ate the text visually. */}
        <div className="detail-in text-right">
          {categoryName && (
            <p className="mb-1 inline-block rounded-full bg-[#1c0708]/72 px-3.5 py-1 text-[12.5px] font-extrabold text-[#fff1cf] backdrop-blur">{categoryName}</p>
          )}
          <h2 className="font-ruqaa pt-0.5 text-[40px] leading-[1.35] font-bold text-balance text-[#ffd51e] drop-shadow-[0_3px_12px_rgba(0,0,0,.95)] sm:text-[52px]">
            {item.name}
          </h2>
          {item.description && (
            <p className="mt-1 text-[14.5px] leading-[1.7] font-bold text-[#fff6e6]/95 [text-shadow:0_1px_6px_rgba(0,0,0,.95)]">
              {item.description}
            </p>
          )}
          <p className="mt-1 text-[58px] leading-none font-black tracking-tight whitespace-nowrap text-[#fffaf0] drop-shadow-[0_3px_12px_rgba(0,0,0,.95)] sm:text-[72px]">
            {num(unit)}<span className="mr-2 text-base font-extrabold text-[#ffd51e] sm:text-xl">ج.م</span>
          </p>

          {variants && (
            <div className="mt-2 flex flex-wrap justify-start gap-1.5" role="group" aria-label="طريقة التسوية">
              {(["مشوي", "مندي"] as const).map((v) => (
                <button key={v} type="button" onClick={() => setVariant(v)} aria-pressed={variant === v}
                  className={`rounded-full px-4 py-1.5 text-[13px] font-black shadow ${
                    variant === v ? "bg-[var(--gold)] text-[var(--gold-ink)]" : "bg-[#1c0708]/55 text-[#fff6e6] backdrop-blur"}`}>
                  {v === "مشوي" ? "مشوي على الفحم" : "مندي"}
                </button>
              ))}
            </div>
          )}
          {item.sizes.length > 1 && (
            <div className="mt-3 flex flex-wrap justify-start gap-1.5" role="group" aria-label="الحجم أو النوع">
              {item.sizes.map((s, i) => (
                <button key={i} type="button" onClick={() => setSizeIndex(i)} aria-pressed={i === sizeIndex}
                  className={`rounded px-3 py-1.5 text-[13px] font-extrabold shadow ${
                    i === sizeIndex ? "bg-[#fff6e6] text-[#7d0a16]" : "bg-[#1c0708]/55 text-[#fff6e6] backdrop-blur"}`}>
                  {s.label || "عادي"} <span className="font-black">{fmt(s.price)}</span>
                </button>
              ))}
            </div>
          )}
          {chestApplies && (
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded bg-[#1c0708]/55 px-3 py-1.5 text-[13px] font-extrabold text-[#fff6e6] backdrop-blur">
              <input type="checkbox" checked={chest} onChange={(e) => setChest(e.target.checked)}
                className="h-[18px] w-[18px] shrink-0 accent-[#ffd51e]" />
              صدر بدل ورك (+5 جنيه)
            </label>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1 self-start rounded bg-[#1c0708]/55 px-1 py-1 backdrop-blur">
              <button type="button" aria-label="قلل الكمية" onClick={() => setQty(Math.max(1, qty - 1))}
                className="flex h-9 w-9 items-center justify-center rounded bg-[#fff6e6]/15 text-lg font-black">−</button>
              <span className="w-8 text-center font-black" aria-label={`الكمية ${qty}`}>{qty}</span>
              <button type="button" aria-label="زود الكمية" onClick={() => setQty(Math.min(99, qty + 1))}
                className="flex h-9 w-9 items-center justify-center rounded bg-[#fff6e6]/15 text-lg font-black">+</button>
            </div>
            {/* Menu display only: the one action is adding the dish to
                «شكّل صنيتك» to see it on the tray and price it. */}
            {!/سندوتش|حواوشي/.test(item.name) ? (
              <button type="button" disabled={!item.available}
                onClick={() => onAddToTray({
                  key: `${item.id}-${sizeIndex}-${chest && chestApplies ? 1 : 0}-${variants ? variant : ""}`,
                  itemId: item.id, sizeIndex, qty, chest: chest && chestApplies,
                  variant: variants ? variant : "",
                  title: item.name,
                  detail: [variants ? variant : "", size?.label, chest && chestApplies ? "صدر (+5)" : ""].filter(Boolean).join(" · "),
                  unitPrice: unit,
                })}
                className="w-full flex-1 rounded bg-[var(--gold)] px-2 py-2.5 text-[15px] leading-6 font-black text-balance text-[var(--gold-ink)] shadow-xl disabled:opacity-40 sm:text-lg">
                {item.available ? `ضيفه لصنيتي · ${fmt(unit * qty)}` : "غير متوفر حاليًا"}
              </button>
            ) : (
              <p className="w-full flex-1 rounded bg-[#1c0708]/55 px-2 py-3 text-center text-[16px] font-black whitespace-nowrap text-[#fff6e6] backdrop-blur sm:text-lg">
                {item.available ? fmt(unit * qty) : "غير متوفر حاليًا"}
              </p>
            )}
          </div>
          {/* One primary action; the rest is a single quiet row, like the
              reference detail — no stack of five buttons over the carpet. */}
          <div className="mt-2.5 flex flex-wrap items-center justify-start gap-1 text-[11.5px] font-extrabold">
            <button type="button" onClick={onBackToCategory}
              className="min-h-0 rounded-full bg-[#1c0708]/45 px-3 py-1.5 text-[#fff6e6] backdrop-blur">
              {backLabel}
            </button>
            <button type="button" onClick={onClose}
              className="min-h-0 rounded-full bg-[#fff6e6] px-3 py-1.5 font-black text-[#7d0a16] shadow">
              السفرة كاملة
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

// «شكّل صنيتك»: a full builder section below the carpet scene. The rice
// tray sits center-stage and every chosen component/dish lands on the rice
// as food pieces only — never a small whole plate on top of the tray —
// with a live itemised price list and a sticky total bar. Component and base
// prices are whatever the owner set in admin.
// Chosen pieces are arranged the way a tray is actually served: every
// kind gathers into its own forma — all the kofta skewers lined up side
// by side in one block, the tarb in theirs, the mombar in theirs —
// never scattered or interleaved across the rice. Each forma is a tight
// block (pieces touching, overlapping only their transparent corners)
// and the formas sit side by side on the tray, biggest first. Pieces
// stay big and clearly visible; they only shrink when the whole load
// no longer fits the tray, and then every forma shrinks together.
const ELONGATED_KINDS = new Set([
  "kofta", "tarb", "mombar", "kebab", "sausage", "shish", "ribs",
  "moza", "meat", "liver", "vine", "mahshi", "sambosa",
]);
// Naturally bigger pieces (a whole chicken, a goat portion) read bigger
// than a single skewer; small bites read a touch smaller.
const KIND_SCALE: Record<string, number> = {
  "chicken-whole": 1.28, goat: 1.25, turkey: 1.28, duck: 1.22,
  "chicken-half-grilled": 1.15, "chicken-half-mandi": 1.15,
  moza: 1.1, meat: 1.08, pigeon: 0.95, sambosa: 0.85, tamees: 0.92,
};

function formaCols(n: number): number {
  if (n <= 3) return n;
  if (n === 4) return 2;
  let cols = Math.ceil(Math.sqrt(n * 1.45));
  // Avoid a forma whose last row holds a single stray piece when a
  // narrower block holds the same rows (9 pieces: 3×3, not 4+4+1).
  while (cols > 1 && Math.ceil(n / (cols - 1)) === Math.ceil(n / cols)
    && Math.ceil(n / cols) * cols - n >= cols - 1) cols--;
  return cols;
}

type TrayPos = { x: number; y: number; w: number };

function trayLayout(kinds: string[], exploded: boolean): TrayPos[] {
  const n = kinds.length;
  if (n === 0) return [];
  // Group piece indices by kind, keeping first-appearance order.
  const groups: { kind: string; indices: number[] }[] = [];
  const byKind = new Map<string, { kind: string; indices: number[] }>();
  kinds.forEach((kind, i) => {
    let g = byKind.get(kind);
    if (!g) { g = { kind, indices: [] }; byKind.set(kind, g); groups.push(g); }
    g.indices.push(i);
  });
  // Biggest forma first so it anchors the tray; ties keep menu order.
  const ordered = groups
    .map((g, order) => ({ ...g, order }))
    .sort((a, b) => b.indices.length - a.indices.length || a.order - b.order);

  // Piece width (% of the stage) starts big and only shrinks until
  // every forma fits inside the tray together.
  let w = n <= 1 ? 38 : n <= 2 ? 34 : n <= 4 ? 31 : n <= 6 ? 29
    : n <= 9 ? 27 : n <= 12 ? 25 : n <= 16 ? 23 : n <= 24 ? 20.5
    : n <= 36 ? 18 : n <= 54 ? 15.5 : 13;
  const maxW = exploded ? 92 : 82;
  const maxH = exploded ? 66 : 58;
  const gap = exploded ? 6 : 3.5;

  type Block = {
    kind: string; indices: number[]; wg: number; dx: number; dy: number;
    cols: number; bw: number; bh: number;
  };
  let shelves: { blocks: Block[]; width: number }[] = [];
  let totalH = 0;
  for (let attempt = 0; attempt < 160; attempt++) {
    const blocks: Block[] = ordered.map((g) => {
      const wg = Math.min(40, w * (KIND_SCALE[g.kind] ?? 1));
      const elongated = ELONGATED_KINDS.has(g.kind);
      // Tight inside the forma: elongated pieces line up touching side
      // by side; bulky pieces (chicken, pigeon, bowls) sit closer than
      // scattered, without hiding each other.
      const dx = wg * (elongated ? 0.5 : 0.74) + (exploded ? 2.5 : 0);
      const dy = wg * (elongated ? 0.43 : 0.64) + (exploded ? 2.5 : 0);
      const cols = formaCols(g.indices.length);
      const rows = Math.ceil(g.indices.length / cols);
      return {
        kind: g.kind, indices: g.indices, wg, dx, dy, cols,
        bw: wg + (cols - 1) * dx, bh: wg * 0.88 + (rows - 1) * dy,
      };
    });
    // Best-fit shelves: each forma joins the row it fits most snugly,
    // so formas pack side by side instead of stranding small ones.
    shelves = [];
    for (const block of blocks) {
      let best: { blocks: Block[]; width: number } | null = null;
      let bestLeft = Infinity;
      for (const shelf of shelves) {
        const width = shelf.width + gap + block.bw;
        if (width <= maxW && maxW - width < bestLeft) {
          best = shelf; bestLeft = maxW - width;
        }
      }
      if (best) { best.blocks.push(block); best.width += gap + block.bw; }
      else shelves.push({ blocks: [block], width: block.bw });
    }
    totalH = shelves.reduce((sum, s) => sum + Math.max(...s.blocks.map((b) => b.bh)), 0)
      + gap * (shelves.length - 1);
    if (totalH <= maxH && shelves.every((s) => s.width <= maxW + 0.01)) break;
    w *= 0.98;
    if (w < 8) break;
  }

  const out: TrayPos[] = Array.from({ length: n }, () => ({ x: 50, y: 50, w }));
  let shelfY = 50 - totalH / 2;
  for (const shelf of shelves) {
    const shelfH = Math.max(...shelf.blocks.map((b) => b.bh));
    let blockX = 50 - shelf.width / 2;
    for (const block of shelf.blocks) {
      const blockY = shelfY + (shelfH - block.bh) / 2;
      block.indices.forEach((layerIndex, i) => {
        const row = Math.floor(i / block.cols);
        const inRow = Math.min(block.cols, block.indices.length - row * block.cols);
        const col = i - row * block.cols;
        // A shorter last row centers under the forma, never strays.
        const rowInset = ((block.cols - inRow) * block.dx) / 2;
        out[layerIndex] = {
          x: blockX + rowInset + block.wg / 2 + col * block.dx,
          y: blockY + block.wg * 0.44 + row * block.dy,
          w: block.wg,
        };
      });
      blockX += block.bw + gap;
    }
    shelfY += shelfH + gap;
  }
  return out;
}

function TrayBuilderSection({ sectionRef, data, bases, comps, base, onBase, counts, setCounts,
  custom, setCustom, total, count, onAddItem }: {
  sectionRef: React.RefObject<HTMLElement | null>; data: Menu;
  bases: Menu["trayOptions"]; comps: Menu["trayOptions"]; base: Menu["trayOptions"][number] | null;
  onBase: (id: number) => void;
  counts: Record<number, number>; setCounts: (c: Record<number, number>) => void;
  custom: TrayCustom[]; setCustom: (c: TrayCustom[]) => void;
  total: number; count: number;
  onAddItem: (item: Item) => void;
}) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"comps" | number>("comps");
  const [exploded, setExploded] = useState(false);
  const [lastAdded, setLastAdded] = useState("");
  const [barVisible, setBarVisible] = useState(false);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setBarVisible(Boolean(entry?.isIntersecting)),
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [sectionRef]);
  const needle = q.trim();
  const chosenComps = comps.filter((c) => (counts[c.id] ?? 0) > 0);
  // Every addition lays its exact pieces on the rice — ثمن كفتة سيخ واحد,
  // ثمن طرب قطعتين, ربع ممبار 4 قطع — and repeating the addition
  // multiplies the visible pieces. A generous visual cap keeps extreme
  // quantities readable; the receipt always shows the true quantity.
  const VISUAL_CAP = 40;
  const layers = [
    ...chosenComps.flatMap((c) => {
      const total = trayComponentCount(c.name) * (counts[c.id] ?? 0);
      const shown = Math.min(total, VISUAL_CAP);
      return Array.from({ length: shown }, (_, i) => ({
        key: `c-${c.id}-${i}`, title: c.name, img: trayPieceImg(c.name),
        badge: i === 0 && total > shown ? total : 0,
      }));
    }),
    ...custom.flatMap((c) => {
      const item = data.items.find((i) => i.id === c.itemId);
      const imgs = item ? itemPieceImgs(item, data.categories, c.variant) : [trayPieceImg(c.title)];
      const all = Array.from({ length: c.qty }, () => imgs).flat();
      const shown = all.slice(0, VISUAL_CAP);
      return shown.map((img, idx) => ({
        key: `i-${c.key}-${idx}`, title: c.title, img,
        badge: idx === 0 && all.length > shown.length ? c.qty : 0,
      }));
    }),
  ];
  const layout = trayLayout(layers.map((l) => trayPieceKind(l.img)), exploded);
  // Sandwiches and hawawshi are not tray components: they never appear
  // in «شكّل صنيتك» — not in the bread section, not in a category tab,
  // not in builder search. The bread section keeps every other menu
  // dish served «+ العيش» (whole/quarter chicken, kilo kofta, kilo
  // tarb, and any other «بالعيش» dish on the menu), at its real menu
  // price, alongside the tray additions at their printed-menu prices.
  const notTrayFood = (name: string) => /سندوتش|حواوشي/.test(name);
  const breadItems = data.items.filter(
    (i) => i.available && i.name.includes("العيش") && !notTrayFood(i.name));
  const shownComps = (needle ? comps.filter((c) => c.name.includes(needle)) : comps)
    .filter((c) => !notTrayFood(c.name));
  const shownItems = (needle
    ? data.items.filter((i) => i.available && i.name.includes(needle))
    : tab === "comps" ? []
    : data.items.filter((i) => i.available && i.categoryId === tab)
  ).filter((i) => !notTrayFood(i.name)).slice(0, 60);
  const customQty = (itemId: number) =>
    custom.filter((c) => c.itemId === itemId).reduce((sum, c) => sum + c.qty, 0);
  function decCustom(itemId: number) {
    const entry = [...custom].reverse().find((c) => c.itemId === itemId);
    if (!entry) return;
    setCustom(entry.qty > 1
      ? custom.map((c) => c.key === entry.key ? { ...c, qty: c.qty - 1 } : c)
      : custom.filter((c) => c.key !== entry.key));
  }
  function added(title: string) {
    setLastAdded(`أُضيف «${title}» فوق الصينية`);
  }
  const renderItemCard = (item: Item) => {
    const n = customQty(item.id);
    return (
      <div key={item.id} className={`relative flex flex-col items-center rounded-2xl px-1.5 pt-2 pb-2 backdrop-blur ${n > 0 ? "bg-[#fff6e6]/95 text-[#7d0a16]" : "bg-[#1c0708]/50 text-[#fffaf0]"}`}>
        {n > 0 && <span aria-hidden="true" className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--gold)] text-[11px] font-black text-[#fffaf0]">✓</span>}
        <img src={itemDish(item, data.categories, data.items)} alt="" loading="lazy" decoding="async" className="dish-cutout-sm h-16 w-full object-contain" />
        <span className="mt-1 min-h-8 text-center text-[11.5px] leading-4 font-extrabold text-balance">{item.name}</span>
        <span className={`text-[12.5px] font-black ${n > 0 ? "text-[#b51222]" : "text-[#ffd51e]"}`}>{fmt(minPrice(item))}</span>
        <span className="mt-1 flex items-center gap-1">
          <button type="button" aria-label={`قلل ${item.name}`} disabled={n === 0}
            onClick={() => decCustom(item.id)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c0708]/25 font-black disabled:opacity-30">−</button>
          <span className="w-5 text-center text-sm font-black">{n}</span>
          <button type="button" aria-label={`ضيف ${item.name} لصنيتك`}
            onClick={() => { onAddItem(item); added(item.name); }}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gold)] font-black text-[var(--gold-ink)]">+</button>
        </span>
      </div>
    );
  };

  return (
    <section ref={sectionRef} aria-label="شكّل صنيتك" className="carpet-cloth relative">
      <div aria-hidden="true" className="band-pattern band-h h-[14px] w-full" />
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-4">
        <h2 className="font-ruqaa text-center text-[34px] leading-11 font-bold text-[#ffd51e] drop-shadow-[0_2px_10px_rgba(0,0,0,.9)]">
          شكّل صنيتك
        </h2>
        <p className="mt-1 text-center text-[13px] font-bold text-[#fff6e6] [text-shadow:0_1px_5px_rgba(0,0,0,.9)]">
          اختار قاعدة الرز، وزوّد المكونات والأصناف، وشوف صنيتك بتتبني قدامك مكوّن فوق مكوّن
        </p>

        {/* Big sticky builder search: always wide and clear, never hidden
            behind the sticky total bar at the bottom. */}
        <div className="sticky top-3 z-30 mt-4">
          <label className="relative block">
            <span className="sr-only">ابحث في مكونات وأصناف الصينية</span>
            <SearchIcon className="pointer-events-none absolute z-10 top-1/2 right-4 h-6 w-6 -translate-y-1/2 text-[var(--accent)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }}
              placeholder="ابحث عن مكوّن أو صنف لصنيتك…"
              className={`h-[60px] w-full rounded-full border-2 border-[var(--gold)] bg-[#fff6e6]/95 pr-12 text-[16.5px] font-extrabold text-[#351114] shadow-2xl outline-none placeholder:text-[#8a5a4a] focus:bg-white ${q ? "pl-16" : "pl-4"}`} />
          </label>
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="امسح بحث الصينية"
              className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-[#fff6e6] px-3.5 py-2 text-[12px] font-black text-[#7d0a16] shadow">
              امسح
            </button>
          )}
        </div>

        {/* The tray stage: breaks out of the padded column, starts big
            (87% of the screen width) and GROWS with every added component
            up to the full width, so the tray itself makes room for
            everything on it; search/buttons/total bar stay clear of it */}
        <div className="relative mx-auto mt-2 aspect-square transition-[width] duration-700 ease-out"
          style={{ width: `min(${(94 * Math.min(1, 0.9 + Math.max(count, Math.min(layers.length, 24)) * 0.012)).toFixed(1)}vw, ${(600 * Math.min(1, 0.9 + Math.max(count, Math.min(layers.length, 24)) * 0.012)).toFixed(0)}px)` }}>
          <img src={base ? trayBaseImg(base.name) : trayBaseImg("")}
            alt={base ? baseLabel(base.name) : "صينية رز"}
            draggable={false} decoding="async"
            className="dish-cutout absolute top-1/2 left-1/2 w-[99%] -translate-x-1/2 -translate-y-1/2 object-contain" />
          {layers.map((layer, i) => {
            const pos = layout[i] ?? { x: 50, y: 50, w: 20 };
            return (
              <span key={layer.key} className="layer-in absolute block transition-all duration-500"
                style={{
                  left: `${pos.x}%`, top: `${pos.y}%`, width: `${pos.w.toFixed(1)}%`,
                  transform: "translate(-50%,-50%)",
                  // Front pieces overlap the ones behind them, like food
                  // laid on a tray — within a forma and across formas.
                  zIndex: 10 + Math.round(pos.y),
                }}>
                <img src={layer.img} alt={layer.title} loading="lazy" decoding="async" draggable={false}
                  className="tray-piece w-full object-contain" />
                {layer.badge > 0 && (
                  <span className="absolute -top-1 -left-1 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[11px] font-black text-[var(--gold-ink)] shadow">
                    ×{layer.badge}
                  </span>
                )}
              </span>
            );
          })}
          <span className="absolute top-2 right-3 z-20 rounded-full bg-[#1c0708]/70 px-3 py-1 text-[12px] font-black text-[#ffd51e] backdrop-blur">
            {count === 0 ? "الصينية لسه فاضية" : `${count} مكوّن على الصينية`}
          </span>
          {lastAdded && (
            <p role="status" className="absolute inset-x-0 -bottom-1 z-20 mx-auto w-fit max-w-[94%] rounded-2xl bg-[#1c0708]/75 px-3.5 py-1.5 text-center text-[12px] leading-4 font-black text-balance text-[#ffd51e] backdrop-blur">
              ✓ {lastAdded}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          <button type="button" onClick={() => setExploded((v) => !v)} aria-pressed={exploded}
            disabled={layers.length === 0}
            className="rounded-full bg-[#1c0708]/60 px-4 py-2 text-[12.5px] font-black text-[#fff6e6] backdrop-blur disabled:opacity-40">
            {exploded ? "اجمع الطبقات" : "فكّ الطبقات / اعرض المكونات"}
          </button>
          <button type="button" disabled={count === 0}
            onClick={() => { setCounts({}); setCustom([]); setLastAdded(""); setExploded(false); }}
            className="rounded-full bg-[#1c0708]/60 px-4 py-2 text-[12.5px] font-black text-[#fff6e6] backdrop-blur disabled:opacity-40">
            ابدأ من جديد
          </button>
        </div>

        {/* Base choice */}
        <h3 className="mt-6 text-[15px] font-black text-[#ffd51e] [text-shadow:0_1px_5px_rgba(0,0,0,.9)]">قاعدة الصينية</h3>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="قاعدة الصينية">
          {bases.map((b) => (
            <button key={b.id} type="button" onClick={() => { onBase(b.id); added(baseLabel(b.name)); }}
              aria-pressed={base?.id === b.id}
              className={`rounded-full px-3.5 py-2 text-[13px] font-black shadow ${
                base?.id === b.id ? "bg-[#fff6e6] text-[#7d0a16]" : "bg-[#1c0708]/55 text-[#fff6e6] backdrop-blur"}`}>
              {base?.id === b.id ? "✓ " : ""}{baseLabel(b.name)} · {fmt(b.price)}
            </button>
          ))}
          {bases.length === 0 && <p className="text-sm font-bold text-[#fff1cf]">لا توجد قواعد متاحة حاليًا</p>}
        </div>

        {/* Tabs: components + menu categories */}
        {!needle && (
          <div className="no-scrollbar mt-3 flex gap-1 overflow-x-auto pb-1" role="group" aria-label="أقسام مكونات الصينية">
            <button type="button" onClick={() => setTab("comps")} aria-pressed={tab === "comps"}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-black ${
                tab === "comps" ? "bg-[var(--gold)] text-[var(--gold-ink)]" : "bg-[#1c0708]/55 text-[#fff6e6] backdrop-blur"}`}>
              المكونات
            </button>
            {data.categories.map((cat) => (
              <button key={cat.id} type="button" onClick={() => setTab(cat.id)} aria-pressed={tab === cat.id}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-black ${
                  tab === cat.id ? "bg-[var(--gold)] text-[var(--gold-ink)]" : "bg-[#1c0708]/55 text-[#fff6e6] backdrop-blur"}`}>
                {SHORT_LABEL[cat.slug] ?? cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Cards */}
        {(needle || tab === "comps") && (
          <>
            {needle && <h3 className="mt-4 text-[14px] font-black text-[#ffd51e]">المكونات المطابقة</h3>}
            {shownComps.length === 0
              ? <p className="py-3 text-sm font-bold text-[#fff1cf]/80">مفيش مكوّن بالاسم ده</p>
              : (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {shownComps.map((c) => {
                    const n = counts[c.id] ?? 0;
                    return (
                      <div key={c.id} className={`relative flex flex-col items-center rounded-2xl px-1.5 pt-2 pb-2 backdrop-blur ${n > 0 ? "bg-[#fff6e6]/95 text-[#7d0a16]" : "bg-[#1c0708]/50 text-[#fffaf0]"}`}>
                        {n > 0 && <span aria-hidden="true" className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--gold)] text-[11px] font-black text-[#fffaf0]">✓</span>}
                        <span className="flex h-16 w-full items-center justify-center" aria-hidden="true">
                          {Array.from({ length: trayComponentCount(c.name) }, (_, i) => (
                            <img key={i} src={trayPieceImg(c.name)} alt="" loading="lazy" decoding="async"
                              className="dish-cutout-sm h-16 min-w-0 flex-1 object-contain" />
                          ))}
                        </span>
                        <span className="mt-1 min-h-8 text-center text-[11.5px] leading-4 font-extrabold text-balance">{c.name}</span>
                        <span className={`text-[12.5px] font-black ${n > 0 ? "text-[#b51222]" : "text-[#ffd51e]"}`}>{fmt(c.price)}</span>
                        <span className="mt-1 flex items-center gap-1">
                          <button type="button" aria-label={`قلل ${c.name}`} disabled={n === 0}
                            onClick={() => setCounts({ ...counts, [c.id]: Math.max(0, n - 1) })}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c0708]/25 font-black disabled:opacity-30">−</button>
                          <span className="w-5 text-center text-sm font-black">{n}</span>
                          <button type="button" aria-label={`ضيف ${c.name} لصنيتك`}
                            onClick={() => { setCounts({ ...counts, [c.id]: Math.min(99, n + 1) }); added(c.name); }}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gold)] font-black text-[var(--gold-ink)]">+</button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
          </>
        )}
        {!needle && tab === "comps" && breadItems.length > 0 && (
          <>
            <h3 className="mt-5 text-[14px] font-black text-[#ffd51e] [text-shadow:0_1px_5px_rgba(0,0,0,.9)]">أصناف بالعيش</h3>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {breadItems.map(renderItemCard)}
            </div>
          </>
        )}
        {(needle || tab !== "comps") && (
          <>
            {needle && <h3 className="mt-5 text-[14px] font-black text-[#ffd51e]">أصناف المنيو المطابقة</h3>}
            {shownItems.length === 0
              ? <p className="py-3 text-sm font-bold text-[#fff1cf]/80">مفيش صنف بالاسم ده</p>
              : (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {shownItems.map(renderItemCard)}
                </div>
              )}
          </>
        )}

        {/* Live receipt */}
        <div className="mt-6 rounded-2xl bg-[#1c0708]/60 p-4 backdrop-blur" aria-label="حساب سعر صنيتك">
          <h3 className="font-ruqaa text-lg font-bold text-[#ffd51e]">حساب صنيتك</h3>
          <ul className="mt-2 space-y-1.5 text-[13.5px] font-bold text-[#fff6e6]">
            <li className="flex justify-between gap-3">
              <span>{base ? baseLabel(base.name) : "قاعدة الصينية"}</span>
              <span>{base ? fmt(base.price) : "—"}</span>
            </li>
            {chosenComps.map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span>{c.name}{(counts[c.id] ?? 0) > 1 ? ` ×${counts[c.id]}` : ""}</span>
                <span>{fmt(c.price * (counts[c.id] ?? 0))}</span>
              </li>
            ))}
            {custom.map((c) => (
              <li key={c.key} className="flex justify-between gap-3">
                <span>{c.title}{c.detail ? ` (${c.detail})` : ""}{c.qty > 1 ? ` ×${c.qty}` : ""}</span>
                <span>{fmt(c.unitPrice * c.qty)}</span>
              </li>
            ))}
            {count === 0 && <li className="text-[#fff1cf]/70">لسه مفيش مكونات فوق القاعدة</li>}
            <li className="flex justify-between gap-3 border-t border-[#fff6e6]/15 pt-2">
              <span>إجمالي الصينية</span><span className="font-black text-[#ffd51e]">{fmt(total)}</span>
            </li>
          </ul>
        </div>
        <div aria-hidden="true" className="h-16" />
      </div>

      {/* Sticky total bar: fixed, but only while the builder is on screen */}
      <div aria-hidden={!barVisible}
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-[var(--gold)]/30 bg-[#1c0708]/90 backdrop-blur transition-transform duration-300 ${
          barVisible ? "translate-y-0" : "pointer-events-none translate-y-full"}`}>
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-2.5 pb-safe">
          <p className="min-w-0 flex-1 pb-2.5">
            <span className="block text-[11px] font-bold text-[#fff1cf]/85">
              صنيتك{count > 0 ? ` · ${count} مكوّن` : ""}
            </span>
            <span className="block text-xl leading-6 font-black text-[#ffd51e]">{fmt(total)}</span>
          </p>
          <p className="mb-2.5 shrink-0 rounded-full bg-[var(--gold)] px-6 py-3 text-[15px] font-black text-[var(--gold-ink)] shadow-xl">
            سعر صنيتك
          </p>
        </div>
      </div>
    </section>
  );
}

// Contact and branches close the page, below «شكّل صنيتك», so the carpet
// scene stays undisturbed. Every value comes from admin settings.
function ContactFooter({ data }: { data: Menu }) {
  const { info } = data;
  return (
    <footer aria-label="بيانات الاتصال والفروع" className="floor-dark relative text-[#fffaf0]">
      <div aria-hidden="true" className="band-pattern band-h h-[14px] w-full" />
      <div className="mx-auto max-w-3xl px-4 pt-8 pb-10">
        <h2 className="font-ruqaa text-center text-[32px] leading-11 font-bold text-[#ffd51e] drop-shadow-[0_2px_10px_rgba(0,0,0,.9)]">
          حضرموت عنتر
        </h2>
        {info.tagline && (
          <p className="mx-auto mt-1 max-w-xl text-center text-[13.5px] leading-6 font-bold text-[#fff6e6]">
            {info.tagline}
          </p>
        )}

        {info.hotline && (
          <a href={`tel:${info.hotline}`}
            className="mx-auto mt-6 flex max-w-md items-center justify-center gap-3 rounded-full bg-[var(--gold)] px-6 py-4 text-[20px] font-black text-[var(--gold-ink)] shadow-2xl">
            <span aria-hidden="true">☎</span>
            الهوت لاين
            <span dir="ltr" className="text-[26px] tracking-wide">{info.hotline}</span>
          </a>
        )}

        {info.phones.length > 0 && (
          <>
            <h3 className="mt-8 text-center text-[17px] font-black text-[#ffd51e]">أرقام التواصل</h3>
            <ul className="mx-auto mt-3 grid max-w-xl grid-cols-2 gap-2">
              {info.phones.map((phone) => (
                <li key={phone}>
                  <a href={`tel:${phone}`} dir="ltr"
                    className="flex min-h-[52px] items-center justify-center rounded-2xl border border-[var(--gold)]/35 bg-[#1c0708]/55 px-3 py-3 text-[16px] font-black text-[#fffaf0] shadow backdrop-blur">
                    {phone}
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {info.branches.length > 0 && (
          <>
            <h3 className="mt-8 text-center text-[17px] font-black text-[#ffd51e]">فروعنا</h3>
            <ul className="mx-auto mt-3 grid max-w-xl gap-2">
              {info.branches.map((branch) => (
                <li key={branch}
                  className="rounded-2xl border border-[#fff6e6]/10 bg-[#1c0708]/50 px-4 py-3.5 text-[15px] leading-7 font-extrabold text-[#fff6e6] shadow backdrop-blur">
                  {branch}
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="mt-7 text-center text-[12.5px] font-bold text-[#fff1cf]/75">
          ملحوظة: يُضاف مع الصدر 5 جنيه.
        </p>
      </div>
      <div className="pb-safe" />
    </footer>
  );
}
