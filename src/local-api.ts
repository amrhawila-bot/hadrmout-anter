import { SEED_INFO, SEED_MENU, SEED_TRAY } from "./menu-seed";

// Local data layer for the standalone GitHub/Vercel build.
//
// The static site has no restaurant server or database. It starts from the
// same printed menu/prices as the Muse artifact, then admin edits, uploaded
// item images and settings are saved in this browser's
// localStorage only. They are visible on this device/browser, can be
// exported/imported from the admin page as a JSON backup, and are NOT
// published to other visitors or delivered to the restaurant.

export type ApiRequest<TApi, TName extends keyof TApi> =
  TApi[TName] extends (args: infer TArgs) => unknown ? TArgs : never;
export type ApiResponse<TApi, TName extends keyof TApi> =
  TApi[TName] extends (...args: never[]) => Promise<infer TResult>
    ? TResult
    : never;

type Size = { label: string; price: number };
type Category = { id: number; name: string; slug: string; sortOrder: number };
type Item = {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  sizes: Size[];
  imageKind: string;
  imageUrl: string | null;
  available: boolean;
  sortOrder: number;
};
type TrayOption = {
  id: number;
  kind: "base" | "component";
  name: string;
  price: number;
  available: boolean;
  sortOrder: number;
};
type Info = {
  tagline: string;
  hotline: string;
  phones: string[];
  branches: string[];
};
type LocalState = {
  version: 1;
  // Set once the printed-menu price check below has run on this device.
  pricesChecked?: number;
  info: Info;
  categories: Category[];
  items: Item[];
  trayOptions: TrayOption[];
  nextIds: { category: number; item: number; trayOption: number };
};

const STORAGE_KEY = "hadrmout-anter-standalone-v1";
const ADMIN_UNLOCK_KEY = "hadrmout-anter-admin-unlocked";

function initialState(): LocalState {
  const categories = SEED_MENU.map((cat, index) => ({
    id: index + 1,
    name: cat.name,
    slug: cat.slug,
    sortOrder: index,
  }));
  let itemId = 1;
  const items = SEED_MENU.flatMap((cat, catIndex) =>
    cat.items.map(([name, price, description], itemIndex) => ({
      id: itemId++,
      categoryId: catIndex + 1,
      name,
      description: description ?? "",
      sizes: Array.isArray(price)
        ? price.map(([label, p]) => ({ label, price: p }))
        : [{ label: "", price }],
      imageKind: cat.image,
      imageUrl: null,
      available: true,
      sortOrder: itemIndex,
    })));
  // Match the approved site's tray order: the three small bases, then the
  // additions at printed-menu prices, then the 250/350 rice-tray bases.
  const traySeed = [
    ...SEED_TRAY.slice(0, 3),
    ...SEED_TRAY.filter((t) => t.kind === "component"),
    ...SEED_TRAY.slice(3, 5),
  ];
  const trayOptions = traySeed.map((t, index) => ({
    id: index + 1,
    kind: t.kind,
    name: t.name,
    price: t.price,
    available: true,
    sortOrder: index,
  }));
  return {
    version: 1,
    pricesChecked: 2,
    info: structuredClone(SEED_INFO),
    categories,
    items,
    trayOptions,
    nextIds: {
      category: categories.length + 1,
      item: items.length + 1,
      trayOption: trayOptions.length + 1,
    },
  };
}

function nextId(rows: { id: number }[]): number {
  return rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
}

function normalizeState(value: unknown): LocalState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<LocalState>;
  if (
    state.version !== 1
    || !Array.isArray(state.categories)
    || !Array.isArray(state.items)
    || !Array.isArray(state.trayOptions)
    || !state.info
    || typeof state.info !== "object"
  ) return null;
  const normalized = state as LocalState;
  normalized.info = {
    tagline: String(normalized.info.tagline ?? ""),
    hotline: String(normalized.info.hotline ?? ""),
    phones: Array.isArray(normalized.info.phones) ? normalized.info.phones.map(String) : [],
    branches: Array.isArray(normalized.info.branches) ? normalized.info.branches.map(String) : [],
  };
  normalized.nextIds = {
    category: Math.max(Number(normalized.nextIds?.category) || 0, nextId(normalized.categories)),
    item: Math.max(Number(normalized.nextIds?.item) || 0, nextId(normalized.items)),
    trayOption: Math.max(Number(normalized.nextIds?.trayOption) || 0, nextId(normalized.trayOptions)),
  };
  return normalized;
}

// One-time printed-menu price check (owner reported «الاسعار باظت», then
// «كل حاجه ب ٥٠ ازاي» — tray additions had a flat 50 rate; check v2
// reprices them from the printed menu; checks v3/v4 are the owner's own
// corrections «ثمن الكفته با العيش» بـ100 و«فرد الحمام با العيش ١٥٥»
// — وثمن الكفتة بالرز في المنيو يفضل 125 زي ما هو):
// every seed item/tray option still present under its printed name gets
// its printed price back, whatever an older stored state had. Names,
// photos, availability, added items and every other admin edit stay;
// after this runs once, admin price edits stick as before.
function repairPrices(state: LocalState): LocalState {
  if (state.pricesChecked === 4) return state;
  if (state.pricesChecked === 2 || state.pricesChecked === 3) {
    // Owner's prices only: ثمن كفتة 75 (derived) / 50 (flat) / 100 →
    // ثمن كفتة بالعيش 100; فرد حمام محشي 150 / 50 → فرد حمام بالعيش 155.
    // Any other admin-set price, and every other edit, stays.
    for (const opt of state.trayOptions) {
      if (opt.kind !== "component") continue;
      if (opt.name === "ثمن كفتة" && (opt.price === 75 || opt.price === 50 || opt.price === 100)) {
        opt.name = "ثمن كفتة بالعيش";
        opt.price = 100;
      }
      if (opt.name === "فرد حمام محشي" && (opt.price === 150 || opt.price === 50)) {
        opt.name = "فرد حمام بالعيش";
        opt.price = 155;
      }
    }
    state.pricesChecked = 4;
    try { saveState(state); } catch { /* repaired in memory at least */ }
    return state;
  }
  const slugById = new Map(state.categories.map((c) => [c.id, c.slug]));
  const seedPrice = new Map<string, Size[]>();
  for (const cat of SEED_MENU) {
    for (const [name, price] of cat.items) {
      seedPrice.set(
        `${cat.slug}\n${name}`,
        Array.isArray(price)
          ? price.map(([label, p]) => ({ label, price: p }))
          : [{ label: "", price }],
      );
    }
  }
  for (const item of state.items) {
    const sizes = seedPrice.get(`${slugById.get(item.categoryId) ?? ""}\n${item.name}`);
    if (sizes) item.sizes = structuredClone(sizes);
  }
  const seedTray = new Map(SEED_TRAY.map((t) => [`${t.kind}\n${t.name}`, t.price]));
  for (const opt of state.trayOptions) {
    // Owner renamed these components (v3/v4); older states carry old names.
    if (opt.kind === "component" && opt.name === "فرد حمام محشي") opt.name = "فرد حمام بالعيش";
    if (opt.kind === "component" && opt.name === "ثمن كفتة") opt.name = "ثمن كفتة بالعيش";
    const price = seedTray.get(`${opt.kind}\n${opt.name}`);
    if (price !== undefined) opt.price = price;
  }
  state.pricesChecked = 4;
  try { saveState(state); } catch { /* repaired in memory at least */ }
  return state;
}

function loadState(): LocalState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = normalizeState(JSON.parse(raw) as unknown);
      if (parsed) return repairPrices(parsed);
    }
  } catch {
    // Corrupt/blocked local storage falls back to the printed menu.
  }
  return initialState();
}

function saveState(state: LocalState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error(
      "مساحة الحفظ المحلي في المتصفح مليانة. صدّر نسخة احتياطية من الأدمن، وقلّل حجم الصور أو امسح بيانات قديمة.",
    );
  }
}

function adminUnlocked(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("admin") === "1") {
      window.localStorage.setItem(ADMIN_UNLOCK_KEY, "1");
      return true;
    }
    return window.localStorage.getItem(ADMIN_UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}

function isRemovedCategory(cat: { slug: string; name: string }): boolean {
  const slug = cat.slug.trim().toLowerCase();
  const name = cat.name.replace(/\s+/g, " ").trim();
  return slug.includes("taswiyat") || slug.includes("tasweya") || slug.includes("taswiat")
    || slug.includes("yemeni") || slug.includes("yemen")
    || name.includes("التسويات") || name.includes("الركن اليمني") || name === "اليمني";
}

const bySort = <T extends { sortOrder: number; id: number }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.id - b.id;

export const api = {
  async getMenu(_args: Record<string, never>) {
    const state = loadState();
    const categories = state.categories.filter((c) => !isRemovedCategory(c)).sort(bySort);
    const visibleIds = new Set(categories.map((c) => c.id));
    return {
      isOwner: adminUnlocked(),
      standalone: true,
      info: structuredClone(state.info),
      categories: structuredClone(categories),
      items: structuredClone(
        state.items.filter((i) => visibleIds.has(i.categoryId)).sort(bySort),
      ),
      trayOptions: structuredClone([...state.trayOptions].sort(bySort)),
    };
  },

  async seedInitial(_args: Record<string, never>) {
    return { seeded: false };
  },

  async saveCategory(args: {
    id: number | null;
    name: string;
    slug: string;
    sortOrder: number;
  }) {
    if (isRemovedCategory(args)) {
      throw new Error("القسم ده محذوف من الموقع ولا يمكن إعادته");
    }
    const state = loadState();
    if (args.id) {
      const cat = state.categories.find((c) => c.id === args.id);
      if (!cat) throw new Error("القسم غير موجود");
      Object.assign(cat, {
        name: args.name.trim(),
        slug: args.slug.trim(),
        sortOrder: args.sortOrder,
      });
      saveState(state);
      return { id: args.id };
    }
    const id = state.nextIds.category++;
    state.categories.push({
      id,
      name: args.name.trim(),
      slug: args.slug.trim(),
      sortOrder: args.sortOrder,
    });
    saveState(state);
    return { id };
  },

  async deleteCategory(args: { id: number }) {
    const state = loadState();
    state.items = state.items.filter((i) => i.categoryId !== args.id);
    state.categories = state.categories.filter((c) => c.id !== args.id);
    saveState(state);
    return { ok: true };
  },

  async saveItem(args: {
    id: number | null;
    categoryId: number;
    name: string;
    description: string;
    sizes: Size[];
    imageKind: string;
    available: boolean;
    sortOrder: number;
    image: { dataBase64: string; mimeType: string } | null;
    removeImage: boolean;
  }) {
    const state = loadState();
    if (!state.categories.some((c) => c.id === args.categoryId)) {
      throw new Error("اختار قسم صحيح");
    }
    if (args.sizes.length === 0) throw new Error("اكتب سعر الصنف");
    let imageUrl: string | null | undefined;
    if (args.image) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(args.image.mimeType)) {
        throw new Error("الصورة لازم تكون JPG أو PNG أو WebP");
      }
      imageUrl = `data:${args.image.mimeType};base64,${args.image.dataBase64}`;
    } else if (args.removeImage) {
      imageUrl = null;
    }
    const values = {
      categoryId: args.categoryId,
      name: args.name.trim(),
      description: args.description.trim(),
      sizes: args.sizes.map((s) => ({
        label: s.label.trim(),
        price: Math.max(0, Math.round(s.price) || 0),
      })),
      imageKind: args.imageKind,
      available: args.available,
      sortOrder: args.sortOrder,
    };
    if (args.id) {
      const item = state.items.find((i) => i.id === args.id);
      if (!item) throw new Error("الصنف غير موجود");
      Object.assign(item, values);
      if (imageUrl !== undefined) item.imageUrl = imageUrl;
      saveState(state);
      return { id: args.id };
    }
    const id = state.nextIds.item++;
    state.items.push({ id, ...values, imageUrl: imageUrl ?? null });
    saveState(state);
    return { id };
  },

  async deleteItem(args: { id: number }) {
    const state = loadState();
    state.items = state.items.filter((i) => i.id !== args.id);
    saveState(state);
    return { ok: true };
  },

  async saveTrayOption(args: {
    id: number | null;
    kind: "base" | "component";
    name: string;
    price: number;
    available: boolean;
    sortOrder: number;
  }) {
    const state = loadState();
    const values = {
      kind: args.kind,
      name: args.name.trim(),
      price: Math.max(0, Math.round(args.price) || 0),
      available: args.available,
      sortOrder: args.sortOrder,
    };
    if (args.id) {
      const opt = state.trayOptions.find((t) => t.id === args.id);
      if (!opt) throw new Error("المكوّن غير موجود");
      Object.assign(opt, values);
      saveState(state);
      return { id: args.id };
    }
    const id = state.nextIds.trayOption++;
    state.trayOptions.push({ id, ...values });
    saveState(state);
    return { id };
  },

  async deleteTrayOption(args: { id: number }) {
    const state = loadState();
    state.trayOptions = state.trayOptions.filter((t) => t.id !== args.id);
    saveState(state);
    return { ok: true };
  },

  async saveSettings(args: {
    tagline: string;
    hotline: string;
    phones: string[];
    branches: string[];
  }) {
    const state = loadState();
    state.info = {
      tagline: args.tagline.trim(),
      hotline: args.hotline.trim(),
      phones: args.phones.map((p) => p.trim()).filter(Boolean),
      branches: args.branches.map((b) => b.trim()).filter(Boolean),
    };
    saveState(state);
    return { ok: true };
  },
};
