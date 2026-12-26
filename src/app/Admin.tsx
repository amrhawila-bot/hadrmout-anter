import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../actions-types";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
import { DISH } from "./dish-images";

type Menu = ApiResponse<typeof api, "getMenu">;
type Item = Menu["items"][number];
const KIND_IMG: Record<string, string> = {
  chicken: DISH["quarter-leg"]!, tray: DISH["feast-tray"]!, sides: DISH["salads"]!,
  sofra: DISH["goat-half"]!, fakhara: DISH["fakhara"]!, "tagine-okra": DISH["tagine-okra"]!,
  tamees: DISH["tamees"]!, "soup-orzo": DISH["soup-orzo"]!,
};
const fmt = (n: number) => `${n.toLocaleString("ar-EG-u-nu-latn")} ج.م`;
const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-3 py-2 font-bold text-[#351114] outline-none focus:border-[var(--accent)]";
const btnGold = "rounded-full bg-[var(--gold)] px-5 py-2.5 font-black text-[var(--gold-ink)] disabled:opacity-50";
const btnSoft = "rounded-full bg-[var(--border)]/60 px-4 py-2 text-sm font-extrabold disabled:opacity-50";

export function Admin({ data, onBack }: { data: Menu; onBack: () => void }) {
  const [tab, setTab] = useState<"items" | "categories" | "tray" | "settings">("items");
  const tabs = [
    ["items", "الأصناف"], ["categories", "الأقسام"], ["tray", "شكّل صنيتك"],
    ["settings", "الإعدادات"],
  ] as const;
  return (
    <div dir="rtl" lang="ar" className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-20 bg-[#170607]/97 pt-safe text-[#fffaf0] backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <h1 className="font-ruqaa text-xl font-bold text-[var(--gold)]">إدارة حضرموت عنتر</h1>
          <button type="button" onClick={onBack} className="rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-black text-[var(--gold-ink)]">
            رجوع للسفرة
          </button>
        </div>
        <nav aria-label="أقسام الإدارة" className="no-scrollbar mx-auto flex max-w-4xl gap-1.5 overflow-x-auto px-4 pb-3">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setTab(v)} aria-pressed={tab === v}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-extrabold ${
                tab === v ? "bg-[var(--gold)] text-[var(--gold-ink)]" : "bg-[#fff6e6]/10 text-[#fff6e6]"}`}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-4 pb-safe">
        {data.standalone && <StandaloneAdminPanel data={data} />}
        {tab === "items" && <ItemsAdmin data={data} />}
        {tab === "categories" && <CategoriesAdmin data={data} />}
        {tab === "tray" && <TrayAdmin data={data} />}
        {tab === "settings" && <SettingsAdmin data={data} />}
      </main>
    </div>
  );
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["menu"] });
}

// Standalone GitHub/Vercel build: there is no restaurant server behind the
// static site, so admin edits and uploaded images are stored in
// this browser's localStorage only. Export/import moves that local state
// (menu, prices, images and settings) between devices as one JSON
// backup; it does not publish changes to other visitors.
const STANDALONE_STORAGE_KEY = "hadrmout-anter-standalone-v1";

function StandaloneAdminPanel({ data }: { data: Menu }) {
  const [msg, setMsg] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  function currentBackup(): string {
    const stored = window.localStorage.getItem(STANDALONE_STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as { version?: unknown };
        if (parsed.version === 1) return stored;
      } catch { /* fall through to the visible menu */ }
    }
    const nextId = (rows: { id: number }[]) => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    return JSON.stringify({
      version: 1,
      info: data.info,
      categories: data.categories,
      items: data.items,
      trayOptions: data.trayOptions,
      nextIds: {
        category: nextId(data.categories),
        item: nextId(data.items),
        trayOption: nextId(data.trayOptions),
      },
    }, null, 2);
  }

  function exportBackup() {
    const blob = new Blob([currentBackup()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hadrmout-anter-admin-backup.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg("اتنزّل ملف النسخة الاحتياطية");
  }

  async function importBackup(file: File) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const valid = parsed.version === 1
        && Array.isArray(parsed.categories)
        && Array.isArray(parsed.items)
        && Array.isArray(parsed.trayOptions)
        && typeof parsed.info === "object" && parsed.info !== null;
      if (!valid) throw new Error("invalid backup");
      window.localStorage.setItem(STANDALONE_STORAGE_KEY, text);
      setMsg("اتستوردت النسخة، جارٍ تحديث الموقع…");
      window.setTimeout(() => window.location.reload(), 500);
    } catch {
      setMsg("الملف ده مش نسخة احتياطية صحيحة من أدمن حضرموت عنتر");
    }
  }

  return (
    <section aria-label="حفظ تعديلات الأدمن في نسخة Vercel"
      className="mb-4 rounded-3xl border-2 border-[var(--gold)] bg-[#fff1cf] p-4 text-[#351114] shadow">
      <h2 className="font-ruqaa text-lg font-bold text-[#7d0a16]">حفظ تعديلات الأدمن هنا محلي</h2>
      <p className="mt-1 text-sm leading-6 font-bold">
        تقدر تعدّل الأصناف والتفاصيل والأسعار وتضيف أصناف وصور، والتعديل هيظهر في الموقع على الجهاز والمتصفح ده.
        نسخة Vercel الثابتة مفيهاش سيرفر مطعم، فالتعديلات مش بتتنشر لباقي الزوار.
        صدّر نسخة احتياطية قبل تغيير الجهاز أو مسح بيانات المتصفح، واستوردها على الجهاز التاني.
      </p>
      {msg && <p role="status" className="mt-2 text-sm font-black text-[#7d0a16]">{msg}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={exportBackup} className={btnGold}>
          تصدير نسخة احتياطية
        </button>
        <label className={`${btnSoft} cursor-pointer`}>
          استيراد نسخة احتياطية
          <input type="file" accept="application/json,.json" className="sr-only"
            aria-label="استيراد نسخة احتياطية للأدمن"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importBackup(file);
              e.target.value = "";
            }} />
        </label>
        {!confirmReset ? (
          <button type="button" onClick={() => setConfirmReset(true)}
            className="rounded-full bg-[#f6d7d2] px-4 py-2 text-sm font-extrabold text-[#a90f1d]">
            إعادة ضبط المنيو المحلي
          </button>
        ) : (
          <>
            <button type="button"
              onClick={() => {
                window.localStorage.removeItem(STANDALONE_STORAGE_KEY);
                window.location.reload();
              }}
              className="rounded-full bg-[#a90f1d] px-4 py-2 text-sm font-black text-white">
              أيوه، امسح التعديلات المحلية
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className={btnSoft}>
              إلغاء
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function ItemsAdmin({ data }: { data: Menu }) {
  const invalidate = useInvalidate();
  const [filterCat, setFilterCat] = useState<number | "all">("all");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [msg, setMsg] = useState("");
  const del = useMutation({
    mutationFn: (id: number) => api.deleteItem({ id }),
    onSuccess: () => { setMsg("اتحذف الصنف"); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحذف"),
  });
  const items = data.items.filter((i) => filterCat === "all" || i.categoryId === filterCat);
  return (
    <section className="rounded-3xl bg-[var(--surface)] p-4 shadow">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-extrabold">القسم
          <select aria-label="تصفية حسب القسم" value={String(filterCat)}
            onChange={(e) => setFilterCat(e.target.value === "all" ? "all" : Number(e.target.value))}
            className="mr-2 rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-3 py-2 font-bold text-[#351114]">
            <option value="all">كل الأقسام</option>
            {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <button type="button" className={btnGold} onClick={() => setEditing("new")}>+ صنف جديد</button>
        <span className="text-sm font-bold text-[var(--dim)]">{items.length} صنف</span>
      </div>
      {msg && <p role="status" className="mt-2 text-sm font-bold text-[var(--accent)]">{msg}</p>}
      {editing && (
        <ItemForm data={data} item={editing === "new" ? null : editing}
          onDone={(m) => { setEditing(null); setMsg(m); invalidate(); }}
          onCancel={() => setEditing(null)} />
      )}
      <ul className="mt-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 border-b border-[var(--border)]/70 py-2.5 last:border-0">
            <img src={item.imageUrl ?? KIND_IMG[item.imageKind] ?? DISH["feast-tray"]} alt=""
              className="h-12 w-12 shrink-0 object-contain" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold">{item.name}</span>
              <span className="text-xs font-bold text-[var(--dim)]">
                {data.categories.find((c) => c.id === item.categoryId)?.name} ·{" "}
                {item.sizes.map((s) => `${s.label ? `${s.label} ` : ""}${fmt(s.price)}`).join(" / ")}
                {item.available ? "" : " · غير متوفر"}
              </span>
            </span>
            <button type="button" className={btnSoft} onClick={() => setEditing(item)}>تعديل</button>
            <button type="button" aria-label={`احذف ${item.name}`} disabled={del.isPending}
              onClick={() => del.mutate(item.id)}
              className="rounded-full bg-[#f6d7d2] px-3 py-2 text-sm font-extrabold text-[#a90f1d] disabled:opacity-50">حذف</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ItemForm({ data, item, onDone, onCancel }: {
  data: Menu; item: Item | null; onDone: (m: string) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? data.categories[0]?.id ?? 0);
  const [description, setDescription] = useState(item?.description ?? "");
  const [sizes, setSizes] = useState<{ label: string; price: string }[]>(
    item?.sizes.map((s) => ({ label: s.label, price: String(s.price) })) ?? [{ label: "", price: "" }]);
  const [imageKind, setImageKind] = useState(item?.imageKind ?? "chicken");
  const [available, setAvailable] = useState(item?.available ?? true);
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? data.items.length));
  const [image, setImage] = useState<{ dataBase64: string; mimeType: string } | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () => api.saveItem({
      id: item?.id ?? null, categoryId, name, description,
      sizes: sizes.map((s) => ({ label: s.label.trim(), price: Math.max(0, parseInt(s.price, 10) || 0) })),
      imageKind, available, sortOrder: Math.max(0, parseInt(sortOrder, 10) || 0),
      image, removeImage,
    }),
    onSuccess: () => onDone(item ? "اتحفظ تعديل الصنف وظهر في المنيو" : "اتضاف الصنف للمنيو"),
    onError: (e) => setError(e instanceof Error ? e.message : "تعذّر الحفظ"),
  });

  return (
    <form className="mt-4 grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--border)]/25 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError("اكتب اسم الصنف");
        if (!categoryId) return setError("اختار القسم");
        if (sizes.some((s) => !(parseInt(s.price, 10) >= 0) || s.price.trim() === "")) return setError("اكتب سعر كل حجم");
        setError("");
        save.mutate();
      }}>
      <h3 className="font-ruqaa text-lg font-bold text-[var(--accent)]">{item ? `تعديل: ${item.name}` : "صنف جديد"}</h3>
      <label className="text-sm font-extrabold">اسم الصنف
        <input {...FIELDS.saveItem.name} value={name} onChange={(e) => setName(e.target.value)} className={`${inputCls} mt-1`} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-extrabold">القسم
          <select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))} className={`${inputCls} mt-1`}>
            {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="text-sm font-extrabold">ترتيب الظهور
          <input value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} inputMode="numeric" className={`${inputCls} mt-1`} /></label>
      </div>
      <label className="text-sm font-extrabold">المكونات / الوصف
        <textarea {...FIELDS.saveItem.description} value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={`${inputCls} mt-1`} /></label>
      <fieldset>
        <legend className="text-sm font-extrabold">الأحجام والأسعار (جنيه)</legend>
        <div className="mt-1 grid gap-2">
          {sizes.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`اسم الحجم ${i + 1}`} placeholder="الحجم (اختياري)" value={s.label}
                onChange={(e) => setSizes(sizes.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                className={inputCls} />
              <input aria-label={`سعر الحجم ${i + 1}`} placeholder="السعر" value={s.price} inputMode="numeric"
                onChange={(e) => setSizes(sizes.map((x, j) => j === i ? { ...x, price: e.target.value } : x))}
                className={inputCls} />
              {sizes.length > 1 && (
                <button type="button" aria-label={`احذف الحجم ${i + 1}`}
                  onClick={() => setSizes(sizes.filter((_, j) => j !== i))}
                  className="shrink-0 rounded-xl bg-[#f6d7d2] px-3 font-black text-[#a90f1d]">✕</button>
              )}
            </div>
          ))}
        </div>
        <button type="button" className={`${btnSoft} mt-2`}
          onClick={() => setSizes([...sizes, { label: "", price: "" }])}>+ حجم تاني</button>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-extrabold">الصورة المرسومة
          <select value={imageKind} onChange={(e) => setImageKind(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="chicken">ربع فرخة على أرز</option>
            <option value="tray">صينية كبيرة</option>
            <option value="sides">أطباق جانبية</option>
            <option value="sofra">صينية تيس</option>
            <option value="fakhara">فخارة طينية عميقة</option>
            <option value="tagine-okra">طاجن فخاري</option>
            <option value="tamees">عيش تميس</option>
            <option value="soup-orzo">سلطانية شوربة</option>
          </select></label>
        <label className="text-sm font-extrabold">أو ارفع صورة حقيقية
          <input type="file" accept="image/jpeg,image/png,image/webp" className={`${inputCls} mt-1`}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const r = await fileToBase64(file);
              setImage({ dataBase64: r.dataBase64, mimeType: r.mimeType });
              setRemoveImage(false);
            }} /></label>
      </div>
      {item?.imageUrl && !image && (
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)}
            className="h-5 w-5 accent-[#b51222]" />
          احذف الصورة المرفوعة وارجع للمرسومة
        </label>
      )}
      <label className="flex items-center gap-2 text-sm font-bold">
        <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)}
          className="h-5 w-5 accent-[#b51222]" />
        متوفر في المنيو
      </label>
      {error && <p role="alert" className="text-sm font-bold text-[#a90f1d]">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={save.isPending} className={btnGold}>
          {save.isPending ? "جارٍ الحفظ…" : "احفظ الصنف"}</button>
        <button type="button" onClick={onCancel} className={btnSoft}>إلغاء</button>
      </div>
    </form>
  );
}

function CategoriesAdmin({ data }: { data: Menu }) {
  const invalidate = useInvalidate();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [msg, setMsg] = useState("");
  const save = useMutation({
    mutationFn: (args: { id: number | null; name: string; slug: string; sortOrder: number }) => api.saveCategory(args),
    onSuccess: () => { setMsg("اتحفظ القسم"); setName(""); setSlug(""); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحفظ"),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteCategory({ id }),
    onSuccess: () => { setMsg("اتحذف القسم وأصنافه"); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحذف"),
  });
  return (
    <section className="rounded-3xl bg-[var(--surface)] p-4 shadow">
      <h2 className="font-ruqaa text-lg font-bold text-[var(--accent)]">أقسام المنيو</h2>
      {msg && <p role="status" className="mt-1 text-sm font-bold text-[var(--accent)]">{msg}</p>}
      <ul className="mt-2">
        {data.categories.map((c) => (
          <CategoryRow key={c.id} cat={c} count={data.items.filter((i) => i.categoryId === c.id).length}
            onSave={(n, s, o) => save.mutate({ id: c.id, name: n, slug: s, sortOrder: o })}
            onDelete={() => del.mutate(c.id)} busy={save.isPending || del.isPending} />
        ))}
      </ul>
      <form className="mt-4 grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--border)]/25 p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setMsg("اكتب اسم القسم");
          save.mutate({ id: null, name, slug: slug.trim() || `cat-${Date.now()}`, sortOrder: data.categories.length });
        }}>
        <label className="text-sm font-extrabold">قسم جديد
          <input {...FIELDS.saveCategory.name} value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم القسم" className={`${inputCls} mt-1`} /></label>
        <label className="text-sm font-extrabold">معرّف لاتيني (اختياري)
          <input {...FIELDS.saveCategory.slug} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="slug" dir="ltr" className={`${inputCls} mt-1 text-left`} /></label>
        <button type="submit" disabled={save.isPending} className={`${btnGold} self-end`}>ضيف القسم</button>
      </form>
    </section>
  );
}

function CategoryRow({ cat, count, onSave, onDelete, busy }: {
  cat: Menu["categories"][number]; count: number;
  onSave: (name: string, slug: string, sortOrder: number) => void; onDelete: () => void; busy: boolean;
}) {
  const [name, setName] = useState(cat.name);
  const [order, setOrder] = useState(String(cat.sortOrder));
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-[var(--border)]/70 py-2.5 last:border-0">
      <input aria-label={`اسم قسم ${cat.name}`} value={name} onChange={(e) => setName(e.target.value)}
        className="min-w-40 flex-1 rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-3 py-2 font-extrabold text-[#351114]" />
      <span className="text-xs font-bold text-[var(--dim)]">{count} صنف</span>
      <input aria-label={`ترتيب قسم ${cat.name}`} value={order} onChange={(e) => setOrder(e.target.value)} inputMode="numeric"
        className="w-16 rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-2 py-2 text-center font-bold text-[#351114]" />
      <button type="button" disabled={busy} className={btnSoft}
        onClick={() => onSave(name, cat.slug, Math.max(0, parseInt(order, 10) || 0))}>حفظ</button>
      <button type="button" disabled={busy} aria-label={`احذف قسم ${cat.name}`} onClick={onDelete}
        className="rounded-full bg-[#f6d7d2] px-3 py-2 text-sm font-extrabold text-[#a90f1d] disabled:opacity-50">حذف</button>
    </li>
  );
}

function TrayAdmin({ data }: { data: Menu }) {
  const invalidate = useInvalidate();
  const [msg, setMsg] = useState("");
  const save = useMutation({
    mutationFn: (args: Parameters<typeof api.saveTrayOption>[0]) => api.saveTrayOption(args),
    onSuccess: () => { setMsg("اتحفظ"); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحفظ"),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteTrayOption({ id }),
    onSuccess: () => { setMsg("اتحذف"); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحذف"),
  });
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newKind, setNewKind] = useState<"base" | "component">("component");
  return (
    <section className="rounded-3xl bg-[var(--surface)] p-4 shadow">
      <h2 className="font-ruqaa text-lg font-bold text-[var(--accent)]">مكونات «شكّل صنيتك» وأسعارها</h2>
      <p className="mt-1 text-sm font-bold text-[var(--dim)]">إنت اللي بتحدد المكونات المتاحة وسعر كل مكوّن وقاعدة بالجنيه، والزبون يختار فتتراكم فوق صينيته ويتحسب الإجمالي من أسعارك فورًا.</p>
      {msg && <p role="status" className="mt-1 text-sm font-bold text-[var(--accent)]">{msg}</p>}
      {(["base", "component"] as const).map((kind) => (
        <div key={kind} className="mt-4">
          <h3 className="font-extrabold">{kind === "base" ? "قواعد الصينية" : "المكونات"}</h3>
          <ul>
            {data.trayOptions.filter((t) => t.kind === kind).map((t) => (
              <TrayRow key={t.id} opt={t} busy={save.isPending || del.isPending}
                onSave={(n, p, av) => save.mutate({ id: t.id, kind, name: n, price: p, available: av, sortOrder: t.sortOrder })}
                onDelete={() => del.mutate(t.id)} />
            ))}
          </ul>
        </div>
      ))}
      <form className="mt-4 grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--border)]/25 p-4 sm:grid-cols-[auto_1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim() || newPrice.trim() === "") return setMsg("اكتب الاسم والسعر");
          save.mutate({ id: null, kind: newKind, name: newName, price: Math.max(0, parseInt(newPrice, 10) || 0), available: true, sortOrder: data.trayOptions.length });
          setNewName(""); setNewPrice("");
        }}>
        <label className="text-sm font-extrabold">النوع
          <select value={newKind} onChange={(e) => setNewKind(e.target.value as "base" | "component")} className={`${inputCls} mt-1`}>
            <option value="component">مكوّن</option><option value="base">قاعدة</option>
          </select></label>
        <label className="text-sm font-extrabold">الاسم
          <input {...FIELDS.saveTrayOption.name} value={newName} onChange={(e) => setNewName(e.target.value)} className={`${inputCls} mt-1`} /></label>
        <label className="text-sm font-extrabold">السعر بالجنيه
          <input value={newPrice} onChange={(e) => setNewPrice(e.target.value)} inputMode="numeric" className={`${inputCls} mt-1`} /></label>
        <button type="submit" disabled={save.isPending} className={`${btnGold} self-end`}>ضيف</button>
      </form>
    </section>
  );
}

function TrayRow({ opt, onSave, onDelete, busy }: {
  opt: Menu["trayOptions"][number];
  onSave: (name: string, price: number, available: boolean) => void; onDelete: () => void; busy: boolean;
}) {
  const [name, setName] = useState(opt.name);
  const [price, setPrice] = useState(String(opt.price));
  const [available, setAvailable] = useState(opt.available);
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-[var(--border)]/70 py-2.5 last:border-0">
      <input aria-label={`اسم ${opt.name}`} value={name} onChange={(e) => setName(e.target.value)}
        className="min-w-36 flex-1 rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-3 py-2 font-extrabold text-[#351114]" />
      <input aria-label={`سعر ${opt.name}`} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric"
        className="w-24 rounded-xl border border-[var(--border)] bg-[#fff8ea]/80 px-2 py-2 text-center font-bold text-[#351114]" />
      <label className="flex items-center gap-1 text-xs font-bold">
        <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="h-4 w-4 accent-[#b51222]" />
        متوفر</label>
      <button type="button" disabled={busy} className={btnSoft}
        onClick={() => onSave(name, Math.max(0, parseInt(price, 10) || 0), available)}>حفظ</button>
      <button type="button" disabled={busy} aria-label={`احذف ${opt.name}`} onClick={onDelete}
        className="rounded-full bg-[#f6d7d2] px-3 py-2 text-sm font-extrabold text-[#a90f1d] disabled:opacity-50">حذف</button>
    </li>
  );
}

function SettingsAdmin({ data }: { data: Menu }) {
  const invalidate = useInvalidate();
  const [tagline, setTagline] = useState(data.info.tagline);
  const [hotline, setHotline] = useState(data.info.hotline);
  const [phones, setPhones] = useState(data.info.phones.join("\n"));
  const [branches, setBranches] = useState(data.info.branches.join("\n"));
  const [msg, setMsg] = useState("");
  const save = useMutation({
    mutationFn: () => api.saveSettings({
      tagline, hotline,
      phones: phones.split("\n").map((s) => s.trim()).filter(Boolean),
      branches: branches.split("\n").map((s) => s.trim()).filter(Boolean),
    }),
    onSuccess: () => { setMsg("اتحفظت الإعدادات وظهرت في الموقع"); invalidate(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الحفظ"),
  });
  return (
    <section className="rounded-3xl bg-[var(--surface)] p-4 shadow">
      <h2 className="font-ruqaa text-lg font-bold text-[var(--accent)]">إعدادات الموقع</h2>
      {msg && <p role="status" className="mt-1 text-sm font-bold text-[var(--accent)]">{msg}</p>}
      <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="text-sm font-extrabold">الشعار / الوصف
          <input {...FIELDS.saveSettings.tagline} value={tagline} onChange={(e) => setTagline(e.target.value)} className={`${inputCls} mt-1`} /></label>
        <label className="text-sm font-extrabold">الهوت لاين
          <input {...FIELDS.saveSettings.hotline} value={hotline} onChange={(e) => setHotline(e.target.value)} dir="ltr" className={`${inputCls} mt-1 text-left`} /></label>
        <label className="text-sm font-extrabold">أرقام التواصل (رقم في كل سطر)
          <textarea value={phones} onChange={(e) => setPhones(e.target.value)} rows={4} dir="ltr" className={`${inputCls} mt-1 text-left`} /></label>
        <label className="text-sm font-extrabold">الفروع (فرع في كل سطر)
          <textarea value={branches} onChange={(e) => setBranches(e.target.value)} rows={4} className={`${inputCls} mt-1`} /></label>
        <button type="submit" disabled={save.isPending} className={btnGold}>
          {save.isPending ? "جارٍ الحفظ…" : "احفظ الإعدادات"}</button>
      </form>
    </section>
  );
}
