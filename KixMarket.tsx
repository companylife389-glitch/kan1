import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { Store, Plus, Search, ArrowRight, Heart, Share2, MessageCircle, Trash2, Camera, BadgeCheck, Package, X, Star, Clock, ShoppingBag, Banknote, Copy, Check, Pencil, ShieldAlert, Send, Wallet, Landmark, CreditCard, Eye, EyeOff, Truck, Receipt, ImagePlus, Zap } from 'lucide-react';
import { supabase } from './supabase';

// ============ KIX Market (Supabase) ============
// Payments are DIRECT between buyer and seller (card / InstaPay / wallet / bank transfer, or cash on delivery).
// KIX never touches the money: the seller lists where to send it, the buyer transfers outside the app, attaches the receipt
// and the seller confirms. Every order has its own private chat (text + pictures) between the two sides.
type PayKind = 'card' | 'instapay' | 'wallet' | 'bank';
type PayMethod = { k: PayKind; label: string; value: string; holder: string };
type Brand = { id: string; owner_id: string; name: string; tagline: string; description: string; category: string; city: string; logo: string | null; cover: string | null; show_in_bio: boolean; verified: boolean; created_at: string; pay_methods: PayMethod[] | null };
type Product = { id: string; brand_id: string; owner_id: string; title: string; description: string; price: number; compare_price: number | null; currency: string; images: string[]; stock: number | null; active: boolean; drop_at: string | null; created_at: string };
type Review = { brand_id: string; user_id: string; rating: number; body: string; created_at: string };
type Order = { id: string; product_id: string; buyer_id: string; seller_id: string; qty: number; note: string; status: string; amount: number; currency: string; payment_method: string; payment_status: string; ship_name: string; ship_phone: string; ship_city: string; ship_address: string; proof_url: string | null; tracking: string | null; created_at: string };
type OMsg = { id: string; order_id: string; sender_id: string; body: string; image: string | null; created_at: string };
type T = (s: string) => string;
type Me = { id: string } | null;

const CATS = ['الكل', 'أزياء', 'إلكترونيات', 'جمال وعناية', 'أكل ومشروبات', 'منزل وديكور', 'هاند ميد', 'كتب وتعليم', 'رياضة', 'خدمات', 'أخرى'];
const FIELD = 'w-full rounded-2xl bg-white/[0.06] border border-white/10 px-4 py-3 text-[15px] text-white placeholder:text-gray-500 outline-none focus:border-violet-400/50';
const GRAD = 'bg-gradient-to-r from-violet-600 to-cyan-500';
const CARD = 'rounded-3xl bg-gray-900 border border-white/[0.06]';
const ST: Record<string, string> = { new: 'جديد', confirmed: 'تم التأكيد', shipped: 'تم الشحن', delivered: 'تم التسليم', cancelled: 'ملغي' };
const PS: Record<string, string> = { unpaid: 'بانتظار التحويل', pending: 'بانتظار تأكيد البائع', paid: 'تم استلام المبلغ', failed: 'لم يصل المبلغ', refunded: 'مسترد' };
const STEPS = ['new', 'confirmed', 'shipped', 'delivered'];
const NEXT: Record<string, string> = { new: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };
const KINDS: { k: PayKind; label: string; hint: string; Ic: typeof CreditCard }[] = [
  { k: 'card', label: 'كارت فيزا / ماستر', hint: 'رقم الكارت', Ic: CreditCard },
  { k: 'instapay', label: 'إنستاباي', hint: 'عنوان إنستاباي أو الرقم', Ic: Zap },
  { k: 'wallet', label: 'محفظة (فودافون كاش...)', hint: 'رقم المحفظة', Ic: Wallet },
  { k: 'bank', label: 'حساب بنكي', hint: 'رقم الحساب / IBAN', Ic: Landmark },
];
const uid8 = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const money = (n: number, c: string, t: T) => `${Number(n).toLocaleString()} ${c === 'EGP' ? t('ج.م') : c}`;
const digits = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const when = (iso: string) => { const d = new Date(iso); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
const pm = (b: Brand | undefined | null): PayMethod[] => (b && Array.isArray(b.pay_methods) ? b.pay_methods.filter(x => x && x.value) : []);
const off = (p: Product) => (p.compare_price && p.compare_price > p.price ? Math.round((1 - p.price / p.compare_price) * 100) : 0);
const RKEY = 'kix-mk-recent';
const readRecent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(v) ? v.slice(0, 12) : []; } catch { return []; } };
const pushRecent = (id: string) => { try { localStorage.setItem(RKEY, JSON.stringify([id, ...readRecent().filter(x => x !== id)].slice(0, 12))); } catch { /* storage blocked */ } };
const copyText = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };

function shrink(file: File, max: number): Promise<Blob> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d')?.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', 0.8);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    im.src = url;
  });
}
async function upImage(uid: string, file: File, max: number): Promise<string> {
  const blob = await shrink(file, max); const path = `${uid}/${uid8()}.jpg`;
  const { error } = await supabase.storage.from('market').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;
  return supabase.storage.from('market').getPublicUrl(path).data.publicUrl;
}

// Brand chip under the bio (own profile and other people's profiles).
const chipCache = new Map<string, Promise<Brand | null>>();
export function MyBrandChip({ uid }: { uid: string }) {
  const [b, setB] = useState<Brand | null>(null);
  useEffect(() => {
    let live = true;
    if (!chipCache.has(uid)) chipCache.set(uid, Promise.resolve(supabase.from('brands').select('*').eq('owner_id', uid).eq('show_in_bio', true).order('created_at').limit(1).maybeSingle()).then(r => (r.data as Brand | null) ?? null, () => null));
    chipCache.get(uid)!.then(x => { if (live) setB(x); });
    return () => { live = false; };
  }, [uid]);
  if (!b) return null;
  return (
    <button onClick={() => window.dispatchEvent(new CustomEvent('kix-open-market', { detail: b.id }))} className="mt-3 inline-flex items-center gap-2 ps-1 pe-3 py-1 rounded-full bg-gradient-to-r from-violet-600/20 to-cyan-500/15 border border-white/10 text-sm text-white active:scale-95">
      {b.logo ? <img src={b.logo} alt="" className="w-6 h-6 rounded-full object-cover" /> : <Store size={16} className="text-white ms-1" />}
      <span className="font-bold">{b.name}</span>{b.verified && <BadgeCheck size={15} className="text-cyan-300" />}
    </button>
  );
}

const BackBtn = ({ onClick, t }: { onClick: () => void; t: T }) => (
  <button onClick={onClick} className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white active:scale-90" aria-label={t('رجوع')}><ArrowRight size={19} className="rtl:rotate-0 ltr:rotate-180" /></button>
);
const IconBtn = ({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) => (
  <button onClick={onClick} aria-label={label} className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white active:scale-90">{children}</button>
);
const Chips = ({ v, set, t }: { v: string; set: (x: string) => void; t: T }) => (
  <div className="flex flex-wrap gap-2">{CATS.slice(1).map(x => <button key={x} onClick={() => set(x)} className={`px-3.5 py-1.5 rounded-full text-sm ${v === x ? GRAD + ' text-white' : 'bg-white/[0.06] text-gray-300'}`}>{t(x)}</button>)}</div>
);
const Pill = ({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue' }) => (
  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${tone === 'green' ? 'bg-emerald-500/15 text-emerald-300' : tone === 'amber' ? 'bg-amber-500/15 text-amber-300' : tone === 'red' ? 'bg-rose-500/15 text-rose-300' : tone === 'blue' ? 'bg-cyan-500/15 text-cyan-300' : 'bg-white/10 text-gray-300'}`}>{children}</span>
);
const Notice = ({ t }: { t: T }) => (
  <div className="rounded-2xl bg-amber-500/10 border border-amber-400/20 p-3 flex gap-2.5 text-[12.5px] leading-relaxed text-amber-100/90">
    <ShieldAlert size={18} className="shrink-0 mt-0.5 text-amber-300" />
    <p>{t('KIX مش طرف في الدفع: التحويل بيتم مباشرة بينك وبين البائع. حوّل بس بعد ما تتأكد من البائع في الشات، وخلي إيصال التحويل معاك.')}</p>
  </div>
);
const Skeleton = () => (
  <div className="p-3 grid grid-cols-2 gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="rounded-3xl bg-gray-900 overflow-hidden animate-pulse"><div className="aspect-square bg-white/[0.05]" /><div className="p-3 space-y-2"><div className="h-3 w-1/2 rounded bg-white/[0.07]" /><div className="h-4 w-4/5 rounded bg-white/[0.07]" /><div className="h-4 w-1/3 rounded bg-white/[0.07]" /></div></div>)}</div>
);
function CopyBtn({ text, t }: { text: string; t: T }) {
  const [ok, setOk] = useState(false);
  return <button onClick={async () => { if (await copyText(text)) { setOk(true); window.setTimeout(() => setOk(false), 1500); } }} className="shrink-0 px-3 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold flex items-center gap-1.5 active:scale-95">{ok ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}{ok ? t('تم النسخ') : t('نسخ')}</button>;
}
function Viewer({ src, onClose }: { src: string; onClose: () => void }) {
  return <div className="fixed inset-0 z-[220] bg-black/90 flex items-center justify-center p-3" onClick={onClose}><img src={src} alt="" className="max-w-full max-h-full rounded-2xl object-contain" /><button className="absolute top-4 end-4 w-10 h-10 rounded-full bg-white/15 flex items-center justify-center" aria-label="close"><X size={20} className="text-white" /></button></div>;
}

// ---------- Seller payment methods editor ----------
function PayEditor({ list, onChange, t }: { list: PayMethod[]; onChange: (l: PayMethod[]) => void; t: T }) {
  const patch = (i: number, x: Partial<PayMethod>) => onChange(list.map((m, j) => (j === i ? { ...m, ...x } : m)));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><Banknote size={18} className="text-white" /><b className="text-white text-sm flex-1">{t('وسائل استلام الفلوس')}</b>
        {list.length < 5 && <button onClick={() => onChange([...list, { k: 'card', label: '', value: '', holder: '' }])} className="px-3 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold flex items-center gap-1 active:scale-95"><Plus size={14} />{t('أضف')}</button>}</div>
      <p className="text-xs text-gray-400 leading-relaxed">{t('العميل بيحوّل لك مباشرة من كارته أو محفظته. التطبيق مش طرف ومبيشوفش الفلوس. الأرقام دي بتظهر للعميل بس بعد ما يطلب.')}</p>
      {list.length === 0 && <p className="text-xs text-gray-500">{t('لو متضفتش وسيلة، العميل هيقدر يختار الدفع عند الاستلام فقط.')}</p>}
      {list.map((m, i) => (
        <div key={i} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">{KINDS.map(x => <button key={x.k} onClick={() => patch(i, { k: x.k })} className={`shrink-0 px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 ${m.k === x.k ? GRAD + ' text-white font-bold' : 'bg-white/[0.06] text-gray-300'}`}><x.Ic size={13} />{t(x.label)}</button>)}</div>
          <input className={FIELD} dir="ltr" inputMode="text" placeholder={t(KINDS.find(x => x.k === m.k)?.hint ?? '')} value={m.value} maxLength={60} onChange={e => patch(i, { value: digits(e.target.value) })} />
          <div className="flex gap-2">
            <input className={FIELD} placeholder={t('اسم صاحب الحساب')} value={m.holder} maxLength={40} onChange={e => patch(i, { holder: e.target.value })} />
            <button onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={t('حذف')} className="shrink-0 w-12 rounded-2xl bg-rose-500/15 text-rose-300 flex items-center justify-center active:scale-95"><Trash2 size={17} /></button>
          </div>
        </div>))}
    </div>
  );
}
const cleanPay = (l: PayMethod[]): PayMethod[] => l.filter(m => m.value.trim().length >= 4).map(m => ({ k: m.k, label: KINDS.find(x => x.k === m.k)?.label ?? '', value: m.value.trim(), holder: m.holder.trim() }));

// ---------- Create / edit brand ----------
function BrandForm({ t, me, brand, onBack, onSaved }: { t: T; me: Me; brand?: Brand; onBack: () => void; onSaved: (b: Brand) => void }) {
  const [name, setName] = useState(brand?.name ?? ''); const [tag, setTag] = useState(brand?.tagline ?? ''); const [city, setCity] = useState(brand?.city ?? ''); const [c, setC] = useState(brand?.category ?? 'أزياء');
  const [logo, setLogo] = useState(brand?.logo ?? ''); const [bio, setBio] = useState(brand?.show_in_bio ?? true); const [desc, setDesc] = useState(brand?.description ?? ''); const [pay, setPay] = useState<PayMethod[]>(pm(brand));
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const f = useRef<HTMLInputElement>(null);
  return (
    <div className="p-4 max-w-xl mx-auto space-y-4">
      <div className="flex items-center gap-3"><BackBtn onClick={onBack} t={t} /><h2 className="text-lg font-bold text-white">{brand ? t('تعديل البراند') : t('أنشئ براندك')}</h2></div>
      <button onClick={() => f.current?.click()} className="mx-auto w-28 h-28 rounded-[28px] bg-gradient-to-br from-violet-600/25 to-cyan-500/15 border border-white/10 flex items-center justify-center overflow-hidden active:scale-95">
        {logo ? <img src={logo} alt="" className="w-full h-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-gray-300 text-xs"><Camera size={24} className="text-white" />{t('شعار البراند')}</span>}
      </button>
      <input ref={f} type="file" accept="image/*" hidden onChange={async e => { const x = e.target.files?.[0]; e.target.value = ''; if (x && me) { try { setLogo(await upImage(me.id, x, 400)); } catch { setErr(t('تعذر رفع الصورة')); } } }} />
      <input className={FIELD} placeholder={t('اسم البراند')} value={name} maxLength={32} onChange={e => setName(e.target.value)} />
      <input className={FIELD} placeholder={t('وصف قصير (شعارك)')} value={tag} maxLength={80} onChange={e => setTag(e.target.value)} />
      <textarea className={FIELD + ' min-h-[80px]'} placeholder={t('عن البراند، الشحن، الاستبدال...')} value={desc} maxLength={600} onChange={e => setDesc(e.target.value)} />
      <input className={FIELD} placeholder={t('المدينة')} value={city} maxLength={40} onChange={e => setCity(e.target.value)} />
      <Chips v={c} set={setC} t={t} />
      <PayEditor list={pay} onChange={setPay} t={t} />
      <label className="flex items-center gap-3 text-sm text-gray-200"><input type="checkbox" checked={bio} onChange={e => setBio(e.target.checked)} className="w-5 h-5 accent-violet-500" />{t('اعرض البراند في البايو')}</label>
      {err && <p className="text-rose-300 text-sm">{err}</p>}
      <button disabled={busy || name.trim().length < 2 || !me} onClick={async () => {
        if (!me) return; setBusy(true); setErr('');
        const row = { name: name.trim(), tagline: tag.trim(), description: desc.trim(), city: city.trim(), category: c, logo: logo || null, show_in_bio: bio, pay_methods: cleanPay(pay) };
        const q = brand ? supabase.from('brands').update(row).eq('id', brand.id) : supabase.from('brands').insert({ ...row, owner_id: me.id });
        const { data, error } = await q.select('*').single();
        setBusy(false); if (error || !data) { setErr(t('تعذر حفظ البراند')); return; } chipCache.delete(me.id); onSaved(data as Brand);
      }} className={`w-full py-3.5 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40 active:scale-[0.98]`}>{busy ? '...' : brand ? t('حفظ التعديلات') : t('إنشاء البراند')}</button>
    </div>
  );
}

// ---------- Create / edit product ----------
function ProductForm({ t, me, brand, product, onBack, onSaved }: { t: T; me: Me; brand: string; product?: Product; onBack: () => void; onSaved: (p: Product) => void }) {
  const [title, setTitle] = useState(product?.title ?? ''); const [price, setPrice] = useState(product ? String(product.price) : ''); const [old, setOld] = useState(product?.compare_price ? String(product.compare_price) : '');
  const [desc, setDesc] = useState(product?.description ?? ''); const [imgs, setImgs] = useState<string[]>(product?.images ?? []); const [stock, setStock] = useState(product?.stock == null ? '' : String(product.stock));
  const [drop, setDrop] = useState(product?.drop_at ? new Date(new Date(product.drop_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [up, setUp] = useState(false); const f = useRef<HTMLInputElement>(null);
  return (
    <div className="p-4 max-w-xl mx-auto space-y-4">
      <div className="flex items-center gap-3"><BackBtn onClick={onBack} t={t} /><h2 className="text-lg font-bold text-white">{product ? t('تعديل المنتج') : t('منتج جديد')}</h2></div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {imgs.map(u => <div key={u} className="relative shrink-0 w-24 h-24 rounded-2xl overflow-hidden"><img src={u} alt="" className="w-full h-full object-cover" /><button onClick={() => setImgs(a => a.filter(x => x !== u))} className="absolute top-1 end-1 w-6 h-6 rounded-full bg-black/60 flex items-center justify-center"><X size={13} className="text-white" /></button></div>)}
        {imgs.length < 6 && <button onClick={() => f.current?.click()} className="shrink-0 w-24 h-24 rounded-2xl bg-white/[0.05] border border-dashed border-white/15 flex flex-col items-center justify-center gap-1 text-gray-300 text-xs active:scale-95">{up ? '...' : <><Camera size={22} className="text-white" />{t('صورة')}</>}</button>}
      </div>
      <input ref={f} type="file" accept="image/*" hidden onChange={async e => { const x = e.target.files?.[0]; e.target.value = ''; if (x && me) { setUp(true); try { const u = await upImage(me.id, x, 1000); setImgs(a => [...a, u].slice(0, 6)); } catch { setErr(t('تعذر رفع الصورة')); } setUp(false); } }} />
      <input className={FIELD} placeholder={t('اسم المنتج')} value={title} maxLength={80} onChange={e => setTitle(e.target.value)} />
      <div className="flex gap-2">
        <input className={FIELD} inputMode="decimal" placeholder={t('السعر (ج.م)')} value={price} onChange={e => setPrice(digits(e.target.value).replace(/[^\d.]/g, ''))} />
        <input className={FIELD} inputMode="decimal" placeholder={t('السعر قبل الخصم (اختياري)')} value={old} onChange={e => setOld(digits(e.target.value).replace(/[^\d.]/g, ''))} />
      </div>
      <input className={FIELD} inputMode="numeric" placeholder={t('الكمية (فارغ = مفتوح)')} value={stock} onChange={e => setStock(digits(e.target.value).replace(/\D/g, ''))} />
      <textarea className={FIELD + ' min-h-[96px]'} placeholder={t('وصف المنتج')} value={desc} maxLength={800} onChange={e => setDesc(e.target.value)} />
      <label className="block text-sm text-gray-300">{t('إطلاق مؤقت (Drop) - اختياري')}<input type="datetime-local" className={FIELD + ' mt-1'} value={drop} onChange={e => setDrop(e.target.value)} /></label>
      {err && <p className="text-rose-300 text-sm">{err}</p>}
      <button disabled={busy || up || title.trim().length < 2 || !(Number(price) > 0) || !me} onClick={async () => {
        if (!me) return; setBusy(true); setErr('');
        const row = { title: title.trim(), description: desc.trim(), price: Number(price), compare_price: Number(old) > Number(price) ? Number(old) : null, images: imgs, stock: stock === '' ? null : Number(stock), drop_at: drop ? new Date(drop).toISOString() : null };
        const q = product ? supabase.from('products').update(row).eq('id', product.id) : supabase.from('products').insert({ ...row, brand_id: brand, owner_id: me.id });
        const { data, error } = await q.select('*').single();
        setBusy(false); if (error || !data) { setErr(t('تعذر نشر المنتج')); return; } onSaved(data as Product);
      }} className={`w-full py-3.5 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40 active:scale-[0.98]`}>{busy ? '...' : product ? t('حفظ التعديلات') : t('نشر المنتج')}</button>
    </div>
  );
}

// ---------- Checkout (creates the order, then opens it so the buyer sees where to transfer) ----------
function Checkout({ t, me, p, brand, onClose, onDone }: { t: T; me: NonNullable<Me>; p: Product; brand: Brand | undefined; onClose: () => void; onDone: (orderId: string) => void }) {
  const methods = pm(brand);
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem('kix-mk-ship') || '{}') as Record<string, string>; } catch { return {} as Record<string, string>; } }, []);
  const [qty, setQty] = useState(1); const [name, setName] = useState(saved.name ?? ''); const [phone, setPhone] = useState(saved.phone ?? ''); const [city, setCity] = useState(saved.city ?? ''); const [addr, setAddr] = useState(saved.addr ?? ''); const [note, setNote] = useState('');
  const [pay, setPay] = useState<'cod' | 'transfer'>(methods.length ? 'transfer' : 'cod'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const max = p.stock === null ? 50 : Math.min(50, p.stock);
  const ph = digits(phone.replace(/\s/g, ''));
  const ok = name.trim().length >= 3 && /^(\+?20|0)?1\d{9}$/.test(ph) && city.trim().length >= 2 && addr.trim().length >= 6;
  const submit = async () => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.from('orders').insert({ product_id: p.id, buyer_id: me.id, seller_id: p.owner_id, qty, note: note.trim(), payment_method: pay, ship_name: name.trim(), ship_phone: ph, ship_city: city.trim(), ship_address: addr.trim() }).select('id').single();
    setBusy(false);
    if (error || !data) { setErr(/stock/i.test(error?.message ?? '') ? t('الكمية غير متوفرة') : t('تعذر إنشاء الطلب')); return; }
    try { localStorage.setItem('kix-mk-ship', JSON.stringify({ name: name.trim(), phone: ph, city: city.trim(), addr: addr.trim() })); } catch { /* storage blocked */ }
    onDone((data as { id: string }).id);
  };
  return (
    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-black/60" onClick={onClose}>
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl bg-gray-900 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h3 className="flex-1 text-lg font-bold text-white">{t('إتمام الطلب')}</h3><button onClick={onClose} className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center" aria-label={t('إغلاق')}><X size={17} className="text-white" /></button></div>
        <div className="flex items-center justify-between text-white"><span className="font-bold truncate">{p.title}</span>
          <span className="flex items-center gap-3"><button onClick={() => setQty(q => Math.max(1, q - 1))} className="w-8 h-8 rounded-full bg-white/10 text-lg">−</button><b>{qty}</b><button onClick={() => setQty(q => Math.min(max, q + 1))} className="w-8 h-8 rounded-full bg-white/10 text-lg">+</button></span></div>
        <input className={FIELD} placeholder={t('الاسم بالكامل')} value={name} onChange={e => setName(e.target.value)} />
        <input className={FIELD} inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" value={phone} onChange={e => setPhone(e.target.value)} />
        <input className={FIELD} placeholder={t('المدينة')} value={city} onChange={e => setCity(e.target.value)} />
        <input className={FIELD} placeholder={t('العنوان بالتفصيل')} value={addr} onChange={e => setAddr(e.target.value)} />
        <input className={FIELD} placeholder={t('ملاحظة (اختياري)')} value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          {([['transfer', Send, 'تحويل مباشر للبائع'], ['cod', Banknote, 'الدفع عند الاستلام']] as const).map(([k, Ic, l]) => (
            <button key={k} disabled={k === 'transfer' && methods.length === 0} onClick={() => setPay(k)} className={`py-3 rounded-2xl flex flex-col items-center gap-1 text-sm disabled:opacity-40 ${pay === k ? GRAD + ' text-white font-bold' : 'bg-white/[0.06] text-gray-300'}`}><Ic size={20} className="text-white" />{t(l)}</button>))}
        </div>
        {pay === 'transfer' && <Notice t={t} />}
        {pay === 'transfer' && <p className="text-xs text-gray-400">{t('بعد تأكيد الطلب هتشوف بيانات تحويل البائع، وتبعت له إيصال التحويل في شات الطلب.')}</p>}
        {methods.length === 0 && <p className="text-xs text-gray-400">{t('البائع لم يضف وسيلة تحويل. تقدر تتواصل معاه أو تختار الدفع عند الاستلام.')}</p>}
        <div className="flex justify-between text-white font-extrabold text-lg"><span>{t('الإجمالي')}</span><span>{money(p.price * qty, p.currency, t)}</span></div>
        {err && <p className="text-rose-300 text-sm">{err}</p>}
        <button disabled={!ok || busy} onClick={submit} className={`w-full py-3.5 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40 active:scale-[0.98]`}>{busy ? '...' : t('تأكيد الطلب')}</button>
      </div>
    </div>
  );
}

// ---------- One order: payment instructions + receipt + private chat ----------
function OrderView({ t, me, id, onBack, onChat }: { t: T; me: NonNullable<Me>; id: string; onBack: () => void; onChat: (ownerId: string) => void }) {
  const [o, setO] = useState<Order | null>(null); const [p, setP] = useState<Product | null>(null); const [b, setB] = useState<Brand | null>(null); const [msgs, setMsgs] = useState<OMsg[]>([]);
  const [txt, setTxt] = useState(''); const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const [view, setView] = useState(''); const [track, setTrack] = useState('');
  const fRef = useRef<HTMLInputElement>(null); const rRef = useRef<HTMLInputElement>(null); const endRef = useRef<HTMLDivElement>(null);
  const isSeller = !!o && o.seller_id === me.id;
  const load = useCallback(async () => {
    const { data } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
    const ord = data as Order | null; if (!ord) return; setO(ord); setTrack(x => x || ord.tracking || '');
    const [pp, mm] = await Promise.all([supabase.from('products').select('*').eq('id', ord.product_id).maybeSingle(), supabase.from('order_messages').select('*').eq('order_id', id).order('created_at').limit(300)]);
    const prod = pp.data as Product | null; setP(prod); setMsgs((mm.data ?? []) as OMsg[]);
    if (prod) { const bb = await supabase.from('brands').select('*').eq('id', prod.brand_id).maybeSingle(); setB(bb.data as Brand | null); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel('order-' + id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_messages', filter: `order_id=eq.${id}` }, pl => setMsgs(a => (a.some(x => x.id === (pl.new as OMsg).id) ? a : [...a, pl.new as OMsg])))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, pl => setO(x => (x ? { ...x, ...(pl.new as Order) } : x)))
      .subscribe();
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 20000);
    return () => { window.clearInterval(poll); void supabase.removeChannel(ch); };
  }, [id, load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const say = async (body: string, image?: string) => {
    const { data, error } = await supabase.from('order_messages').insert({ order_id: id, sender_id: me.id, body, image: image ?? null }).select('*').single();
    if (error || !data) { setNote(t('تعذر الإرسال')); return false; }
    setMsgs(a => (a.some(x => x.id === (data as OMsg).id) ? a : [...a, data as OMsg])); return true;
  };
  const patch = async (row: Partial<Order>, msg?: string) => {
    setBusy(true); setNote('');
    const { error } = await supabase.from('orders').update(row).eq('id', id);
    if (error) setNote(t('تعذر التحديث')); else { setO(x => (x ? { ...x, ...row } : x)); if (msg) await say(msg); }
    setBusy(false);
  };
  const sendText = async () => { const v = txt.trim(); if (!v) return; setTxt(''); if (!(await say(v))) setTxt(v); };
  const sendPic = async (file: File, asReceipt: boolean) => {
    setBusy(true); setNote('');
    try {
      const u = await upImage(me.id, file, 1400);
      if (asReceipt) { const { error } = await supabase.from('orders').update({ proof_url: u, payment_status: 'pending' }).eq('id', id); if (error) throw error; setO(x => (x ? { ...x, proof_url: u, payment_status: 'pending' } : x)); await say(t('📎 بعت إيصال التحويل. من فضلك أكد الاستلام.'), u); }
      else await say('', u);
    } catch { setNote(t('تعذر رفع الصورة')); }
    setBusy(false);
  };

  if (!o) return <div className="p-4 max-w-xl mx-auto"><BackBtn onClick={onBack} t={t} /><p className="text-center text-gray-400 py-16">...</p></div>;
  const methods = pm(b); const other = isSeller ? o.buyer_id : o.seller_id; const step = STEPS.indexOf(o.status);
  const needsPay = o.payment_method !== 'cod' && o.status !== 'cancelled';
  const nextSt = NEXT[o.status];
  return (
    <div className="max-w-xl mx-auto p-4 space-y-3">
      <div className="flex items-center gap-3"><BackBtn onClick={onBack} t={t} /><h2 className="flex-1 text-lg font-bold text-white truncate">{p?.title ?? '...'} × {o.qty}</h2><span className="font-extrabold kan-gradient-text">{money(o.amount, o.currency, t)}</span></div>
      <div className="flex flex-wrap gap-1.5">
        <Pill tone={o.status === 'cancelled' ? 'red' : o.status === 'delivered' ? 'green' : 'blue'}>{t(ST[o.status] ?? o.status)}</Pill>
        <Pill tone={o.payment_status === 'paid' ? 'green' : o.payment_status === 'failed' ? 'red' : 'amber'}>{o.payment_method === 'cod' ? t('عند الاستلام') : t(PS[o.payment_status] ?? o.payment_status)}</Pill>
        <span className="text-[11px] text-gray-500 self-center">{when(o.created_at)}</span>
      </div>
      {o.status !== 'cancelled' && (
        <div className={`${CARD} p-4`}>
          <div className="flex items-center">{STEPS.map((s, i) => (
            <div key={s} className="flex-1 flex flex-col items-center gap-1.5 relative">
              <span className={`z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs ${i <= step ? GRAD + ' text-white' : 'bg-white/10 text-gray-500'}`}>{i < step ? <Check size={14} /> : i === 2 ? <Truck size={14} /> : i + 1}</span>
              <span className={`text-[10.5px] ${i <= step ? 'text-white' : 'text-gray-500'}`}>{t(ST[s])}</span>
              {i > 0 && <span className={`absolute top-3.5 h-0.5 w-full end-1/2 ${i <= step ? 'bg-cyan-400/60' : 'bg-white/10'}`} />}
            </div>))}</div>
          {o.tracking && <p className="mt-3 text-xs text-gray-300 flex items-center gap-2"><Truck size={14} className="text-cyan-300" />{o.tracking}</p>}
        </div>)}

      {needsPay && !isSeller && o.payment_status !== 'paid' && (
        <div className={`${CARD} p-4 space-y-3`}>
          <div className="flex items-center gap-2 text-white font-bold"><Send size={18} />{t('حوّل المبلغ للبائع')}<span className="ms-auto kan-gradient-text">{money(o.amount, o.currency, t)}</span></div>
          {methods.length === 0 && <p className="text-sm text-gray-400">{t('البائع لسه مضافش بيانات تحويل. اسأله في الشات تحت.')}</p>}
          {methods.map((m, i) => { const K = KINDS.find(x => x.k === m.k); const Ic = K?.Ic ?? CreditCard; return (
            <div key={i} className="rounded-2xl bg-white/[0.05] p-3 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Ic size={19} className="text-white" /></span>
              <div className="min-w-0 flex-1"><div className="text-xs text-gray-400">{t(K?.label ?? '')}{m.holder ? ` · ${m.holder}` : ''}</div><div dir="ltr" className="text-[15px] font-bold text-white tracking-wide truncate text-start">{m.value}</div></div>
              <CopyBtn text={m.value} t={t} /></div>); })}
          <Notice t={t} />
          <input ref={rRef} type="file" accept="image/*" hidden onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void sendPic(x, true); }} />
          {o.proof_url && <button onClick={() => setView(o.proof_url!)} className="w-full rounded-2xl overflow-hidden border border-white/10 active:scale-[0.99]"><img src={o.proof_url} alt="" className="w-full max-h-48 object-cover" /></button>}
          <button disabled={busy} onClick={() => rRef.current?.click()} className={`w-full py-3.5 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40 flex items-center justify-center gap-2 active:scale-[0.98]`}><Receipt size={18} />{o.proof_url ? t('غيّر إيصال التحويل') : t('حوّلت. ارفع الإيصال')}</button>
          {o.payment_status === 'failed' && <p className="text-xs text-rose-300">{t('البائع بيقول المبلغ موصلش. راجع التحويل وابعت الإيصال تاني أو كلمه في الشات.')}</p>}
        </div>)}

      {needsPay && isSeller && o.payment_status !== 'paid' && (
        <div className={`${CARD} p-4 space-y-3`}>
          <div className="flex items-center gap-2 text-white font-bold"><Receipt size={18} />{t('إيصال العميل')}</div>
          {o.proof_url ? <button onClick={() => setView(o.proof_url!)} className="w-full rounded-2xl overflow-hidden border border-white/10"><img src={o.proof_url} alt="" className="w-full max-h-56 object-cover" /></button> : <p className="text-sm text-gray-400">{t('العميل لسه مبعتش إيصال التحويل.')}</p>}
          <p className="text-xs text-gray-400">{t('تأكد إن المبلغ وصل فعلًا على حسابك قبل ما تأكد.')}</p>
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => patch({ payment_status: 'paid', status: o.status === 'new' ? 'confirmed' : o.status }, t('✅ تم استلام المبلغ. جاري تجهيز الطلب.'))} className={`flex-1 py-3 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40`}>{t('استلمت المبلغ')}</button>
            <button disabled={busy} onClick={() => patch({ payment_status: 'failed' }, t('⚠️ المبلغ لم يصل بعد. راجع التحويل من فضلك.'))} className="px-4 py-3 rounded-2xl bg-rose-500/15 text-rose-300 font-bold disabled:opacity-40">{t('لم يصل')}</button></div>
        </div>)}

      <div className={`${CARD} p-4 text-xs text-gray-300 space-y-1`}>
        <div className="font-bold text-white text-sm mb-1">{isSeller ? t('بيانات العميل') : t('بيانات الشحن')}</div>
        <p>{o.ship_name} · <span dir="ltr">{o.ship_phone}</span></p><p>{o.ship_city} · {o.ship_address}</p>{o.note && <p className="text-gray-400">{o.note}</p>}
      </div>

      {isSeller && !['cancelled', 'delivered'].includes(o.status) && (
        <div className={`${CARD} p-4 space-y-2`}>
          <input className={FIELD} placeholder={t('ملاحظة الشحن / رقم التتبع')} value={track} maxLength={120} onChange={e => setTrack(e.target.value)} />
          <div className="flex gap-2">
            {nextSt && <button disabled={busy} onClick={() => patch({ status: nextSt, tracking: track.trim() }, '📦 ' + t(ST[nextSt]) + (track.trim() ? ` · ${track.trim()}` : ''))} className={`flex-1 py-3 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40`}>{t(ST[nextSt])}</button>}
            {o.payment_status !== 'paid' && <button disabled={busy} onClick={() => patch({ status: 'cancelled' }, t('تم إلغاء الطلب'))} className="px-4 py-3 rounded-2xl bg-rose-500/15 text-rose-300 text-sm font-bold disabled:opacity-40">{t('إلغاء')}</button>}
          </div></div>)}
      {!isSeller && ['new', 'confirmed'].includes(o.status) && o.payment_status !== 'paid' && <button disabled={busy} onClick={() => patch({ status: 'cancelled' }, t('تم إلغاء الطلب'))} className="w-full py-3 rounded-2xl bg-rose-500/10 text-rose-300 text-sm font-bold disabled:opacity-40">{t('إلغاء الطلب')}</button>}
      {note && <p className="text-amber-300 text-sm">{note}</p>}

      <div className={`${CARD} overflow-hidden`}>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-white/[0.06]"><MessageCircle size={17} className="text-white" /><b className="flex-1 text-white text-sm">{isSeller ? t('شات مع العميل') : t('شات مع البائع')}</b>
          <button onClick={() => onChat(other)} className="text-xs text-cyan-300 font-bold active:scale-95">{t('فتح المحادثة الخاصة')}</button></div>
        <div className="max-h-80 min-h-[7rem] overflow-y-auto p-3 space-y-2">
          {msgs.length === 0 && <p className="text-center text-xs text-gray-500 py-6">{t('ابدأ الكلام عن الطلب: التحويل، الشحن، أي سؤال.')}</p>}
          {msgs.map(m => { const mine = m.sender_id === me.id; return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? GRAD + ' text-white' : 'bg-white/10 text-white'}`}>
                {m.image && <button onClick={() => setView(m.image!)} className="block mb-1"><img src={m.image} alt="" className="rounded-xl max-h-44 object-cover" /></button>}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                <span className="block text-[10px] opacity-60 mt-0.5">{when(m.created_at)}</span></div></div>); })}
          <div ref={endRef} />
        </div>
        <div className="flex items-center gap-2 p-2.5 border-t border-white/[0.06]">
          <input ref={fRef} type="file" accept="image/*" hidden onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void sendPic(x, false); }} />
          <button onClick={() => fRef.current?.click()} aria-label={t('صورة')} className="w-10 h-10 shrink-0 rounded-full bg-white/10 flex items-center justify-center active:scale-90"><ImagePlus size={18} className="text-white" /></button>
          <input value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void sendText(); }} maxLength={1000} placeholder={t('اكتب رسالة...')} className="flex-1 min-w-0 rounded-full bg-white/[0.07] px-4 py-2.5 text-[15px] text-white placeholder:text-gray-500 outline-none" />
          <button disabled={!txt.trim()} onClick={() => void sendText()} aria-label={t('إرسال')} className={`w-10 h-10 shrink-0 rounded-full ${GRAD} flex items-center justify-center disabled:opacity-40 active:scale-90`}><Send size={17} className="text-white rtl:-scale-x-100" /></button>
        </div></div>
      {view && <Viewer src={view} onClose={() => setView('')} />}
    </div>
  );
}

// ---------- Orders list (+ seller summary) ----------
function Orders({ t, me, onBack, onOpen }: { t: T; me: NonNullable<Me>; onBack: () => void; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Order[] | null>(null); const [titles, setTitles] = useState<Record<string, string>>({}); const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const load = useCallback(async () => {
    const { data } = await supabase.from('orders').select('*').or(`buyer_id.eq.${me.id},seller_id.eq.${me.id}`).order('created_at', { ascending: false }).limit(100);
    const os = (data ?? []) as Order[]; setRows(os);
    const ids = [...new Set(os.map(o => o.product_id))];
    if (ids.length) { const { data: ps } = await supabase.from('products').select('id,title').in('id', ids); setTitles(Object.fromEntries(((ps ?? []) as { id: string; title: string }[]).map(x => [x.id, x.title]))); }
  }, [me.id]);
  useEffect(() => { void load(); }, [load]);
  const list = (rows ?? []).filter(o => (mode === 'buy' ? o.buyer_id === me.id : o.seller_id === me.id));
  const sells = (rows ?? []).filter(o => o.seller_id === me.id);
  const stat = { fresh: sells.filter(o => o.status === 'new').length, wait: sells.filter(o => o.payment_status === 'pending').length, sum: sells.filter(o => o.payment_status === 'paid' || (o.payment_method === 'cod' && o.status === 'delivered')).reduce((a, o) => a + Number(o.amount), 0) };
  const cards: [string | number, string][] = [[stat.fresh, 'جديدة'], [stat.wait, 'بانتظار تأكيدك'], [money(stat.sum, 'EGP', t), 'المبيعات المؤكدة']];
  return (
    <div className="p-4 max-w-xl mx-auto space-y-3">
      <div className="flex items-center gap-3"><BackBtn onClick={onBack} t={t} /><h2 className="text-lg font-bold text-white">{t('الطلبات')}</h2></div>
      <div className="grid grid-cols-2 gap-2">{([['buy', 'طلباتي'], ['sell', 'الطلبات الواردة']] as const).map(([k, l]) => <button key={k} onClick={() => setMode(k)} className={`py-2 rounded-full text-sm ${mode === k ? GRAD + ' text-white font-bold' : 'bg-white/[0.06] text-gray-300'}`}>{t(l)}{k === 'sell' && stat.fresh + stat.wait > 0 ? ` (${stat.fresh + stat.wait})` : ''}</button>)}</div>
      {mode === 'sell' && sells.length > 0 && <div className="grid grid-cols-3 gap-2 text-center">{cards.map(([v, l]) => <div key={l} className={`${CARD} py-3 px-1`}><div className="text-white font-extrabold text-[15px] truncate">{v}</div><div className="text-[11px] text-gray-400 mt-0.5">{t(l)}</div></div>)}</div>}
      {rows === null && <p className="text-center text-gray-400 py-10">...</p>}
      {rows && list.length === 0 && <p className="text-center text-gray-400 py-10">{t('لا توجد طلبات')}</p>}
      {list.map(o => (
        <button key={o.id} onClick={() => onOpen(o.id)} className={`${CARD} w-full text-start p-4 space-y-2 active:scale-[0.99] transition-transform`}>
          <div className="flex items-center gap-2"><b className="flex-1 text-white truncate">{titles[o.product_id] ?? '...'} × {o.qty}</b><span className="font-extrabold kan-gradient-text">{money(o.amount, o.currency, t)}</span></div>
          <div className="flex flex-wrap gap-1.5 items-center"><Pill tone={o.status === 'cancelled' ? 'red' : o.status === 'delivered' ? 'green' : 'blue'}>{t(ST[o.status] ?? o.status)}</Pill>
            <Pill tone={o.payment_status === 'paid' ? 'green' : o.payment_status === 'failed' ? 'red' : 'amber'}>{o.payment_method === 'cod' ? t('عند الاستلام') : t(PS[o.payment_status] ?? o.payment_status)}</Pill>
            <span className="text-[11px] text-gray-500 ms-auto">{when(o.created_at)}</span></div>
          {mode === 'sell' && <p className="text-xs text-gray-400 truncate">{o.ship_name} · {o.ship_city}</p>}
        </button>))}
    </div>
  );
}

type View = { k: 'home' } | { k: 'brand'; id: string } | { k: 'brandForm'; id?: string } | { k: 'productForm'; brand: string; id?: string } | { k: 'product'; id: string } | { k: 'orders' } | { k: 'order'; id: string } | { k: 'saved' };

export default function KixMarket({ me, t, onChat, openBrand }: { me: Me; t: T; onChat: (ownerId: string) => void; openBrand?: string | null }) {
  const [brands, setBrands] = useState<Brand[]>([]); const [products, setProducts] = useState<Product[]>([]);
  const [follows, setFollows] = useState<{ brand_id: string; user_id: string }[]>([]); const [saved, setSaved] = useState<string[]>([]); const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const paid = typeof location !== 'undefined' && new URLSearchParams(location.search).has('kix_order');
  const [view, setView] = useState<View>(paid ? { k: 'orders' } : openBrand ? { k: 'brand', id: openBrand } : { k: 'home' });
  const [cat, setCat] = useState('الكل'); const [q, setQ] = useState(''); const [sort, setSort] = useState<'new' | 'low' | 'high'>('new'); const [onlyIn, setOnlyIn] = useState(false); const [onlyDeals, setOnlyDeals] = useState(false);
  const [buy, setBuy] = useState<Product | null>(null); const [toast, setToast] = useState(''); const [now, setNow] = useState(Date.now()); const [img, setImg] = useState(''); const [sure, setSure] = useState(false);
  const say = (s: string) => { setToast(s); window.setTimeout(() => setToast(''), 2200); };
  const go = (v: View) => { setView(v); setSure(false); try { window.scrollTo({ top: 0 }); } catch { /* ignore */ } };

  const load = useCallback(async () => {
    const [b, p, f, r] = await Promise.all([
      supabase.from('brands').select('*').order('created_at', { ascending: false }).limit(150),
      supabase.from('products').select('*').order('created_at', { ascending: false }).limit(300),
      supabase.from('brand_follows').select('brand_id,user_id').limit(3000),
      supabase.from('brand_reviews').select('*').order('created_at', { ascending: false }).limit(3000),
    ]);
    setBrands((b.data ?? []) as Brand[]); setProducts((p.data ?? []) as Product[]); setFollows((f.data ?? []) as { brand_id: string; user_id: string }[]); setReviews((r.data ?? []) as Review[]);
    if (me) { const s = await supabase.from('product_saves').select('product_id').eq('user_id', me.id); setSaved(((s.data ?? []) as { product_id: string }[]).map(x => x.product_id)); }
    setLoading(false);
  }, [me]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (openBrand) setView({ k: 'brand', id: openBrand }); }, [openBrand]);
  useEffect(() => { if (paid) history.replaceState(null, '', location.pathname); }, [paid]);
  useEffect(() => { const i = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(i); }, []);

  const brandOf = (id: string) => brands.find(b => b.id === id);
  const myBrand = me ? brands.find(b => b.owner_id === me.id) : undefined;
  const rating = (id: string) => { const rs = reviews.filter(r => r.brand_id === id); return rs.length ? { avg: rs.reduce((a, r) => a + r.rating, 0) / rs.length, n: rs.length } : null; };
  const dropLeft = (p: Product) => (p.drop_at ? new Date(p.drop_at).getTime() - now : 0);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const bo = (id: string) => brands.find(b => b.id === id);
    return products.filter(p => p.active && (cat === 'الكل' || bo(p.brand_id)?.category === cat) && (!onlyIn || p.stock !== 0) && (!onlyDeals || off(p) > 0) && (!s || p.title.toLowerCase().includes(s) || p.description.toLowerCase().includes(s) || (bo(p.brand_id)?.name ?? '').toLowerCase().includes(s)))
      .sort((a, b) => (sort === 'low' ? a.price - b.price : sort === 'high' ? b.price - a.price : +new Date(b.created_at) - +new Date(a.created_at)));
  }, [products, brands, cat, q, sort, onlyIn, onlyDeals]);

  const share = async (text: string) => {
    try { if (navigator.share) { await navigator.share({ title: 'KIX', text, url: location.origin + location.pathname }); return; } } catch { return; }
    if (await copyText(text + ' ' + location.origin + location.pathname)) say(t('تم نسخ الرابط'));
  };
  const toggleFollow = async (b: Brand) => {
    if (!me) return; const on = follows.some(x => x.brand_id === b.id && x.user_id === me.id);
    setFollows(a => (on ? a.filter(x => !(x.brand_id === b.id && x.user_id === me.id)) : [...a, { brand_id: b.id, user_id: me.id }]));
    if (on) await supabase.from('brand_follows').delete().eq('brand_id', b.id).eq('user_id', me.id); else await supabase.from('brand_follows').insert({ brand_id: b.id, user_id: me.id });
  };
  const toggleSave = async (p: Product) => {
    if (!me) return; const on = saved.includes(p.id);
    setSaved(a => (on ? a.filter(x => x !== p.id) : [...a, p.id]));
    if (on) await supabase.from('product_saves').delete().eq('product_id', p.id).eq('user_id', me.id); else await supabase.from('product_saves').insert({ product_id: p.id, user_id: me.id });
  };
  const Stars = ({ v }: { v: number }) => <span className="inline-flex">{[1, 2, 3, 4, 5].map(i => <Star key={i} size={14} className="text-amber-300" fill={i <= Math.round(v) ? '#fcd34d' : 'none'} />)}</span>;
  const Card = ({ p }: { p: Product }) => {
    const left = dropLeft(p); const b = brandOf(p.brand_id); const d = off(p);
    return (
      <button onClick={() => { pushRecent(p.id); go({ k: 'product', id: p.id }); }} className={`text-start ${CARD} overflow-hidden active:scale-[0.98] transition-transform`}>
        <div className="relative aspect-square bg-white/[0.04] flex items-center justify-center">{p.images[0] ? <img src={p.images[0]} alt="" decoding="async" className="w-full h-full object-cover" /> : <Package size={34} className="text-gray-500" />}
          {left > 0 && <span className="absolute top-2 start-2 px-2 py-0.5 rounded-full bg-black/60 text-[11px] text-white flex items-center gap-1"><Clock size={11} />{t('قريبًا')}</span>}
          {p.stock === 0 && <span className="absolute top-2 start-2 px-2 py-0.5 rounded-full bg-rose-500/80 text-[11px] text-white">{t('نفد')}</span>}
          {d > 0 && p.stock !== 0 && left <= 0 && <span className="absolute top-2 end-2 px-2 py-0.5 rounded-full bg-emerald-500/90 text-[11px] font-bold text-white">-{d}%</span>}
          {p.stock !== null && p.stock > 0 && p.stock <= 3 && <span className="absolute bottom-2 start-2 px-2 py-0.5 rounded-full bg-amber-500/90 text-[11px] font-bold text-black">{t('باقي')} {p.stock}</span>}</div>
        <div className="p-3"><div className="text-[13px] text-gray-400 truncate flex items-center gap-1">{b?.name}{b?.verified && <BadgeCheck size={12} className="text-cyan-300 shrink-0" />}</div><div className="text-[15px] font-bold text-white truncate">{p.title}</div>
          <div className="mt-1 flex items-baseline gap-2"><span className="text-[15px] font-extrabold kan-gradient-text">{money(p.price, p.currency, t)}</span>{d > 0 && <span className="text-xs text-gray-500 line-through">{Number(p.compare_price).toLocaleString()}</span>}</div></div>
      </button>
    );
  };

  let body: React.ReactNode;
  if (view.k === 'brandForm') {
    const eb = view.id ? brandOf(view.id) : undefined;
    body = <BrandForm t={t} me={me} brand={eb} onBack={() => go(eb ? { k: 'brand', id: eb.id } : { k: 'home' })} onSaved={b => { setBrands(a => [b, ...a.filter(x => x.id !== b.id)]); say(t('تم الحفظ')); go({ k: 'brand', id: b.id }); }} />;
  } else if (view.k === 'productForm') {
    const ep = view.id ? products.find(x => x.id === view.id) : undefined;
    body = <ProductForm t={t} me={me} brand={view.brand} product={ep} onBack={() => go(ep ? { k: 'product', id: ep.id } : { k: 'brand', id: view.brand })} onSaved={p => { setProducts(a => [p, ...a.filter(x => x.id !== p.id)]); go({ k: 'product', id: p.id }); }} />;
  } else if (view.k === 'orders' && me) body = <Orders t={t} me={me} onBack={() => go({ k: 'home' })} onOpen={id => go({ k: 'order', id })} />;
  else if (view.k === 'order' && me) body = <OrderView t={t} me={me} id={view.id} onBack={() => go({ k: 'orders' })} onChat={onChat} />;
  else if (view.k === 'saved') {
    const sp = products.filter(p => saved.includes(p.id) && p.active);
    body = (
      <div className="max-w-xl mx-auto"><div className="p-4 flex items-center gap-3"><BackBtn onClick={() => go({ k: 'home' })} t={t} /><h2 className="text-lg font-bold text-white">{t('المحفوظات')}</h2></div>
        <div className="p-3 grid grid-cols-2 gap-3">{sp.map(p => <Card key={p.id} p={p} />)}</div>
        {sp.length === 0 && <p className="text-center text-gray-400 text-sm py-10">{t('لسه محفظتش منتجات. اضغط على القلب في أي منتج.')}</p>}</div>
    );
  } else if (view.k === 'brand') {
    const b = brandOf(view.id);
    if (!b) body = <div className="p-6"><BackBtn onClick={() => go({ k: 'home' })} t={t} /></div>;
    else {
      const mine = me?.id === b.owner_id; const ps = products.filter(p => p.brand_id === b.id && (mine || p.active)); const fol = !!me && follows.some(x => x.brand_id === b.id && x.user_id === me.id); const fc = follows.filter(x => x.brand_id === b.id).length; const rt = rating(b.id);
      const myRev = me ? reviews.find(r => r.brand_id === b.id && r.user_id === me.id) : undefined; const revs = reviews.filter(r => r.brand_id === b.id && r.body).slice(0, 5);
      body = (
        <div className="max-w-xl mx-auto">
          <div className="p-4 flex items-center gap-3"><BackBtn onClick={() => go({ k: 'home' })} t={t} /><div className="flex-1" />
            {mine && <IconBtn onClick={() => go({ k: 'brandForm', id: b.id })} label={t('تعديل')}><Pencil size={17} className="text-white" /></IconBtn>}
            <IconBtn onClick={() => share(b.name)} label={t('مشاركة')}><Share2 size={18} className="text-white" /></IconBtn></div>
          <div className="px-4 flex flex-col items-center text-center">
            <div className="w-24 h-24 rounded-[28px] overflow-hidden bg-gradient-to-br from-violet-600/30 to-cyan-500/20 flex items-center justify-center">{b.logo ? <img src={b.logo} alt="" className="w-full h-full object-cover" /> : <Store size={36} className="text-white" />}</div>
            <h2 className="mt-3 text-xl font-extrabold text-white flex items-center gap-1.5">{b.name}{b.verified && <BadgeCheck size={18} className="text-cyan-300" />}</h2>
            {b.tagline && <p className="text-sm text-gray-300 mt-1">{b.tagline}</p>}
            {b.description && <p className="text-[13px] text-gray-400 mt-2 leading-relaxed whitespace-pre-wrap">{b.description}</p>}
            <div className="mt-2 text-xs text-gray-400 flex items-center gap-2 flex-wrap justify-center">{t(b.category)}{b.city ? ` · ${b.city}` : ''} · {fc} {t('متابع')} · {ps.length} {t('منتج')}{rt && <span className="flex items-center gap-1"><Stars v={rt.avg} />({rt.n})</span>}</div>
            {pm(b).length > 0 && <div className="mt-2 flex flex-wrap justify-center gap-1.5">{[...new Set(pm(b).map(m => m.k))].map(k => <Pill key={k}>{t(KINDS.find(x => x.k === k)?.label ?? '')}</Pill>)}<Pill>{t('الدفع عند الاستلام')}</Pill></div>}
            <div className="mt-4 flex gap-2 w-full">
              {mine ? <>
                <button onClick={() => go({ k: 'productForm', brand: b.id })} className={`flex-1 py-3 rounded-2xl font-bold text-white ${GRAD} flex items-center justify-center gap-2 active:scale-[0.98]`}><Plus size={18} />{t('أضف منتج')}</button>
                <button onClick={() => go({ k: 'orders' })} className="px-5 py-3 rounded-2xl bg-white/10 text-white active:scale-[0.98]" aria-label={t('الطلبات')}><ShoppingBag size={19} /></button></>
              : <>
                <button onClick={() => toggleFollow(b)} className={`flex-1 py-3 rounded-2xl font-bold active:scale-[0.98] ${fol ? 'bg-white/10 text-white' : 'text-white ' + GRAD}`}>{fol ? t('تتابعه') : t('متابعة')}</button>
                <button onClick={() => onChat(b.owner_id)} className="px-5 py-3 rounded-2xl bg-white/10 text-white active:scale-[0.98]" aria-label={t('مراسلة')}><MessageCircle size={19} /></button></>}
            </div>
          </div>
          <div className="p-3 grid grid-cols-2 gap-3 mt-2">{ps.map(p => <Card key={p.id} p={p} />)}</div>
          {ps.length === 0 && <p className="text-center text-gray-400 text-sm py-8">{t('لا توجد منتجات بعد')}</p>}
          {revs.length > 0 && <div className="m-4 space-y-2"><div className="text-sm font-bold text-white">{t('آراء العملاء')}</div>{revs.map((r, i) => <div key={i} className={`${CARD} p-3`}><Stars v={r.rating} /><p className="text-sm text-gray-200 mt-1">{r.body}</p></div>)}</div>}
          {!mine && me && <Review t={t} brand={b.id} me={me} mine={myRev} onSaved={async () => { await load(); say(t('تم حفظ تقييمك')); }} />}
        </div>
      );
    }
  } else if (view.k === 'product') {
    const p = products.find(x => x.id === view.id); const b = p ? brandOf(p.brand_id) : undefined;
    if (!p || !b) body = <div className="p-6"><BackBtn onClick={() => go({ k: 'home' })} t={t} /></div>;
    else {
      const mine = me?.id === p.owner_id; const sv = saved.includes(p.id); const left = dropLeft(p); const out = p.stock === 0; const d = off(p);
      const cd = left > 0 ? (left > 86400000 ? `${Math.floor(left / 86400000)} ${t('يوم')}` : `${Math.floor(left / 3600000)}:${String(Math.floor((left % 3600000) / 60000)).padStart(2, '0')}`) : '';
      const more = products.filter(x => x.brand_id === b.id && x.id !== p.id && x.active).slice(0, 6);
      body = (
        <div className="max-w-xl mx-auto">
          <div className="p-4 flex items-center gap-3"><BackBtn onClick={() => go({ k: 'brand', id: b.id })} t={t} /><div className="flex-1" />
            {mine ? <IconBtn onClick={() => go({ k: 'productForm', brand: b.id, id: p.id })} label={t('تعديل')}><Pencil size={17} className="text-white" /></IconBtn>
              : <IconBtn onClick={() => toggleSave(p)} label={t('حفظ')}><Heart size={18} className="text-white" fill={sv ? '#fff' : 'none'} /></IconBtn>}
            <IconBtn onClick={() => share(`${p.title} - ${money(p.price, p.currency, t)}`)} label={t('مشاركة')}><Share2 size={18} className="text-white" /></IconBtn></div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar px-4 snap-x">{(p.images.length ? p.images : ['']).map((u, i) => <button key={i} onClick={() => u && setImg(u)} className="snap-center shrink-0 w-[88%] aspect-square rounded-3xl overflow-hidden bg-gray-900 flex items-center justify-center">{u ? <img src={u} alt="" decoding="async" className="w-full h-full object-cover" /> : <Package size={48} className="text-gray-500" />}</button>)}</div>
          <div className="p-4 space-y-3">
            <button onClick={() => go({ k: 'brand', id: b.id })} className="flex items-center gap-2 text-sm text-gray-300">{b.logo ? <img src={b.logo} alt="" className="w-7 h-7 rounded-full object-cover" /> : <Store size={18} className="text-white" />}{b.name}{b.verified && <BadgeCheck size={14} className="text-cyan-300" />}</button>
            <h2 className="text-xl font-extrabold text-white">{p.title}</h2>
            <div className="flex items-baseline gap-3"><span className="text-2xl font-extrabold kan-gradient-text">{money(p.price, p.currency, t)}</span>{d > 0 && <><span className="text-sm text-gray-500 line-through">{Number(p.compare_price).toLocaleString()}</span><Pill tone="green">-{d}%</Pill></>}</div>
            <div className="text-xs text-gray-400">{p.stock === null ? t('متوفر') : p.stock > 0 ? `${t('متوفر')}: ${p.stock}` : t('نفد')}</div>
            {p.description && <p className="text-[15px] leading-relaxed text-gray-200 whitespace-pre-wrap">{p.description}</p>}
            {mine
              ? <div className="grid grid-cols-2 gap-2">
                <button onClick={async () => { const { error } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id); if (!error) setProducts(a => a.map(x => (x.id === p.id ? { ...x, active: !p.active } : x))); }} className="py-3.5 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-2 active:scale-[0.98]">{p.active ? <><EyeOff size={17} />{t('إخفاء')}</> : <><Eye size={17} />{t('إظهار')}</>}</button>
                <button onClick={async () => { if (!sure) { setSure(true); return; } await supabase.from('products').delete().eq('id', p.id); setProducts(a => a.filter(x => x.id !== p.id)); go({ k: 'brand', id: b.id }); }} className="py-3.5 rounded-2xl bg-rose-500/15 text-rose-300 font-bold flex items-center justify-center gap-2 active:scale-[0.98]"><Trash2 size={17} />{sure ? t('اضغط للتأكيد') : t('حذف')}</button></div>
              : <div className="space-y-2">
                <button disabled={out || left > 0 || !me || !p.active} onClick={() => setBuy(p)} className={`w-full py-3.5 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40 flex items-center justify-center gap-2 active:scale-[0.98]`}>{left > 0 ? <><Clock size={18} />{t('يفتح بعد')} {cd}</> : out ? t('نفد') : <><ShoppingBag size={18} />{t('اشترِ الآن')}</>}</button>
                <button onClick={() => onChat(b.owner_id)} className="w-full py-3 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-2 active:scale-[0.98]"><MessageCircle size={18} />{t('تواصل مع البائع')}</button>
                <p className="text-[11.5px] text-gray-500 text-center">{t('الدفع مباشر مع البائع (تحويل أو عند الاستلام). KIX مش طرف في الفلوس.')}</p></div>}
          </div>
          {more.length > 0 && <div className="pb-2"><div className="px-4 text-sm font-bold text-gray-300 mb-2">{t('من نفس البراند')}</div><div className="flex gap-3 overflow-x-auto no-scrollbar px-4">{more.map(x => <div key={x.id} className="shrink-0 w-40"><Card p={x} /></div>)}</div></div>}
        </div>
      );
    }
  } else {
    const recent = readRecent().map(id => products.find(p => p.id === id && p.active)).filter((x): x is Product => !!x).slice(0, 8);
    body = (
      <div className="max-w-xl mx-auto">
        <div className="px-4 pt-3 flex items-center gap-2">
          <Store size={22} className="text-white" /><h2 className="text-xl font-extrabold text-white flex-1">{t('الأسواق')}</h2>
          {me && <IconBtn onClick={() => go({ k: 'saved' })} label={t('المحفوظات')}><Heart size={17} className="text-white" /></IconBtn>}
          {me && <IconBtn onClick={() => go({ k: 'orders' })} label={t('الطلبات')}><ShoppingBag size={18} className="text-white" /></IconBtn>}
          {myBrand
            ? <button onClick={() => go({ k: 'brand', id: myBrand.id })} className="px-3.5 py-2 rounded-full text-sm font-bold text-white bg-white/10 active:scale-95">{t('براندي')}</button>
            : me && <button onClick={() => go({ k: 'brandForm' })} className={`px-3.5 py-2 rounded-full text-sm font-bold text-white ${GRAD} flex items-center gap-1.5 active:scale-95`}><Plus size={16} />{t('أنشئ براند')}</button>}
        </div>
        <div className="px-4 mt-3 relative"><Search size={18} className="absolute top-1/2 -translate-y-1/2 start-7 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('ابحث عن منتج أو براند')} className={FIELD + ' ps-11'} />
          {q && <button onClick={() => setQ('')} className="absolute top-1/2 -translate-y-1/2 end-7 text-gray-400" aria-label={t('مسح')}><X size={16} /></button>}</div>
        <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar px-4">{CATS.map(x => <button key={x} onClick={() => setCat(x)} className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm ${cat === x ? GRAD + ' text-white font-bold' : 'bg-white/[0.06] text-gray-300'}`}>{t(x)}</button>)}</div>
        {brands.length > 0 && <div className="mt-4"><div className="px-4 text-sm font-bold text-gray-300 mb-2">{t('براندات')}</div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar px-4">{brands.filter(b => cat === 'الكل' || b.category === cat).map(b => (
            <button key={b.id} onClick={() => go({ k: 'brand', id: b.id })} className="shrink-0 w-20 flex flex-col items-center gap-1.5 active:scale-95">
              <span className="w-16 h-16 rounded-[20px] overflow-hidden bg-gradient-to-br from-violet-600/30 to-cyan-500/20 flex items-center justify-center ring-2 ring-white/10">{b.logo ? <img src={b.logo} alt="" className="w-full h-full object-cover" /> : <Store size={24} className="text-white" />}</span>
              <span className="text-xs text-gray-200 truncate w-full text-center">{b.name}</span></button>))}</div></div>}
        {recent.length > 0 && !q && <div className="mt-4"><div className="px-4 text-sm font-bold text-gray-300 mb-2">{t('شاهدتها مؤخرًا')}</div><div className="flex gap-3 overflow-x-auto no-scrollbar px-4">{recent.map(x => <div key={x.id} className="shrink-0 w-36"><Card p={x} /></div>)}</div></div>}
        <div className="px-4 mt-4 flex items-center gap-2 text-xs text-gray-400 overflow-x-auto no-scrollbar">{([['new', 'الأحدث'], ['low', 'الأرخص'], ['high', 'الأغلى']] as const).map(([k, l]) => <button key={k} onClick={() => setSort(k)} className={`shrink-0 px-3 py-1 rounded-full ${sort === k ? 'bg-white/15 text-white font-bold' : ''}`}>{t(l)}</button>)}
          <span className="w-px h-4 bg-white/10 shrink-0" />
          <button onClick={() => setOnlyIn(v => !v)} className={`shrink-0 px-3 py-1 rounded-full ${onlyIn ? 'bg-white/15 text-white font-bold' : ''}`}>{t('المتوفر فقط')}</button>
          <button onClick={() => setOnlyDeals(v => !v)} className={`shrink-0 px-3 py-1 rounded-full ${onlyDeals ? 'bg-white/15 text-white font-bold' : ''}`}>{t('عروض')}</button></div>
        {loading ? <Skeleton /> : <div className="p-3 grid grid-cols-2 gap-3">{list.map(p => <Card key={p.id} p={p} />)}</div>}
        {!loading && list.length === 0 && <div className="px-6 py-14 text-center"><div className="mx-auto w-16 h-16 rounded-3xl bg-gradient-to-br from-violet-600/25 to-cyan-500/15 flex items-center justify-center"><Store size={28} className="text-white" /></div>
          <p className="mt-4 text-white font-bold">{products.length ? t('مفيش نتائج') : t('السوق لسه فاضي')}</p><p className="mt-1 text-sm text-gray-400">{products.length ? t('جرّب كلمة تانية أو شيل الفلاتر') : t('كن أول من يفتح براند ويبيع هنا')}</p></div>}
      </div>
    );
  }
  return <div className="pb-10">{body}{buy && me && <Checkout t={t} me={me} p={buy} brand={brandOf(buy.brand_id)} onClose={() => setBuy(null)} onDone={oid => { setBuy(null); void load(); say(t('تم تسجيل طلبك')); go({ k: 'order', id: oid }); }} />}
    {img && <Viewer src={img} onClose={() => setImg('')} />}
    {toast && <div className="fixed bottom-24 inset-x-0 flex justify-center pointer-events-none z-[170]"><span className="px-4 py-2 rounded-full bg-gray-900 text-white text-sm shadow-lg">{toast}</span></div>}</div>;
}

function Review({ t, brand, me, mine, onSaved }: { t: T; brand: string; me: NonNullable<Me>; mine?: Review; onSaved: () => void }) {
  const [r, setR] = useState(mine?.rating ?? 0); const [body, setBody] = useState(mine?.body ?? ''); const [busy, setBusy] = useState(false);
  return (
    <div className="m-4 p-4 rounded-3xl bg-gray-900 space-y-3">
      <div className="text-sm font-bold text-white">{t('قيّم البراند')}</div>
      <div className="flex gap-1">{[1, 2, 3, 4, 5].map(i => <button key={i} onClick={() => setR(i)} aria-label={String(i)}><Star size={26} className="text-amber-300" fill={i <= r ? '#fcd34d' : 'none'} /></button>)}</div>
      <input className={FIELD} placeholder={t('رأيك (اختياري)')} value={body} maxLength={300} onChange={e => setBody(e.target.value)} />
      <button disabled={!r || busy} onClick={async () => { setBusy(true); await supabase.from('brand_reviews').upsert({ brand_id: brand, user_id: me.id, rating: r, body: body.trim() }, { onConflict: 'brand_id,user_id' }); setBusy(false); onSaved(); }} className={`w-full py-3 rounded-2xl font-bold text-white ${GRAD} disabled:opacity-40`}>{t('حفظ التقييم')}</button>
    </div>
  );
}
