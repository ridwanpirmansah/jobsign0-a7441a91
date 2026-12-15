import { createFileRoute } from "@tanstack/react-router";
import React, { useState, useMemo, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  listOrders, listPrices, upsertOrder, deleteOrder,
  listOrderItems, upsertOrderItem, deleteOrderItem, listReadyStockAvailable, listDraftAvailable,
  markReadyPickup, listCarriers, getStockSourceSpec, consumeStockSource, uploadManualShopeeLabel,
} from "@/lib/orders.functions";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  ShoppingBag, Plus, Pencil, Trash2, Copy, ArrowUp, ArrowDown, ArrowUpDown,
  Package, Boxes, ChevronRight, ChevronDown, Truck, PackageCheck, Wand2, Printer, FileEdit, Bluetooth, FileUp,
} from "lucide-react";

import { toast } from "sonner";
import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { generateResiNumber } from "@/lib/resi-pdf";
import { ResiPreviewDialog, type ResiPreviewPayload } from "@/components/ResiPreviewDialog";
import { printShopeeLabelThermal, isThermalPrintSupported } from "@/lib/thermal-print";
import { WorkflowTabs } from "@/components/WorkflowTabs";
import { TablePagination } from "@/components/TablePagination";
import { ShopeeImportDialog } from "@/components/ShopeeImportDialog";
import { matchesOrderSearch } from "@/lib/order-identity";
import { fileToBase64, manualShopeePdfError } from "@/lib/manual-shopee-label";

export const Route = createFileRoute("/_authenticated/orders")({
  component: () => <OrdersPage mode="orders" />,
  head: () => ({ meta: [
    { title: "Daftar Order Neon Sign | Neon Workflow" },
    { name: "description", content: "Kelola pesanan neon sign, harga, dan cetak resi pengiriman." },
    { property: "og:title", content: "Daftar Order Neon Sign | Neon Workflow" },
    { property: "og:description", content: "Kelola pesanan neon sign, harga, dan cetak resi pengiriman." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

const SOURCES = ["shopee", "tiktok", "tokopedia", "lazada", "direct", "lainnya"] as const;
type Source = (typeof SOURCES)[number];

const STATUSES = ["active", "return", "draft", "ready_stock"] as const;
type OrderStatus = (typeof STATUSES)[number];
const STATUS_LABEL: Record<OrderStatus, string> = { active: "Aktif", return: "Retur", draft: "Draft", ready_stock: "Ready Stock" };

const ADAPTOR_VARIANTS = [
  { key: "adaptor_2a", label: "Adaptor 2A", maxLed: 3, defaultPrice: 8000 },
  { key: "adaptor_3a", label: "Adaptor 3A", maxLed: 5, defaultPrice: 15000 },
  { key: "adaptor_3a_murni", label: "Adaptor 3A Murni", maxLed: 8, defaultPrice: 30000 },
  { key: "adaptor_5a_murni", label: "Adaptor 5A Murni", maxLed: 11, defaultPrice: 40000 },
] as const;

function suggestAdaptor(ledMeter: number): typeof ADAPTOR_VARIANTS[number] {
  return ADAPTOR_VARIANTS.find((a) => ledMeter <= a.maxLed) ?? ADAPTOR_VARIANTS[ADAPTOR_VARIANTS.length - 1];
}

const rp = (n: number) => new Intl.NumberFormat("id-ID").format(Math.round(n || 0));
const num = (s: string) => { const n = parseFloat(s); return isNaN(n) ? 0 : n; };

// Membersihkan teks menjadi angka murni (mis. "Rp 20.000" -> "20000")
function sanitizeNumericInput(raw: string): string {
  // Hapus semua karakter kecuali angka, koma, titik
  let cleaned = raw.replace(/[^0-9.,]/g, "");
  // Normalisasi pemisah ribuan & desimal ke format yang bisa diparse JS
  // Jika ada koma dan titik, anggap yang terakhir adalah desimal
  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  if (lastDot > -1 && lastComma > -1) {
    // format 1.234,56 -> 1234.56
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // format 1,234.56 -> 1234.56
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (lastComma > -1) {
    // bisa jadi desimal atau pemisah ribuan
    // anggap desimal hanya jika koma diikuti 1-2 digit di akhir
    const afterComma = cleaned.slice(lastComma + 1);
    if (/^\d{1,2}$/.test(afterComma) && lastComma !== cleaned.length - 1 - afterComma.length + 1) {
      cleaned = cleaned.replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  }
  // Hapus pemisah ribuan (titik) yang tersisa
  cleaned = cleaned.replace(/\./g, "");
  // Buang leading zeros
  cleaned = cleaned.replace(/^0+(?=\d)/, "");
  return cleaned;
}

function NumericInput({
  value,
  onChange,
  placeholder,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  id?: string;
}) {
  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      placeholder={placeholder}
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        // Izinkan hanya angka saat ketik manual
        if (/^[0-9]*$/.test(v)) onChange(v);
      }}
      onPaste={(e) => {
        e.preventDefault();
        const paste = e.clipboardData.getData("text");
        const cleaned = sanitizeNumericInput(paste);
        onChange(cleaned);
      }}
    />
  );
}

type HeaderForm = {
  id?: string;
  source: Source;
  status: OrderStatus;
  order_no: string;
  co_date: string;
  username: string;
  phone: string;
  kota: string;
  payment: string;
  dp: string;
  split: string;
  notes: string;
  no_resi: string;
  ekspedisi: string;
  deadline: string;
  packing_kayu: boolean;
  text_neon?: string;
  ready_pickup_at?: string | null;
  picked_up_at?: string | null;
  shopee_shop_id?: string | null;
  has_shopee_label_pdf?: boolean;
};

// Ekspedisi dikelola dinamis via table `shipping_carriers`

type ItemKind = "custom" | "ready_stock_ref" | "ready_stock_manual" | "draft_ref";

type ItemForm = {
  id?: string;                // DB id if existing
  _key: string;               // client key
  _deleted?: boolean;
  position: number;
  kind: ItemKind;
  // custom
  text_neon: string;
  akrilik_p: string;
  akrilik_l: string;
  led_meter: string;
  titik: string;
  kabel_meter: string;
  kabel_socket_meter: string;
  adaptor: string;
  adaptor_type: string;
  adaptor_manual: boolean;
  modul: string;
  socket_dc: string;
  baut_fischer: string;
  use_outdoor: boolean;
  outdoor_cost: string;
  notes: string;
  // ready_stock_ref
  source_ready_stock_order_id: string;
  // draft_ref
  source_draft_order_id: string;
  // ready_stock_manual
  manual_name: string;
  manual_price: string;
  manual_hpp: string;
  // sumber ready stock/retur yang datanya disalin ke item custom ini
  _consume_source_id?: string;
  _consume_source_no?: string;
};


function emptyHeader(nextOrderNo = "", status: OrderStatus = "active"): HeaderForm {
  return {
    source: "shopee", status, order_no: nextOrderNo,
    co_date: new Date().toISOString().slice(0, 10),
    username: "", phone: "", kota: "",
    payment: "", dp: "", split: "", notes: "",
    no_resi: "", ekspedisi: "",
    deadline: "", packing_kayu: false,
    shopee_shop_id: null, has_shopee_label_pdf: false,
  };
}

function emptyItem(pos: number, defaults: Record<string, number> = {}, kind: ItemKind = "custom"): ItemForm {
  return {
    _key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    position: pos, kind,
    text_neon: "", akrilik_p: "", akrilik_l: "", led_meter: "", titik: "",
    kabel_meter: "", kabel_socket_meter: "1",
    adaptor: "", adaptor_type: "adaptor_2a", adaptor_manual: false,
    modul: String(defaults.modul_default ?? 0),
    socket_dc: String(defaults.socket_dc_default ?? 0),
    baut_fischer: String(defaults.baut_fischer_default ?? 0),
    use_outdoor: false, outdoor_cost: "", notes: "",
    source_ready_stock_order_id: "",
    source_draft_order_id: "",
    manual_name: "", manual_price: "", manual_hpp: "",

  };
}

function itemFromDb(row: any): ItemForm {
  return {
    id: row.id, _key: row.id,
    position: row.position ?? 1,
    kind: row.kind ?? "custom",
    text_neon: row.text_neon ?? "",
    akrilik_p: String(row.akrilik_p ?? ""),
    akrilik_l: String(row.akrilik_l ?? ""),
    led_meter: String(row.led_meter ?? ""),
    titik: String(row.titik ?? ""),
    kabel_meter: row.kabel_meter == null ? "" : String(row.kabel_meter),
    kabel_socket_meter: String(row.kabel_socket_meter ?? 1),
    adaptor: String(row.adaptor ?? 0),
    adaptor_type: row.adaptor_type ?? "adaptor_2a",
    adaptor_manual: false,
    modul: String(row.modul ?? 0),
    socket_dc: String(row.socket_dc ?? 0),
    baut_fischer: String(row.baut_fischer ?? 0),
    use_outdoor: Number(row.outdoor_cost ?? 0) > 0,
    outdoor_cost: row.outdoor_cost == null ? "" : String(row.outdoor_cost),
    notes: row.notes ?? "",
    source_ready_stock_order_id: row.source_ready_stock_order_id ?? "",
    source_draft_order_id: row.source_draft_order_id ?? "",

    manual_name: row.manual_name ?? "",
    manual_price: String(row.manual_price ?? ""),
    manual_hpp: String(row.manual_hpp ?? ""),
  };
}

function calcItemHpp(item: ItemForm, priceMap: Record<string, number>, akrilikRateOverride?: number): number {
  if (item.kind === "ready_stock_manual") return num(item.manual_hpp);
  if (item.kind === "ready_stock_ref") return 0; // filled from ref on server
  if (item.kind === "draft_ref") return 0; // filled from referenced draft on server
  // custom

  const led_meter = num(item.led_meter);
  const titik = num(item.titik);
  const p = num(item.akrilik_p);
  const l = num(item.akrilik_l);
  const kabel_meter = num(item.kabel_meter) || (((led_meter / 4) * 3) + 1.5 + ((titik * 5) / 100));
  const kabel_socket_meter = item.kabel_socket_meter === "" ? 1 : num(item.kabel_socket_meter);
  const outdoor_cost = item.use_outdoor ? (num(item.outdoor_cost) || titik * 2000) : 0;
  const led_cost = Math.round(led_meter * (priceMap.led_per_meter ?? 0));
  const akrilik_cost = Math.round(p * l * (akrilikRateOverride ?? priceMap.akrilik_per_cm2 ?? 0));

  const solder_cost = Math.round(titik * (priceMap.solder_per_titik ?? 0));
  const tempel_cost = Math.round(titik * (priceMap.tempel_per_titik ?? 0));
  const kabel_cost = Math.round(kabel_meter * (priceMap.kabel_per_meter ?? 0));
  const kabel_socket_cost = Math.round(kabel_socket_meter * (priceMap.kabel_socket_per_meter ?? 0));
  const suggested = suggestAdaptor(led_meter);
  const variantPrice = priceMap[item.adaptor_type] ?? suggested.defaultPrice;
  const adaptorCost = item.adaptor_manual ? num(item.adaptor) : variantPrice;
  const base = led_cost + akrilik_cost + solder_cost + tempel_cost + kabel_cost + kabel_socket_cost +
    adaptorCost + num(item.modul) + num(item.socket_dc) + num(item.baut_fischer) + outdoor_cost;
  return base + Math.round(base * 0.01);
}

export function OrdersPage({ mode = "orders" }: { mode?: "orders" | "ready_stock" | "draft" }) {
  const isReady = mode === "ready_stock";
  const isDraft = mode === "draft";
  const fetchOrders = useServerFn(listOrders);
  const fetchPrices = useServerFn(listPrices);
  const saveOrder = useServerFn(upsertOrder);
  const delOrder = useServerFn(deleteOrder);
  const fetchItems = useServerFn(listOrderItems);
  const saveItem = useServerFn(upsertOrderItem);
  const delItem = useServerFn(deleteOrderItem);
  const fetchRs = useServerFn(listReadyStockAvailable);
  const fetchDrafts = useServerFn(listDraftAvailable);
  const markPickup = useServerFn(markReadyPickup);
  const fetchStockSpec = useServerFn(getStockSourceSpec);
  const consumeSource = useServerFn(consumeStockSource);
  const uploadShopeePdf = useServerFn(uploadManualShopeeLabel);


  const qc = useQueryClient();

  const markPickupMut = useMutation({
    mutationFn: (orderId: string) => markPickup({ data: {
      order_id: orderId,
      no_resi: header.no_resi.trim() || undefined,
      ekspedisi: header.ekspedisi || null,
    } }),
    onSuccess: () => {
      toast.success("Ditandai siap pickup");
      setHeader((f) => ({ ...f, ready_pickup_at: new Date().toISOString() }));
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ordersQ = useQuery({ queryKey: ["orders"], queryFn: () => fetchOrders() });
  const pricesQ = useQuery({ queryKey: ["material_prices"], queryFn: () => fetchPrices() });
  const fetchCarriers = useServerFn(listCarriers);
  const carriersQ = useQuery({ queryKey: ["shipping_carriers"], queryFn: () => fetchCarriers() });
  const carriers = (carriersQ.data ?? []).filter((c: any) => c.active);
  const rsQ = useQuery({ queryKey: ["rs-available"], queryFn: () => fetchRs() });
  const draftsQ = useQuery({ queryKey: ["draft-available"], queryFn: () => fetchDrafts() });


  const priceMap = useMemo(() => {
    const m: Record<string, number> = {};
    (pricesQ.data ?? []).forEach((p: any) => { m[p.key] = Number(p.value); });
    return m;
  }, [pricesQ.data]);

  const [open, setOpen] = useState(false);
  const [shopeeOpen, setShopeeOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [srcFilter, setSrcFilter] = useState<string>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [header, setHeader] = useState<HeaderForm>(emptyHeader());
  const [items, setItems] = useState<ItemForm[]>([]);
  const [shopeeLabelLoading, setShopeeLabelLoading] = useState(false);
  const [resiPreview, setResiPreview] = useState<ResiPreviewPayload | null>(null);
  const [manualShopeePdf, setManualShopeePdf] = useState<File | null>(null);
  const isIntegratedShopee = header.source === "shopee" && !!header.shopee_shop_id;
  const isManualShopee = header.source === "shopee" && !header.shopee_shop_id;

  const [expandedItemKey, setExpandedItemKey] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => { setPage(1); }, [filter, srcFilter, mode]);

  const addNewItem = () => {
    setItems((arr) => {
      const next = emptyItem(arr.filter((i) => !i._deleted).length + 1, priceMap);
      setExpandedItemKey(next._key);
      return [...arr, next];
    });
  };

  type SortKey = "order_no" | "co_date" | "source" | "status" | "username" | "text_neon" | "titik" | "hpp" | "payment" | "profit";
  const [sortKey, setSortKey] = useState<SortKey>("co_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortDir(k === "co_date" || k === "profit" || k === "payment" || k === "hpp" ? "desc" : "asc"); }
  };

  const nextOrderNo = useMemo(() => {
    const list = ordersQ.data ?? [];
    let max = 0;
    for (const o of list) {
      if (o.status === "ready_stock" || o.status === "draft") continue;
      if (/^RS-/i.test(String(o.order_no ?? ""))) continue;
      const m = String(o.order_no ?? "").match(/(\d+)/g);
      if (m) {
        const n = parseInt(m[m.length - 1], 10);
        if (!isNaN(n) && n > max) max = n;
      }
    }
    return String(max + 1);
  }, [ordersQ.data]);

  const nextReadyStockNo = useMemo(() => {
    const list = ordersQ.data ?? [];
    let max = 0;
    for (const o of list) {
      const s = String(o.order_no ?? "");
      const m = s.match(/^RS-(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > max) max = n;
      }
    }
    return `RS-${max + 1}`;
  }, [ordersQ.data]);

  // Load items when editing an existing order
  const itemsQ = useQuery({
    queryKey: ["order-items", header.id],
    queryFn: () => fetchItems({ data: { orderId: header.id! } }),
    enabled: open && !!header.id,
  });

  useEffect(() => {
    if (open && header.id && itemsQ.data) {
      const rows = itemsQ.data as any[];
      const list = rows.length ? rows.map(itemFromDb) : [emptyItem(1, priceMap, isReady ? "custom" : "custom")];
      setItems(list);
      setExpandedItemKey(list.length === 1 ? list[0]._key : null);
    }
  }, [open, header.id, itemsQ.data]);

  const openNew = () => {
    setManualShopeePdf(null);
    setHeader(emptyHeader(isReady ? nextReadyStockNo : nextOrderNo, isReady ? "ready_stock" : isDraft ? "draft" : "active"));
    const first = emptyItem(1, priceMap, "custom");
    setItems([first]);
    setExpandedItemKey(first._key);
    setOpen(true);
  };
  const openEdit = (o: any) => {
    setManualShopeePdf(null);
    setHeader({
      id: o.id, source: o.source, status: (o.status as OrderStatus) ?? "active",
      order_no: o.order_no, co_date: o.co_date ?? "",
      username: o.username ?? "", phone: o.phone ?? "", kota: o.kota ?? "",
      payment: String(o.payment ?? ""), dp: String(o.dp ?? ""), split: String(o.split ?? ""),
      notes: o.notes ?? "",
      no_resi: o.no_resi ?? "", ekspedisi: o.ekspedisi ?? "",
      deadline: o.deadline ?? "",
      packing_kayu: !!o.packing_kayu,
      text_neon: o.text_neon ?? "",
      ready_pickup_at: o.ready_pickup_at ?? null,
      picked_up_at: o.picked_up_at ?? null,
      shopee_shop_id: o.shopee_shop_id ?? null,
      has_shopee_label_pdf: !!o.shopee_label_pdf,
    });
    setItems([]); // will be filled by itemsQ effect
    setExpandedItemKey(null);
    setOpen(true);
  };

  const openDuplicate = async (o: any) => {
    setManualShopeePdf(null);
    setHeader({
      source: o.source, status: (o.status as OrderStatus) ?? "active",
      order_no: isReady ? nextReadyStockNo : nextOrderNo,
      co_date: new Date().toISOString().slice(0, 10),
      username: "", phone: "", kota: "",
      payment: String(o.payment ?? ""), dp: "", split: String(o.split ?? ""),
      notes: o.notes ?? "",
      no_resi: "", ekspedisi: o.ekspedisi ?? "",
      deadline: o.deadline ?? "",
      packing_kayu: !!o.packing_kayu,
      shopee_shop_id: null, has_shopee_label_pdf: false,
    });
    setItems([emptyItem(1, priceMap)]);
    setExpandedItemKey(null);
    setOpen(true);
    // Deep clone items from source order
    try {
      const rows = await fetchItems({ data: { orderId: o.id } });
      if (Array.isArray(rows) && rows.length) {
        const cloned = (rows as any[]).map((row, idx) => {
          const item = itemFromDb(row);
          // Strip DB identifiers so save creates new rows
          return {
            ...item,
            id: undefined,
            _key: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            position: idx + 1,
          };
        });
        setItems(cloned);
        setExpandedItemKey(cloned.length === 1 ? cloned[0]._key : null);
      }
    } catch (e) {
      console.error("Failed to clone items", e);
    }
  };

  // Pilih ready stock / retur → salin datanya menjadi item Custom (bisa diedit)
  const pickStockSource = async (idx: number, sourceId: string) => {
    try {
      const spec: any = await fetchStockSpec({ data: { id: sourceId } });
      setItems((arr) => arr.map((x, i) => i !== idx ? x : {
        ...x,
        kind: "custom" as ItemKind,
        text_neon: spec.text_neon ?? "",
        akrilik_p: String(spec.akrilik_p ?? ""),
        akrilik_l: String(spec.akrilik_l ?? ""),
        led_meter: String(spec.led_meter ?? ""),
        titik: String(spec.titik ?? ""),
        kabel_meter: spec.kabel_meter == null ? "" : String(spec.kabel_meter),
        kabel_socket_meter: String(spec.kabel_socket_meter ?? 1),
        adaptor_type: spec.adaptor_type || "adaptor_2a",
        adaptor: String(spec.adaptor ?? ""),
        adaptor_manual: false,
        modul: String(spec.modul ?? 0),
        socket_dc: String(spec.socket_dc ?? 0),
        baut_fischer: String(spec.baut_fischer ?? 0),
        use_outdoor: Number(spec.outdoor_cost ?? 0) > 0,
        outdoor_cost: spec.outdoor_cost == null ? "" : String(spec.outdoor_cost),
        notes: spec.notes ?? x.notes,
        source_ready_stock_order_id: sourceId,
        _consume_source_id: sourceId,
        _consume_source_no: spec.order_no ?? "",
      }));
      toast.success(`Data produk ${spec.order_no ?? ""} disalin ke form custom`);
    } catch (e: any) {
      toast.error(e?.message ?? "Gagal mengambil data produk");
    }
  };


  const sumHpp = (akrilikRate?: number) =>
    items.filter((i) => !i._deleted).reduce((s, i) => {
      if (i.kind === "ready_stock_ref") {
        const rs = (rsQ.data ?? []).find((r: any) => r.id === i.source_ready_stock_order_id);
        return s + Number(rs?.hpp ?? 0);
      }
      if (i.kind === "draft_ref") {
        const dr = (draftsQ.data ?? []).find((r: any) => r.id === i.source_draft_order_id);
        return s + Number(dr?.hpp ?? 0);
      }
      return s + calcItemHpp(i, priceMap, akrilikRate);
    }, 0);


  const akrilik2Rate = priceMap.akrilik_2mm_per_cm2 ?? priceMap.akrilik_per_cm2 ?? 0;
  const akrilik3Rate = priceMap.akrilik_3mm_per_cm2 ?? priceMap.akrilik_per_cm2 ?? 0;
  const totalHpp2mm = useMemo(() => sumHpp(akrilik2Rate), [items, priceMap, rsQ.data, draftsQ.data, akrilik2Rate]);
  const totalHpp3mm = useMemo(() => sumHpp(akrilik3Rate), [items, priceMap, rsQ.data, draftsQ.data, akrilik3Rate]);

  const markupPct = priceMap.marketplace_markup_pct ?? 20;
  const markupFactor = 1 + markupPct / 100;

  const totalPay = num(header.payment) + num(header.split);
  const profit2mm = totalPay - totalHpp2mm;
  const profit3mm = totalPay - totalHpp3mm;
  const recMarketplace2mm = totalPay * markupFactor;
  const recMarketplace3mm = (totalPay + (totalHpp3mm - totalHpp2mm)) * markupFactor;


  const saveMut = useMutation({
    mutationFn: async () => {
      const isDraftLike = header.status === "draft" || header.status === "ready_stock";
      const alive = items.filter((i) => !i._deleted);
      for (const it of alive) {
        if (it.kind === "custom" && !it.text_neon.trim()) throw new Error(`Item #${it.position}: TEXT wajib diisi`);
        if (it.kind === "ready_stock_ref" && !it.source_ready_stock_order_id) throw new Error(`Item #${it.position}: pilih ready-stock`);
        if (it.kind === "draft_ref" && !it.source_draft_order_id) throw new Error(`Item #${it.position}: pilih draft`);
        if (it.kind === "ready_stock_manual" && !it.manual_name.trim()) throw new Error(`Item #${it.position}: nama produk wajib`);
      }
      if (!isDraftLike && !header.order_no.trim()) throw new Error("No. Order wajib diisi untuk status Aktif/Retur");

      // For legacy compat, keep required text_neon at header level (use first item's label).
      // Order boleh kosong (mis. produk retur sudah dipindah ke order lain) → pertahankan riwayat lama.
      const firstLabel = alive.length === 0
        ? (header.text_neon?.trim() || "(tanpa produk)")
        : alive[0].kind === "custom"
          ? alive[0].text_neon
          : alive[0].manual_name || (alive[0].kind === "draft_ref" ? "Draft" : "Ready Stock");


      const res = await saveOrder({
        data: {
          id: header.id,
          source: header.source,
          status: header.status,
          order_no: header.order_no.trim(),
          co_date: header.co_date || null,
          username: header.username || null,
          phone: header.phone || null,
          kota: header.kota || null,
          text_neon: firstLabel,
          akrilik_p: 0, akrilik_l: 0, led_meter: 0, titik: 0,
          kabel_meter: 0, kabel_socket_meter: 1,
          payment: num(header.payment), dp: num(header.dp), split: num(header.split),
          adaptor: 0, adaptor_type: null,
          modul: 0, socket_dc: 0, baut_fischer: 0,
          outdoor_cost: 0,
          notes: header.notes || null,
          no_resi: header.no_resi.trim() || null,
          ekspedisi: header.ekspedisi || null,
          deadline: header.deadline || null,
          packing_kayu: !!header.packing_kayu,
        },
      });
      const orderId = res.id!;

      // Delete removed items
      for (const it of items) {
        if (it._deleted && it.id) await delItem({ data: { id: it.id } });
      }
      // Upsert alive items
      for (let i = 0; i < alive.length; i++) {
        const it = alive[i];
        const pos = i + 1;
        const suggested = suggestAdaptor(num(it.led_meter));
        const variantPrice = priceMap[it.adaptor_type] ?? suggested.defaultPrice;
        const adaptorCost = it.adaptor_manual ? num(it.adaptor) : variantPrice;
        const saved = await saveItem({
          data: {
            id: it.id,
            order_id: orderId,
            position: pos,
            kind: it.kind,
            text_neon: it.kind === "custom" ? it.text_neon : null,
            akrilik_p: num(it.akrilik_p), akrilik_l: num(it.akrilik_l),
            led_meter: num(it.led_meter),
            titik: Math.floor(num(it.titik)),
            kabel_meter: it.kabel_meter === "" ? null : num(it.kabel_meter),
            kabel_socket_meter: it.kabel_socket_meter === "" ? 1 : num(it.kabel_socket_meter),
            adaptor: it.kind === "custom" ? adaptorCost : 0,
            adaptor_type: it.kind === "custom" ? (it.adaptor_type || null) : null,
            modul: num(it.modul), socket_dc: num(it.socket_dc), baut_fischer: num(it.baut_fischer),
            outdoor_cost: it.kind === "custom"
              ? (!it.use_outdoor ? 0 : (it.outdoor_cost === "" ? null : num(it.outdoor_cost)))
              : 0,
            source_ready_stock_order_id:
              it.kind === "ready_stock_ref" || it._consume_source_id
                ? (it.source_ready_stock_order_id || null)
                : null,
            source_draft_order_id: it.kind === "draft_ref" ? it.source_draft_order_id : null,

            manual_name: it.kind === "ready_stock_manual" ? it.manual_name : null,
            manual_price: it.kind === "ready_stock_manual" ? num(it.manual_price) : 0,
            manual_hpp: it.kind === "ready_stock_manual" ? num(it.manual_hpp) : 0,
            notes: it.notes || null,
          },
        });
        // Pindahkan project & kosongkan produk pada order sumber (ready stock/retur)
        if (it._consume_source_id && saved?.id) {
          await consumeSource({ data: { source_order_id: it._consume_source_id, item_id: saved.id } });
        }
      }

      let labelError: string | null = null;
      if (manualShopeePdf) {
        try {
          const fileError = manualShopeePdfError(manualShopeePdf);
          if (fileError) throw new Error(fileError);
          if (!isManualShopee) throw new Error("PDF manual hanya untuk order Shopee yang belum terintegrasi");
          const pdfBase64 = await fileToBase64(manualShopeePdf);
          await uploadShopeePdf({
            data: { order_id: orderId, filename: manualShopeePdf.name, pdf_base64: pdfBase64 },
          });
        } catch (e: any) {
          labelError = e?.message ?? "Gagal mengunggah PDF resi";
        }
      }

      return { orderId, labelError };
    },
    onSuccess: ({ labelError }) => {
      if (labelError) toast.warning(`Order tersimpan, tetapi PDF resi gagal diunggah: ${labelError}`);
      else toast.success(header.id ? "Order diperbarui" : "Order ditambahkan");
      setManualShopeePdf(null);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["rs-available"] });
      qc.invalidateQueries({ queryKey: ["draft-available"] });

    },
    onError: (e: any) => toast.error(e?.message ?? "Gagal simpan"),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => delOrder({ data: { id } }),
    onSuccess: () => { toast.success("Dihapus"); qc.invalidateQueries({ queryKey: ["orders"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Gagal hapus"),
  });

  // ID sumber (ready stock / retur) yang produknya sudah diambil order lain
  const consumedSourceIds = useMemo(() => {
    const s = new Set<string>();
    for (const o of (ordersQ.data ?? []) as any[]) {
      for (const it of (o.order_items ?? []) as any[]) {
        if (it.source_ready_stock_order_id) s.add(it.source_ready_stock_order_id);
      }
    }
    return s;
  }, [ordersQ.data]);

  const filtered = useMemo(() => {
    const list = ordersQ.data ?? [];
    const out = list.filter((o: any) => {
      if (isReady) {
        // Ready Stock = kumpulan produk ready stock + produk retur yang masih tersedia
        if (o.status !== "ready_stock" && o.status !== "return") return false;
        const its = (o.order_items ?? []) as any[];
        if (!its.length) return false;               // produk sudah dipindah → hilang dari sini
        if (consumedSourceIds.has(o.id)) return false; // sudah diambil order lain
      }
      else if (isDraft) { if (o.status !== "draft") return false; }
      else { if (o.status === "ready_stock" || o.status === "draft") return false; }
      if (srcFilter !== "all" && o.source !== srcFilter) return false;
      return matchesOrderSearch(o, filter);
    });

    const numericKeys: SortKey[] = ["titik", "hpp", "payment", "profit"];
    const sorted = [...out].sort((a: any, b: any) => {
      let av: any; let bv: any;
      if (sortKey === "order_no") {
        const na = parseInt(String(a.order_no ?? "").replace(/\D/g, ""), 10);
        const nb = parseInt(String(b.order_no ?? "").replace(/\D/g, ""), 10);
        av = isNaN(na) ? -1 : na; bv = isNaN(nb) ? -1 : nb;
      } else if (sortKey === "payment") {
        av = Number(a.payment || 0) + Number(a.split || 0);
        bv = Number(b.payment || 0) + Number(b.split || 0);
      } else if (numericKeys.includes(sortKey)) {
        av = Number(a[sortKey] || 0); bv = Number(b[sortKey] || 0);
      } else {
        av = String(a[sortKey] ?? "").toLowerCase();
        bv = String(b[sortKey] ?? "").toLowerCase();
      }
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [ordersQ.data, filter, srcFilter, isReady, isDraft, sortKey, sortDir, consumedSourceIds]);


  const paged = useMemo(() => filtered.slice((page - 1) * pageSize, page * pageSize), [filtered, page, pageSize]);

  return (
    <div className={`p-2 sm:p-4 space-y-4 ${isDraft ? "bg-[repeating-linear-gradient(45deg,transparent,transparent_18px,rgba(251,191,36,0.06)_18px,rgba(251,191,36,0.06)_20px)] min-h-full" : ""}`}>
      <WorkflowTabs />

      {isDraft && (
        <div className="flex items-start gap-2 rounded-md border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-white text-xs font-bold">D</span>
          <div>
            <div className="font-semibold">Halaman Draft</div>
            <div className="text-amber-800">Order di sini belum aktif dan tidak masuk laporan. Nomor otomatis <b>DR-N</b>. Ubah status ke <b>Aktif</b>, atau draft akan otomatis hilang dari sini saat diambil oleh order aktif melalui opsi "Ambil dari Draft".</div>
          </div>
        </div>
      )}

      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <ShoppingBag className="h-6 w-6 shrink-0"/>
            <span className="truncate">{isReady ? "Ready Stock" : isDraft ? "Draft Order" : "Order Neon Sign"}</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isReady
              ? "Kumpulan produk/project yang siap dipakai: ready stock + produk retur. Begitu produknya diambil oleh sebuah order, item ini otomatis hilang dari daftar."
              : isDraft
              ? "Simpan rancangan order di sini sebelum dikonfirmasi menjadi order aktif."
              : "Semua orderan ditampilkan disini"}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!isReady && !isDraft && (
            <Button
              variant="outline"
              className="border-orange-300 text-orange-700 hover:bg-orange-50"
              onClick={() => setShopeeOpen(true)}
            >
              <ShoppingBag className="h-4 w-4 mr-1 text-orange-500" /> Import Shopee
            </Button>
          )}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={openNew}
              className={isDraft ? "bg-amber-500 hover:bg-amber-600 text-white" : ""}
            >
              <Plus className="h-4 w-4 mr-1"/> {isReady ? "Ready Stock Baru" : isDraft ? "Draft Baru" : "Order Baru"}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">

            <DialogHeader className="-m-6 mb-0 p-6 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white rounded-t-lg">
              <DialogTitle className="text-white">{header.id ? "Edit Order" : (isReady ? "Ready Stock Baru" : isDraft ? "Draft Baru" : "Order Baru")}</DialogTitle>
            </DialogHeader>


            {/* HEADER FORM */}
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 pb-4 border-b">
              <div>
                <Label>Sumber</Label>
                <Select value={header.source} onValueChange={(v) => setHeader((f) => ({ ...f, source: v as Source }))}>
                  <SelectTrigger><SelectValue/></SelectTrigger>
                  <SelectContent>{SOURCES.map((s) => <SelectItem key={s} value={s}>{s.toUpperCase()}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={header.status} onValueChange={(v) => setHeader((f) => ({ ...f, status: v as OrderStatus }))}>
                  <SelectTrigger><SelectValue/></SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>No. Order</Label>
                <Input value={header.order_no} onChange={(e) => setHeader((f) => ({ ...f, order_no: e.target.value }))}/>
              </div>
              <div><Label>Tgl CO</Label><Input type="date" value={header.co_date} onChange={(e) => setHeader((f) => ({ ...f, co_date: e.target.value }))}/></div>
              <div><Label>User Pembeli</Label><Input value={header.username} onChange={(e) => setHeader((f) => ({ ...f, username: e.target.value }))}/></div>
              <div><Label>No HP Pemesan</Label><Input type="tel" inputMode="tel" maxLength={30} placeholder="08xxxxxxxxxx" value={header.phone} onChange={(e) => setHeader((f) => ({ ...f, phone: e.target.value }))}/></div>
              <div><Label>Kota</Label><Input value={header.kota} onChange={(e) => setHeader((f) => ({ ...f, kota: e.target.value }))}/></div>
              <div><Label>Payment (Rp)</Label><NumericInput value={header.payment} onChange={(v) => setHeader((f) => ({ ...f, payment: v }))}/></div>
              <div><Label>DP (Rp)</Label><NumericInput value={header.dp} onChange={(v) => setHeader((f) => ({ ...f, dp: v }))}/></div>
              <div><Label>Split (Rp)</Label><NumericInput value={header.split} onChange={(v) => setHeader((f) => ({ ...f, split: v }))}/></div>
              <div>
                <Label className="flex items-center gap-1"><Truck className="h-3.5 w-3.5"/> No Resi</Label>
                <Input
                  placeholder={isManualShopee ? "Opsional, sesuai PDF" : "Nomor resi pengiriman"}
                  value={header.no_resi}
                  readOnly={isIntegratedShopee}
                  onChange={(e) => setHeader((f) => ({ ...f, no_resi: e.target.value }))}
                />
                {isIntegratedShopee && (
                  <p className="text-xs text-muted-foreground mt-1">Resi mengikuti Shopee (tidak bisa diubah manual).</p>
                )}
                {isManualShopee && (
                  <p className="text-xs text-muted-foreground mt-1">Nomor resi opsional. Isi sesuai PDF, jangan membuat nomor sendiri.</p>
                )}

              </div>
              <div>
                <Label>Ekspedisi</Label>
                <div className="flex gap-1">
                  <Select value={header.ekspedisi || "__none"} onValueChange={(v) => setHeader((f) => ({ ...f, ekspedisi: v === "__none" ? "" : v }))}>
                    <SelectTrigger><SelectValue placeholder="Pilih ekspedisi"/></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">— Tidak dipilih —</SelectItem>
                      {carriers.map((c: any) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {(header.source === "direct" || header.source === "lainnya") && (
                    <Button
                      type="button" size="icon" variant="outline" title="Generate No Resi"
                      onClick={() => setHeader((f) => ({ ...f, no_resi: generateResiNumber() }))}
                    >
                      <Wand2 className="h-4 w-4"/>
                    </Button>
                  )}
                  <Button
                    type="button" size="icon" variant="outline"
                    title={header.source === "shopee" ? "Buka Resi Shopee (PDF)" : "Preview & Cetak Resi"}
                    disabled={header.source === "shopee" ? !header.id || shopeeLabelLoading : !header.no_resi}
                    onClick={async () => {
                      if (header.source === "shopee") {
                        setShopeeLabelLoading(true);
                        try {
                          const { openShopeeLabel } = await import("@/lib/shopee-label");
                          await openShopeeLabel(header.id!);
                        } catch (e: any) {
                          toast.error(e?.message ?? "Gagal mengambil resi Shopee");
                        } finally {
                          setShopeeLabelLoading(false);
                        }
                        return;
                      }
                      setResiPreview({
                        order_id: header.id,
                        no_resi: header.no_resi,
                        ekspedisi: header.ekspedisi,
                        co_date: header.co_date,
                        kota: header.kota,
                        text_neon: items.map((i) => i.kind === "custom" ? i.text_neon : (i.manual_name || "Ready Stock")).filter(Boolean).join(", "),
                        username: header.username,
                        phone: header.phone,
                        order_no: header.order_no,
                      });
                    }}
                  >
                    <Printer className="h-4 w-4"/>
                  </Button>
                  {header.source === "shopee" && (
                    <Button
                      type="button" size="icon" variant="outline"
                      title="Cetak Resi Shopee ke Printer Bluetooth"
                      disabled={!header.id}
                      onClick={async () => {
                        if (!isThermalPrintSupported()) {
                          toast.error("Bluetooth cetak hanya didukung Chrome/Edge di Android — gunakan tombol buka PDF");
                          return;
                        }
                        try {
                          await printShopeeLabelThermal(header.id!);
                          toast.success("Perintah cetak terkirim — periksa printer");
                        } catch (e: any) {
                          toast.error(e?.message ?? "Gagal mencetak ke printer Bluetooth");
                        }
                      }}
                    >
                      <Bluetooth className="h-4 w-4"/>
                    </Button>
                  )}
                  <ResiPreviewDialog payload={resiPreview} onClose={() => setResiPreview(null)} />


                </div>
              </div>
              {isManualShopee && (
                <div className="sm:col-span-2 md:col-span-3 rounded-lg border border-dashed p-3 space-y-2">
                  <Label htmlFor="manual-shopee-pdf" className="flex items-center gap-1">
                    <FileUp className="h-3.5 w-3.5" /> PDF Resi Shopee Manual
                  </Label>
                  <Input
                    id="manual-shopee-pdf"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      if (!file) { setManualShopeePdf(null); return; }
                      const fileError = manualShopeePdfError(file);
                      if (fileError) {
                        toast.error(fileError);
                        e.target.value = "";
                        setManualShopeePdf(null);
                        return;
                      }
                      setManualShopeePdf(file);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    {manualShopeePdf
                      ? `Dipilih: ${manualShopeePdf.name}. Klik Simpan Order untuk mengunggah.`
                      : header.has_shopee_label_pdf
                        ? "PDF resi sudah tersimpan. Pilih file baru hanya jika ingin menggantinya."
                        : "Unggah PDF resi asli dari Shopee (maksimal 10 MB), lalu Simpan Order. Nomor resi boleh kosong."}
                  </p>
                </div>
              )}
              {header.id && header.no_resi && (
                <div className="sm:col-span-2 md:col-span-3 flex items-center gap-2 flex-wrap">
                  {header.picked_up_at ? (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">
                      <PackageCheck className="h-3.5 w-3.5 mr-1"/> Sudah diambil kurir · {new Date(header.picked_up_at).toLocaleString("id-ID")}
                    </Badge>
                  ) : header.ready_pickup_at ? (
                    <Badge className="bg-amber-100 text-amber-800 border-amber-300">
                      <Truck className="h-3.5 w-3.5 mr-1"/> Siap pickup · menunggu kurir
                    </Badge>
                  ) : (
                    <Button
                      type="button" size="sm" variant="outline"
                      className="border-amber-400 text-amber-700 hover:bg-amber-50"
                      onClick={() => markPickupMut.mutate(header.id!)}
                      disabled={markPickupMut.isPending}
                    >
                      <Truck className="h-3.5 w-3.5 mr-1"/> Tandai Siap Pickup
                    </Button>
                  )}
                </div>
              )}
              <div><Label>Deadline</Label><Input type="date" value={header.deadline} onChange={(e) => setHeader((f) => ({ ...f, deadline: e.target.value }))}/></div>
              <div className="sm:col-span-2 md:col-span-2 flex items-end">
                <label className="inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 cursor-pointer text-sm w-full">
                  <Checkbox
                    checked={header.packing_kayu}
                    onCheckedChange={(v) => setHeader((f) => ({ ...f, packing_kayu: v === true }))}
                  />
                  <span className="font-medium text-amber-900">📦 Packing Kayu</span>
                  
                </label>
              </div>
              <div className="sm:col-span-2 md:col-span-3"><Label>Catatan Order</Label><Textarea rows={2} value={header.notes} onChange={(e) => setHeader((f) => ({ ...f, notes: e.target.value }))}/></div>
            </div>

            {/* ITEMS SECTION */}
            <div className="pt-2 space-y-3 rounded-lg bg-gradient-to-br from-indigo-50/60 via-white to-emerald-50/50 p-3 border border-indigo-100">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold flex items-center gap-2 text-indigo-900"><Boxes className="h-4 w-4"/> Produk dalam order ({items.filter((i) => !i._deleted).length})</div>
                <Button size="sm" variant="outline" className="border-indigo-300 text-indigo-700 hover:bg-indigo-50" onClick={addNewItem}>
                  <Plus className="h-3.5 w-3.5 mr-1"/> Tambah Produk
                </Button>
              </div>

              {itemsQ.isLoading && header.id ? (
                <div className="text-sm text-muted-foreground">Memuat item…</div>
              ) : items.filter((i) => !i._deleted).length === 0 ? (
                <div className="text-sm text-muted-foreground border rounded-md p-4 text-center bg-white">Belum ada produk. Klik "Tambah Produk".</div>
              ) : (
                items.map((it, idx) => it._deleted ? null : (
                  <ItemCard
                    key={it._key}
                    item={it}
                    index={idx}
                    priceMap={priceMap}
                    rsList={(rsQ.data ?? []) as any[]}
                    draftsList={(draftsQ.data ?? []) as any[]}
                    excludeRsId={header.id}
                    excludeDraftId={header.id}

                    expanded={expandedItemKey === it._key}
                    onToggleExpand={() => setExpandedItemKey((k) => k === it._key ? null : it._key)}
                    onChange={(patch) => setItems((arr) => arr.map((x, i) => i === idx ? { ...x, ...patch } : x))}
                    onPickStock={(sourceId) => pickStockSource(idx, sourceId)}
                    onDelete={() => setItems((arr) => {
                      const target = arr[idx];
                      if (target.id) return arr.map((x, i) => i === idx ? { ...x, _deleted: true } : x);
                      return arr.filter((_, i) => i !== idx);
                    })}
                  />
                ))
              )}

              {items.filter((i) => !i._deleted).length > 0 && (
                <div className="flex justify-center pt-1">
                  <Button size="sm" variant="outline" className="border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50" onClick={addNewItem}>
                    <Plus className="h-3.5 w-3.5 mr-1"/> Tambah Produk Lagi
                  </Button>
                </div>
              )}
            </div>


            {/* TOTALS */}
            <Card className="bg-muted/40 mt-3">
              <CardContent className="p-3 text-sm grid sm:grid-cols-3 gap-3">
                <div>
                  <div className="text-muted-foreground text-xs">Total HPP</div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-lg font-semibold">Rp {rp(totalHpp2mm)}</span>
                    <span className="text-[10px] font-semibold text-sky-700 bg-sky-100 rounded px-1.5 py-0.5">2mm</span>
                    <span className="text-muted-foreground">/</span>
                    <span className="text-lg font-semibold">Rp {rp(totalHpp3mm)}</span>
                    <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 rounded px-1.5 py-0.5">3mm</span>
                  </div>
                </div>
                <div><div className="text-muted-foreground text-xs">Total Payment (+Split)</div><div className="text-lg font-semibold">Rp {rp(totalPay)}</div></div>
                <div>
                  <div className="text-muted-foreground text-xs">Profit</div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className={`text-lg font-semibold ${profit2mm >= 0 ? "text-emerald-600" : "text-destructive"}`}>Rp {rp(profit2mm)}</span>
                    <span className="text-[10px] font-semibold text-sky-700 bg-sky-100 rounded px-1.5 py-0.5">2mm</span>
                    <span className="text-muted-foreground">/</span>
                    <span className={`text-lg font-semibold ${profit3mm >= 0 ? "text-emerald-600" : "text-destructive"}`}>Rp {rp(profit3mm)}</span>
                    <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 rounded px-1.5 py-0.5">3mm</span>
                  </div>
                </div>
                <div className="sm:col-span-3 rounded-md border border-emerald-200 bg-emerald-50 p-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">Rekomendasi Harga Marketplace</div>
                      <div className="text-[11px] text-emerald-700">Total Payment + markup {markupPct}% (Master Harga) · proteksi biaya admin marketplace</div>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="text-right">
                        <span className="text-[10px] font-semibold text-sky-700 bg-sky-100 rounded px-1.5 py-0.5 mr-1">2mm</span>
                        <span className="text-lg font-bold text-sky-800">Rp {rp(recMarketplace2mm)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 rounded px-1.5 py-0.5 mr-1">3mm</span>
                        <span className="text-lg font-bold text-violet-800">Rp {rp(recMarketplace3mm)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1">
                    Tarif akrilik: 2mm Rp {rp(akrilik2Rate)}/cm² · 3mm Rp {rp(akrilik3Rate)}/cm² — Selisih 3mm − 2mm: <b>Rp {rp(totalHpp3mm - totalHpp2mm)}</b> (HPP) · <b>Rp {rp(profit2mm - profit3mm)}</b> (profit)
                  </div>
                </div>

              </CardContent>
            </Card>

            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
              <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="bg-green-500 hover:bg-green-600 text-white">
                {saveMut.isPending ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </div>
      <ShopeeImportDialog
        open={shopeeOpen}
        onOpenChange={setShopeeOpen}
        onImported={() => {
          qc.invalidateQueries({ queryKey: ["orders"] });
          qc.invalidateQueries({ queryKey: ["draft-available"] });
          qc.invalidateQueries({ queryKey: ["rs-available"] });
        }}
      />
      </div>




      <Card>
        <CardHeader className="pb-3 px-3 pt-3 sm:p-6">
          <div className="flex items-center gap-2 flex-wrap">
            <Input placeholder="Cari no order / resi / nama / kota / text..." value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-xs" />
            <Select value={srcFilter} onValueChange={setSrcFilter}>
              <SelectTrigger className="w-40"><SelectValue/></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua sumber</SelectItem>
                {SOURCES.map((s) => <SelectItem key={s} value={s}>{s.toUpperCase()}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground ml-auto">{filtered.length} order</span>
          </div>
        </CardHeader>
        <CardContent className="px-3 pb-3 sm:p-6 sm:pt-0 sm:overflow-x-auto">
          {/* ===== Mobile: tampilan kartu (clean, tanpa scroll horizontal) ===== */}
          {ordersQ.isLoading ? <div className="sm:hidden py-6 text-center text-muted-foreground text-sm">Memuat...</div> : (
          <div className="sm:hidden space-y-3">
            {paged.map((o: any) => {
              const its = (o.order_items ?? []) as any[];
              const isExp = !!expanded[o.id];
              const firstText = its.length ? (its[0].text_neon || its[0].manual_name || "Item") : (o.text_neon || "-");
              const moreLabel = its.length > 1 ? ` +${its.length - 1} lainnya` : "";
              const firstIt = its[0];
              const code = firstIt && (Array.isArray(firstIt.projects) ? firstIt.projects[0]?.code : firstIt.projects?.code);
              const d = o.co_date ? new Date(o.co_date) : null;
              const day = d && !isNaN(d.getTime()) ? format(d, "dd") : "--";
              const mon = d && !isNaN(d.getTime()) ? format(d, "MMM", { locale: idLocale }) : "";
              const yr = d && !isNaN(d.getTime()) ? format(d, "yyyy") : "";
              return (
                <div key={o.id} className="rounded-xl border bg-card p-3 shadow-sm">
                  <div className="flex items-stretch gap-3">
                    <div className="flex flex-col items-center justify-center shrink-0 w-14 rounded-lg bg-muted/60 border py-2">
                      <span className="text-[10px] uppercase font-semibold text-primary tracking-wide">{mon}</span>
                      <span className="text-2xl font-black leading-none">{day}</span>
                      <span className="text-[10px] text-muted-foreground mt-0.5">{yr}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold truncate">{o.order_no}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge variant={o.status === "active" ? "default" : o.status === "return" ? "destructive" : "secondary"} className="text-[10px]">
                            {STATUS_LABEL[(o.status as OrderStatus) ?? "active"] ?? o.status ?? "Aktif"}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">{o.source}</Badge>
                        </div>
                      </div>
                      <div className="mt-1 text-xs min-w-0">
                        <div className="truncate font-medium" title={o.username ?? ""}>{o.username ?? "-"}</div>
                        <div className="truncate text-muted-foreground" title={o.kota ?? ""}>{o.kota ?? ""}</div>
                      </div>
                      <div className="mt-1.5">
                        <button type="button" onClick={() => openEdit(o)} className={`text-left text-sm hover:underline leading-snug ${its.length ? "text-primary" : "text-muted-foreground italic"}`}>
                          {firstText}
                        </button>
                        <span className="text-xs text-muted-foreground">{moreLabel}</span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {code && (
                            <span className="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded border border-primary/60 text-primary bg-primary/10">{code}</span>
                          )}
                          {isReady && o.status === "return" && (
                            <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Produk Retur</span>
                          )}
                          {!its.length && <span className="text-[10px] text-muted-foreground">riwayat produk (sudah dipindah)</span>}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="rounded-md bg-muted/50 px-2 py-1.5 flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Titik</span><span className="font-bold">{o.titik}</span>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2 py-1.5 flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">HPP</span><span className="font-bold">{rp(Number(o.hpp))}</span>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2 py-1.5 flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Payment</span><span className="font-bold">{rp(Number(o.payment) + Number(o.split))}</span>
                    </div>
                    <div className={`rounded-md px-2 py-1.5 flex items-center justify-between gap-1 ${Number(o.profit) >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                      <span>Profit</span><span className="font-bold">{rp(Number(o.profit))}</span>
                    </div>
                  </div>

                  <div className="mt-2 pt-2 border-t border-dashed flex items-center justify-end gap-1">
                    {its.length > 1 && (
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => setExpanded((e) => ({ ...e, [o.id]: !e[o.id] }))}>
                        {isExp ? <ChevronDown className="h-4 w-4 mr-1"/> : <ChevronRight className="h-4 w-4 mr-1"/>}
                        {its.length} item
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" title="Duplikat" onClick={() => openDuplicate(o)}><Copy className="h-4 w-4"/></Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => openEdit(o)}><Pencil className="h-4 w-4"/></Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => { if (confirm(`Hapus ${o.order_no}?`)) delMut.mutate(o.id); }}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                  </div>

                  {isExp && its.length > 1 && (
                    <div className="mt-2 space-y-1.5">
                      {its.map((it: any) => {
                        const itCode = it.projects && (Array.isArray(it.projects) ? it.projects[0]?.code : it.projects?.code);
                        return (
                          <div key={it.id} className="rounded-lg bg-muted/30 border px-2.5 py-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">#{it.position} · {it.kind === "custom" ? "Custom" : it.kind === "ready_stock_ref" ? "Ready Stock (ref)" : it.kind === "draft_ref" ? "Draft (ref)" : "Ready Stock (manual)"}</span>
                              <span className="font-semibold shrink-0">HPP {rp(Number(it.item_hpp ?? 0))}</span>
                            </div>
                            <div className="mt-1 font-medium">{it.text_neon || it.manual_name || "-"}</div>
                            {itCode && (
                              <span className="mt-1 inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded border border-primary/60 text-primary bg-primary/10">{itCode}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && <div className="text-center text-muted-foreground py-8 text-sm">Belum ada order</div>}
          </div>
          )}

          {/* ===== Desktop: tabel penuh ===== */}
          <div className="hidden sm:block">
          {ordersQ.isLoading ? <div>Memuat...</div> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"></TableHead>
                  <SortableHead label="No" col="order_no" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="Tgl" col="co_date" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="Sumber" col="source" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="Status" col="status" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="User / Kota" col="username" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="Produk" col="text_neon" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortableHead label="Titik" col="titik" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
                  <SortableHead label="HPP" col="hpp" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
                  <SortableHead label="Payment" col="payment" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
                  <SortableHead label="Profit" col="profit" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((o: any) => {
                  const its = (o.order_items ?? []) as any[];
                  const isExp = !!expanded[o.id];
                  const firstText = its.length ? (its[0].text_neon || its[0].manual_name || "Item") : (o.text_neon || "-");
                  const moreLabel = its.length > 1 ? ` +${its.length - 1} lainnya` : "";
                  return (
                    <React.Fragment key={o.id}>
                      <TableRow className={isExp ? "bg-muted/30" : ""}>
                        <TableCell className="p-1">
                          {its.length > 1 && (
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setExpanded((e) => ({ ...e, [o.id]: !e[o.id] }))}>
                              {isExp ? <ChevronDown className="h-4 w-4"/> : <ChevronRight className="h-4 w-4"/>}
                            </Button>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{o.order_no}</TableCell>
                        <TableCell className="text-xs">{o.co_date ?? "-"}</TableCell>
                        <TableCell><Badge variant="outline">{o.source}</Badge></TableCell>
                        <TableCell>
                          <Badge variant={o.status === "active" ? "default" : o.status === "return" ? "destructive" : "secondary"}>
                            {STATUS_LABEL[(o.status as OrderStatus) ?? "active"] ?? o.status ?? "Aktif"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs max-w-[160px]">
                          <div className="truncate" title={o.username ?? ""} style={{ direction: "rtl", textAlign: "left" }}>
                            <bdi>{o.username ?? "-"}</bdi>
                          </div>
                          <div className="truncate text-muted-foreground" title={o.kota ?? ""} style={{ direction: "rtl", textAlign: "left" }}>
                            <bdi>{o.kota ?? ""}</bdi>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs truncate">
                          <button type="button" onClick={() => openEdit(o)} className={`text-left hover:underline ${its.length ? "text-primary" : "text-muted-foreground italic"}`} title={firstText}>
                            {firstText}
                          </button>
                          <span className="text-xs text-muted-foreground">{moreLabel}</span>
                          {(() => {
                            const firstIt = its[0];
                            const code = firstIt && (Array.isArray(firstIt.projects) ? firstIt.projects[0]?.code : firstIt.projects?.code);
                            return code ? (
                              <div className="mt-0.5">
                                <span className="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded border border-primary/60 text-primary bg-primary/10">
                                  {code}
                                </span>
                              </div>
                            ) : null;
                          })()}
                          {isReady && o.status === "return" && (
                            <div className="mt-0.5">
                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Produk Retur</span>
                            </div>
                          )}
                          {!its.length && (
                            <div className="text-[10px] text-muted-foreground">riwayat produk (sudah dipindah)</div>
                          )}

                        </TableCell>
                        <TableCell className="text-right">{o.titik}</TableCell>
                        <TableCell className="text-right">{rp(Number(o.hpp))}</TableCell>
                        <TableCell className="text-right">{rp(Number(o.payment) + Number(o.split))}</TableCell>
                        <TableCell className={`text-right font-medium ${Number(o.profit) >= 0 ? "text-emerald-600" : "text-destructive"}`}>{rp(Number(o.profit))}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" title="Duplikat" onClick={() => openDuplicate(o)}><Copy className="h-4 w-4"/></Button>
                          <Button size="icon" variant="ghost" onClick={() => openEdit(o)}><Pencil className="h-4 w-4"/></Button>
                          <Button size="icon" variant="ghost" onClick={() => { if (confirm(`Hapus ${o.order_no}?`)) delMut.mutate(o.id); }}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                        </TableCell>
                      </TableRow>
                      {isExp && its.map((it: any, i: number) => (
                        <TableRow key={it.id} className="bg-muted/10">
                          <TableCell></TableCell>
                          <TableCell colSpan={5} className="text-xs pl-8">
                            <span className="text-muted-foreground">#{it.position} · {it.kind === "custom" ? "Custom" : it.kind === "ready_stock_ref" ? "Ready Stock (ref)" : it.kind === "draft_ref" ? "Draft (ref)" : "Ready Stock (manual)"}</span>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{it.text_neon || it.manual_name || "-"}</div>
                            {(() => {
                              const code = it.projects && (Array.isArray(it.projects) ? it.projects[0]?.code : it.projects?.code);
                              return code ? (
                                <div className="mt-0.5">
                                  <span className="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded border border-primary/60 text-primary bg-primary/10">
                                    {code}
                                  </span>
                                </div>
                              ) : null;
                            })()}
                          </TableCell>
                          <TableCell className="text-right text-xs">{it.titik ?? 0}</TableCell>
                          <TableCell className="text-right text-xs">{rp(Number(it.item_hpp ?? 0))}</TableCell>
                          <TableCell className="text-right text-xs">{it.kind === "ready_stock_manual" ? rp(Number(it.manual_price ?? 0)) : "-"}</TableCell>
                          <TableCell colSpan={2}></TableCell>
                        </TableRow>
                      ))}
                    </React.Fragment>
                  );
                })}
                {filtered.length === 0 && <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground py-8">Belum ada order</TableCell></TableRow>}
              </TableBody>
            </Table>
          )}
          </div>
          {filtered.length > 0 && (
            <div className="pt-3">
              <TablePagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={setPageSize} label="order" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// (React imported at top)

// -------- ItemCard --------
function ItemCard({
  item, index, priceMap, rsList, draftsList, excludeRsId, excludeDraftId, expanded, onToggleExpand, onChange, onDelete, onPickStock,
}: {
  item: ItemForm;
  index: number;
  priceMap: Record<string, number>;
  rsList: any[];
  draftsList: any[];
  excludeRsId?: string;
  excludeDraftId?: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onChange: (patch: Partial<ItemForm>) => void;
  onDelete: () => void;
  onPickStock: (sourceId: string) => void;
}) {
  const ledMeterNum = num(item.led_meter);
  const suggested = suggestAdaptor(ledMeterNum);
  const variantPrice = priceMap[item.adaptor_type] ?? suggested.defaultPrice;
  const adaptorCost = item.adaptor_manual ? num(item.adaptor) : variantPrice;
  const itemHpp = item.kind === "ready_stock_ref"
    ? Number(rsList.find((r) => r.id === item.source_ready_stock_order_id)?.hpp ?? 0)
    : item.kind === "draft_ref"
    ? Number(draftsList.find((r) => r.id === item.source_draft_order_id)?.hpp ?? 0)
    : calcItemHpp(item, priceMap);

  const kindStyle = item.kind === "custom"
    ? { border: "border-l-4 border-l-indigo-500", bg: "bg-indigo-50/60", badge: "bg-indigo-100 text-indigo-800", label: "Custom" }
    : item.kind === "ready_stock_ref"
    ? { border: "border-l-4 border-l-emerald-500", bg: "bg-emerald-50/60", badge: "bg-emerald-100 text-emerald-800", label: "Ready Stock" }
    : item.kind === "draft_ref"
    ? { border: "border-l-4 border-l-amber-500", bg: "bg-amber-50/60", badge: "bg-amber-100 text-amber-800", label: "Draft" }
    : { border: "border-l-4 border-l-orange-500", bg: "bg-orange-50/60", badge: "bg-orange-100 text-orange-800", label: "Manual" };

  const titleText = item.kind === "ready_stock_manual"
    ? (item.manual_name || "Ready Stock manual")
    : item.kind === "ready_stock_ref"
    ? (rsList.find((r) => r.id === item.source_ready_stock_order_id)?.text_neon || "Pilih ready stock/retur…")
    : item.kind === "draft_ref"
    ? (draftsList.find((r) => r.id === item.source_draft_order_id)?.text_neon || "Pilih draft…")
    : (item.text_neon || "Belum diisi");


  return (
    <Card className={`border-slate-300 ${kindStyle.border} shadow-sm`}>
      <CardHeader
        className={`p-3 pb-2 flex-row items-center justify-between space-y-0 cursor-pointer ${kindStyle.bg} rounded-t-lg`}
        onClick={onToggleExpand}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button type="button" className="shrink-0" onClick={(e) => { e.stopPropagation(); onToggleExpand(); }} aria-label={expanded ? "Tutup" : "Buka"}>
            {expanded ? <ChevronDown className="h-4 w-4 text-slate-600"/> : <ChevronRight className="h-4 w-4 text-slate-600"/>}
          </button>
          <Badge className={`${kindStyle.badge} border-0`}>#{item.position}</Badge>
          <span className={`text-xs px-2 py-0.5 rounded-full ${kindStyle.badge}`}>{kindStyle.label}</span>
          <span className="font-medium text-sm truncate" title={titleText}>{titleText}</span>
          <span className="text-xs text-muted-foreground shrink-0 ml-auto pr-2">HPP: <span className="font-semibold text-foreground">Rp {rp(itemHpp)}</span></span>
        </div>
        <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); onDelete(); }}><Trash2 className="h-4 w-4 text-destructive"/></Button>
      </CardHeader>
      {expanded && (
      <CardContent className="p-3 pt-2">
        <div className="mb-2">
          <Label className="text-xs">Jenis Produk</Label>
          <Select value={item.kind} onValueChange={(v) => onChange({ kind: v as ItemKind })}>
            <SelectTrigger className="h-8 w-full sm:w-64"><SelectValue/></SelectTrigger>
            <SelectContent>
              <SelectItem value="custom">Custom (Neon Sign)</SelectItem>
              <SelectItem value="ready_stock_ref">Ambil dari Ready Stock / Retur</SelectItem>
              <SelectItem value="draft_ref">Ambil dari Draft</SelectItem>
              <SelectItem value="ready_stock_manual">Ready Stock / Manual</SelectItem>
            </SelectContent>
          </Select>

        </div>

        {item.kind === "custom" && item._consume_source_id && (
          <p className="mb-2 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2">
            Data disalin dari produk <b>{item._consume_source_no || "ready stock/retur"}</b>. Setelah disimpan, isi produk pada order sumber dikosongkan (HPP jadi 0) dan project/garapannya berpindah ke order ini.
          </p>
        )}
        {item.kind === "custom" && (
          <div className="grid sm:grid-cols-2 gap-2">
            <div className="sm:col-span-2"><Label>TEXT Neon *</Label><Input value={item.text_neon} onChange={(e) => onChange({ text_neon: e.target.value })}/></div>
            <div><Label>Akrilik P (cm)</Label><Input type="number" value={item.akrilik_p} onChange={(e) => onChange({ akrilik_p: e.target.value })}/></div>
            <div><Label>Akrilik L (cm)</Label><Input type="number" value={item.akrilik_l} onChange={(e) => onChange({ akrilik_l: e.target.value })}/></div>
            <div><Label>LED (meter)</Label><Input type="number" step="0.1" value={item.led_meter} onChange={(e) => onChange({ led_meter: e.target.value })}/></div>
            <div><Label>Titik</Label><Input type="number" value={item.titik} onChange={(e) => onChange({ titik: e.target.value })}/></div>
            <div><Label>Kabel (m) — kosongkan auto</Label><Input type="number" step="0.1" value={item.kabel_meter} onChange={(e) => onChange({ kabel_meter: e.target.value })}/></div>
            <div><Label>Kabel Socket (m)</Label><Input type="number" step="0.1" value={item.kabel_socket_meter} onChange={(e) => onChange({ kabel_socket_meter: e.target.value })}/></div>
            <div className="sm:col-span-2 rounded-lg border bg-slate-50/60 p-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">Adaptor</Label>
                <span className="text-xs text-muted-foreground">LED {ledMeterNum || 0}m → saran <b>{suggested.label}</b></span>
              </div>
              <Select value={item.adaptor_type} onValueChange={(v) => onChange({ adaptor_type: v, adaptor_manual: false })}>
                <SelectTrigger className="h-8"><SelectValue/></SelectTrigger>
                <SelectContent>
                  {ADAPTOR_VARIANTS.map((a) => {
                    const price = priceMap[a.key] ?? a.defaultPrice;
                    return <SelectItem key={a.key} value={a.key}>{a.label} (≤{a.maxLed}m) — Rp {rp(price)}</SelectItem>;
                  })}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2">
                <Checkbox id={`am-${item._key}`} checked={item.adaptor_manual} onCheckedChange={(v) => {
                  const c = !!v;
                  onChange({ adaptor_manual: c, adaptor: c ? String(variantPrice) : "" });
                }}/>
                <Label htmlFor={`am-${item._key}`} className="cursor-pointer text-xs">Override manual (Rp {rp(adaptorCost)})</Label>
              </div>
              {item.adaptor_manual && <Input type="number" value={item.adaptor} onChange={(e) => onChange({ adaptor: e.target.value })}/>}
            </div>
            <div><Label>Modul</Label><Input type="number" value={item.modul} onChange={(e) => onChange({ modul: e.target.value })}/></div>
            <div><Label>Socket DC</Label><Input type="number" value={item.socket_dc} onChange={(e) => onChange({ socket_dc: e.target.value })}/></div>
            <div><Label>Baut Fischer</Label><Input type="number" value={item.baut_fischer} onChange={(e) => onChange({ baut_fischer: e.target.value })}/></div>
            <div className="sm:col-span-2 flex items-center gap-2">
              <Checkbox id={`od-${item._key}`} checked={item.use_outdoor} onCheckedChange={(v) => {
                const c = !!v;
                onChange({ use_outdoor: c, outdoor_cost: c ? String(num(item.titik) * 2000 || 0) : "" });
              }}/>
              <Label htmlFor={`od-${item._key}`} className="cursor-pointer text-sm">Outdoor <span className="text-xs text-muted-foreground">— auto titik × 2.000</span></Label>
            </div>
            {item.use_outdoor && (
              <div><Label>Biaya Outdoor (Rp)</Label><Input type="number" value={item.outdoor_cost} onChange={(e) => onChange({ outdoor_cost: e.target.value })}/></div>
            )}
            <div className="sm:col-span-2"><Label>Catatan item</Label><Textarea rows={1} value={item.notes} onChange={(e) => onChange({ notes: e.target.value })}/></div>
          </div>
        )}

        {item.kind === "ready_stock_ref" && (
          <div className="space-y-2">
            <Label>Pilih Ready Stock / Produk Retur</Label>
            <Select value={item.source_ready_stock_order_id} onValueChange={(v) => onPickStock(v)}>
              <SelectTrigger><SelectValue placeholder="Pilih produk ready stock atau retur..."/></SelectTrigger>
              <SelectContent>
                {rsList.filter((r) => r.id !== excludeRsId).map((r: any) => (
                  <SelectItem key={r.id} value={r.id}>
                    <Package className="h-3 w-3 inline mr-1"/>
                    {r.is_return && <span className="mr-1 text-[10px] font-semibold px-1 py-0.5 rounded bg-rose-100 text-rose-700">RETUR</span>}
                    {r.order_no} — {r.text_neon || "(tanpa nama)"} · HPP Rp {rp(Number(r.hpp))}
                  </SelectItem>
                ))}
                {rsList.length === 0 && <div className="p-2 text-xs text-muted-foreground">Belum ada ready-stock/retur tersedia.</div>}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded p-2">
              Setelah produk dipilih, form otomatis berubah menjadi <b>Custom (Neon Sign)</b> berisi data produk tersebut dan bisa diedit. Isi produk pada order sumber (mis. order <b>RETUR</b>) akan dikosongkan dengan HPP 0, sedangkan project & data garapannya berpindah ke order ini.
            </p>
            <div><Label>Catatan item</Label><Textarea rows={1} value={item.notes} onChange={(e) => onChange({ notes: e.target.value })}/></div>
          </div>
        )}


        {item.kind === "draft_ref" && (
          <div className="space-y-2">
            <Label>Pilih Draft</Label>
            <Select value={item.source_draft_order_id} onValueChange={(v) => onChange({ source_draft_order_id: v })}>
              <SelectTrigger><SelectValue placeholder="Pilih draft yang akan dijadikan order..."/></SelectTrigger>
              <SelectContent>
                {draftsList.filter((r) => r.id !== excludeDraftId).map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    <FileEdit className="h-3 w-3 inline mr-1"/> {r.order_no} — {r.text_neon || "(tanpa nama)"}
                    {r.username ? ` · ${r.username}` : ""} · HPP Rp {rp(Number(r.hpp))}
                  </SelectItem>
                ))}
                {draftsList.length === 0 && <div className="p-2 text-xs text-muted-foreground">Belum ada draft tersedia.</div>}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
              Setelah order ini disimpan sebagai <b>Aktif/Retur/Ready Stock</b>, draft yang dipilih otomatis mengikuti nomor order ini dan hilang dari halaman Draft.
            </p>
            <div><Label>Catatan item</Label><Textarea rows={1} value={item.notes} onChange={(e) => onChange({ notes: e.target.value })}/></div>
          </div>
        )}



        {item.kind === "ready_stock_manual" && (
          <div className="grid sm:grid-cols-3 gap-2">
            <div className="sm:col-span-3"><Label>Nama Produk *</Label><Input value={item.manual_name} onChange={(e) => onChange({ manual_name: e.target.value })}/></div>
            <div><Label>Harga Jual (Rp)</Label><Input type="number" value={item.manual_price} onChange={(e) => onChange({ manual_price: e.target.value })}/></div>
            <div><Label>HPP (Rp)</Label><Input type="number" value={item.manual_hpp} onChange={(e) => onChange({ manual_hpp: e.target.value })}/></div>
            <div className="sm:col-span-3"><Label>Catatan item</Label><Textarea rows={1} value={item.notes} onChange={(e) => onChange({ notes: e.target.value })}/></div>
          </div>
        )}
      </CardContent>
      )}
    </Card>

  );
}


function SortableHead({
  label, col, sortKey, sortDir, onClick, align,
}: {
  label: string; col: string; sortKey: string; sortDir: "asc" | "desc";
  onClick: (k: any) => void; align?: "right";
}) {
  const active = sortKey === col;
  const Icon = active ? (sortDir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead className={align === "right" ? "text-right" : undefined}>
      <button type="button" onClick={() => onClick(col)}
        className={`inline-flex items-center gap-1 select-none hover:text-foreground transition-colors ${active ? "text-foreground font-semibold" : ""} ${align === "right" ? "flex-row-reverse" : ""}`}>
        <span>{label}</span>
        <Icon className={`h-3 w-3 ${active ? "opacity-100" : "opacity-40"}`} />
      </button>
    </TableHead>
  );
}
