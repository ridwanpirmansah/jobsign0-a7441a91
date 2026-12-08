import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, isStaff } from "@/hooks/useCurrentUser";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ALL_EMPLOYEES, selectJobLogsForApproval } from "@/lib/job-log-approval";
import { Check, CheckCheck, X, SlidersHorizontal, Wrench, Sun, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";

export const Route = createFileRoute("/_authenticated/approvals")({
  component: ApprovalsPage,
  head: () => ({ meta: [
    { title: "Approval Job Log Karyawan | Fuji Electric" },
    { name: "description", content: "Tinjau dan setujui job log karyawan satu per satu, sebagian, atau seluruh antrian per karyawan." },
    { property: "og:title", content: "Approval Job Log Karyawan | Fuji Electric" },
    { property: "og:description", content: "Persetujuan job log karyawan yang aman dan dapat dipilih per karyawan." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

function fmtIDR(n: number) { return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0); }

type JobLogRow = {
  id: string;
  employee_id: string;
  log_date: string;
  qty: number;
  amount: number;
  note: string | null;
  status: string;
  project_id?: string | null;
  source_order_id?: string | null;
  is_repair: boolean | null;
  repair_reason: string | null;
  photo_url?: string | null;
  employee?: { full_name: string; employee_code: string; type?: string | null } | null;
  project?: { code: string; title: string; parent_order_id?: string | null } | null;
  rate?: { name: string; unit: string; rate_per_unit: number } | null;
  order?: { order_no: string; text_neon: string; outdoor_cost?: number | null } | null;
  _outdoor?: boolean;
};

function TypeBadge({ type }: { type?: string | null }) {
  if (type === "harian") return <Badge className="bg-sky-500 text-white text-[10px]">Harian</Badge>;
  if (type === "borongan") return <Badge className="bg-violet-500 text-white text-[10px]">Borongan</Badge>;
  return null;
}

function OutdoorBadge() {
  return <Badge className="bg-cyan-600 text-white text-[10px]"><Sun className="h-3 w-3 mr-0.5" />Outdoor</Badge>;
}

function ApprovalsPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [partialOpen, setPartialOpen] = useState(false);
  const [partialLog, setPartialLog] = useState<JobLogRow | null>(null);
  const [partialQty, setPartialQty] = useState("");
  const [partialAmount, setPartialAmount] = useState("");
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [approveEmployeeId, setApproveEmployeeId] = useState(ALL_EMPLOYEES);
  const [countdown, setCountdown] = useState(5);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (approveAllOpen) {
      setCountdown(5);
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            timerRef.current = null;
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [approveAllOpen]);

  const approveAll = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        const { error } = await supabase.rpc("approve_job_log", { _id: id, _status: "approved" });
        if (error) throw error;
      }
    },
    onSuccess: (_, ids) => {
      toast.success(`${ids.length} job log disetujui`);
      qc.invalidateQueries({ queryKey: ["pending-logs"] });
      setApproveAllOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: logs } = useQuery({
    queryKey: ["pending-logs"],
    queryFn: async () => {
      const rows = (await supabase.from("job_logs")
        .select("*, employee:employees(full_name,employee_code,type), project:projects(code,title,parent_order_id), rate:job_rates(name,unit,rate_per_unit), order:orders!source_order_id(order_no,text_neon,outdoor_cost)")
        .eq("status", "pending").order("created_at", { ascending: false })).data as unknown as JobLogRow[] ?? [];

      // Untuk reparasi tanpa tautan project langsung, ambil kode project dari order sumber
      const repairOrderIds = [...new Set(rows.filter((r) => r.is_repair && !r.project && r.source_order_id).map((r) => r.source_order_id))] as string[];
      const repairProjectMap = new Map<string, { code: string; title: string }>();
      if (repairOrderIds.length) {
        const { data: projs } = await supabase.from("projects").select("code,title,parent_order_id").in("parent_order_id", repairOrderIds);
        (projs ?? []).forEach((p) => { if (p.parent_order_id) repairProjectMap.set(p.parent_order_id, { code: p.code, title: p.title }); });
      }
      rows.forEach((r) => {
        if (r.is_repair && !r.project && r.source_order_id) {
          const p = repairProjectMap.get(r.source_order_id);
          if (p) r.project = p;
        }
      });

      const projectIds = [...new Set(rows.map((r) => r.project_id ?? null).filter(Boolean))] as string[];
      const parentIds = [...new Set(rows.map((r) => r.project?.parent_order_id).filter(Boolean))] as string[];
      const outdoorProjects = new Set<string>();
      if (projectIds.length) {
        const { data: items } = await supabase.from("order_items").select("project_id,outdoor_cost").in("project_id", projectIds);
        (items ?? []).forEach((it) => { if (it.project_id && Number(it.outdoor_cost ?? 0) > 0) outdoorProjects.add(it.project_id); });
      }
      let outdoorMap = new Map<string, boolean>();
      if (parentIds.length) {
        const { data: parents } = await supabase.from("orders").select("id,outdoor_cost").in("id", parentIds);
        outdoorMap = new Map((parents ?? []).map((o) => [o.id, Number(o.outdoor_cost ?? 0) > 0]));
      }
      return rows.map((r) => ({
        ...r,
        _outdoor: r.is_repair
          ? Number(r.order?.outdoor_cost ?? 0) > 0
          : (!!(r.project_id && outdoorProjects.has(r.project_id)) ||
             !!(r.project?.parent_order_id && outdoorMap.get(r.project.parent_order_id))),
      }));
    },
  });


  const employeeOptions = useMemo(() => {
    const options = new Map<string, { id: string; name: string; count: number }>();
    (logs ?? []).forEach((log) => {
      const current = options.get(log.employee_id);
      options.set(log.employee_id, {
        id: log.employee_id,
        name: log.employee?.full_name || log.employee?.employee_code || "Karyawan",
        count: (current?.count ?? 0) + 1,
      });
    });
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [logs]);

  const approvalLogs = useMemo(
    () => selectJobLogsForApproval(logs ?? [], approveEmployeeId),
    [logs, approveEmployeeId],
  );
  const selectedEmployee = employeeOptions.find((employee) => employee.id === approveEmployeeId);

  const decide = useMutation({
    mutationFn: async (args: { id: string; status: "approved" | "rejected"; qty?: number; amount?: number }) => {
      const { error } = await supabase.rpc("approve_job_log", {
        _id: args.id,
        _status: args.status,
        _qty: args.qty ?? undefined,
        _amount: args.amount ?? undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Status diperbarui");
      qc.invalidateQueries({ queryKey: ["pending-logs"] });
      setPartialOpen(false);
      setPartialLog(null);
      setPartialQty(""); setPartialAmount("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openPartial = (l: JobLogRow) => {
    setPartialLog(l);
    setPartialQty(String(l.qty));
    setPartialAmount("");
    setPartialOpen(true);
  };

  const submitPartial = () => {
    if (!partialLog) return;
    const qty = Number(partialQty);
    if (!qty || qty <= 0) { toast.error("Qty harus lebih dari 0"); return; }
    if (qty > Number(partialLog.qty)) { toast.error(`Qty tidak boleh melebihi qty awal (${partialLog.qty})`); return; }
    const amt = partialAmount.trim() === "" ? undefined : Number(partialAmount);
    if (amt !== undefined && (isNaN(amt) || amt < 0)) { toast.error("Nominal tidak valid"); return; }
    const maxAmt = Number(partialLog.amount) || 0;
    if (amt !== undefined && amt > maxAmt) { toast.error(`Nominal tidak boleh melebihi upah awal (${fmtIDR(maxAmt)})`); return; }
    decide.mutate({ id: partialLog.id, status: "approved", qty, amount: amt });
  };

  if (!isStaff(me?.role)) return <p className="text-sm text-slate-500">Akses ditolak.</p>;

  return (
    <div className="space-y-6 max-w-7xl">
      <div><h1 className="text-2xl font-bold text-slate-900">Approval Job Log</h1><p className="text-sm text-slate-500">Tinjau laporan garapan & klaim reparasi karyawan</p></div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap space-y-0">
          <CardTitle className="text-base">Antrian ({logs?.length ?? 0})</CardTitle>
          {!!logs?.length && (
            <Button size="sm" className="bg-emerald-500 hover:bg-emerald-600 text-white" onClick={() => { setApproveEmployeeId(ALL_EMPLOYEES); setApproveAllOpen(true); }}>
              <CheckCheck className="h-4 w-4 mr-1.5" /> Setujui Semua
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobile cards */}
          <div className="md:hidden space-y-3 p-3">
            {logs?.map((l) => (
              <div key={l.id} className={`rounded-xl border p-3 shadow-sm space-y-2 ${l.is_repair ? "border-orange-200 bg-orange-50/40" : "border-slate-200 bg-white"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {l.is_repair && <Badge className="bg-orange-500 text-white text-[10px]"><Wrench className="h-3 w-3 mr-0.5" />Reparasi</Badge>}
                      {l._outdoor && <OutdoorBadge />}
                      <span className="font-semibold text-slate-900 truncate">{l.employee?.full_name}</span>
                      <TypeBadge type={l.employee?.type} />
                    </div>
                    <div className="text-xs text-slate-500">{format(new Date(l.log_date), "EEE, dd MMM yyyy", { locale: idLocale })}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-slate-900">{fmtIDR(Number(l.amount))}</div>
                    <div className="text-xs text-slate-500">{l.qty} × {l.rate?.unit}</div>
                  </div>
                </div>
                {l.is_repair && (l.order || l.project) && (
                  <div className="text-xs leading-tight rounded-md bg-orange-100/60 px-2 py-1.5">
                    {l.project && (
                      <div><span className="font-mono text-slate-500">{l.project.code}</span> · <span className="font-medium text-slate-800">{l.project.title}</span></div>
                    )}
                    {l.order && (
                      <div><span className="text-orange-700 font-medium">Order #{l.order.order_no}</span> · <span className="text-slate-800">{l.order.text_neon}</span></div>
                    )}
                  </div>
                )}
                {!l.is_repair && l.project && (
                  <div className="text-xs leading-tight rounded-md bg-slate-50 px-2 py-1.5">
                    <span className="font-mono text-slate-500">{l.project.code}</span> · <span className="font-medium text-slate-800">{l.project.title}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-xs">{l.rate?.name}</Badge>
                  {l.photo_url && (
                    <a href={l.photo_url} target="_blank" rel="noreferrer" className="text-xs text-sky-700 underline">Lihat foto</a>
                  )}
                </div>
                {(l.repair_reason || l.note) && (
                  <div className="text-xs text-slate-600 italic border-t border-dashed border-slate-200 pt-2">"{l.repair_reason || l.note}"</div>
                )}
                <div className="flex gap-1 flex-wrap">
                  <Button size="sm" variant="outline" className="border-emerald-200 text-emerald-700 hover:bg-emerald-50" onClick={() => decide.mutate({ id: l.id, status: "approved" })}>
                    <Check className="h-4 w-4 mr-1" /> Setuju
                  </Button>
                  <Button size="sm" variant="outline" className="border-amber-200 text-amber-700 hover:bg-amber-50" onClick={() => openPartial(l)}>
                    <SlidersHorizontal className="h-4 w-4 mr-1" /> Sebagian
                  </Button>
                  <Button size="sm" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => decide.mutate({ id: l.id, status: "rejected" })}>
                    <X className="h-4 w-4 mr-1" /> Tolak
                  </Button>
                </div>
              </div>
            ))}
            {!logs?.length && <div className="text-center py-8"><Badge variant="secondary">Tidak ada antrian</Badge></div>}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Karyawan</TableHead><TableHead>Jenis</TableHead><TableHead>Project / Order</TableHead><TableHead>Tarif</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Upah</TableHead><TableHead>Catatan</TableHead><TableHead>Foto</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
              <TableBody>
                {logs?.map((l) => (
                  <TableRow key={l.id} className={l.is_repair ? "bg-orange-50/40" : ""}>
                    <TableCell>{format(new Date(l.log_date), "EEE, dd MMM", { locale: idLocale })}</TableCell>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{l.employee?.full_name}</span>
                        <TypeBadge type={l.employee?.type} />
                      </div>
                    </TableCell>
                    <TableCell>
                      {l.is_repair
                        ? <Badge className="bg-orange-500 text-white"><Wrench className="h-3 w-3 mr-1" />Reparasi</Badge>
                        : <Badge variant="outline">Garapan</Badge>}
                      {l._outdoor && <span className="ml-1 inline-flex"><OutdoorBadge /></span>}
                    </TableCell>
                    <TableCell>
                      {l.is_repair && (l.order || l.project) ? (
                        <div className="leading-tight">
                          {l.project && <div className="font-mono text-xs text-slate-500">{l.project.code}</div>}
                          <div className="font-medium text-slate-900">{l.project?.title ?? l.order?.text_neon}</div>
                          {l.order && <div className="text-xs text-orange-700 font-mono">#{l.order.order_no} · {l.order.text_neon}</div>}
                        </div>
                      ) : l.project ? (
                        <div className="leading-tight">
                          <div className="font-mono text-xs text-slate-500">{l.project.code}</div>
                          <div className="font-medium text-slate-900">{l.project.title}</div>
                        </div>
                      ) : "—"}
                    </TableCell>
                    <TableCell>{l.rate?.name}</TableCell>
                    <TableCell className="text-right">{l.qty}</TableCell>
                    <TableCell className="text-right font-medium">{fmtIDR(Number(l.amount))}</TableCell>
                    <TableCell className="text-xs text-slate-500 max-w-xs truncate">{l.repair_reason || l.note || ""}</TableCell>
                    <TableCell className="text-xs">
                      {l.photo_url
                        ? <a href={l.photo_url} target="_blank" rel="noreferrer" className="text-sky-700 underline inline-flex items-center gap-1"><ImageIcon className="h-3.5 w-3.5" />Lihat</a>
                        : <span className="text-slate-400">—</span>}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" title="Setuju penuh" onClick={() => decide.mutate({ id: l.id, status: "approved" })}><Check className="h-4 w-4 text-emerald-600" /></Button>
                      <Button size="sm" variant="ghost" title="Setujui sebagian" onClick={() => openPartial(l)}><SlidersHorizontal className="h-4 w-4 text-amber-600" /></Button>
                      <Button size="sm" variant="ghost" title="Tolak" onClick={() => decide.mutate({ id: l.id, status: "rejected" })}><X className="h-4 w-4 text-red-600" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!logs?.length && <TableRow><TableCell colSpan={10} className="text-center py-8 text-slate-500"><Badge variant="secondary">Tidak ada antrian</Badge></TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={partialOpen} onOpenChange={setPartialOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Setujui Sebagian</DialogTitle>
            <DialogDescription>
              Sesuaikan qty dan/atau nominal upah final. Kosongkan nominal jika mau dihitung otomatis (qty × tarif).
            </DialogDescription>
          </DialogHeader>
          {partialLog && (
            <div className="space-y-3">
              <div className="rounded-md bg-slate-50 p-2 text-xs leading-tight">
                <div><span className="text-slate-500">Karyawan:</span> <span className="font-medium">{partialLog.employee?.full_name}</span></div>
                <div><span className="text-slate-500">Tarif:</span> {partialLog.rate?.name} ({fmtIDR(Number(partialLog.rate?.rate_per_unit || 0))}/{partialLog.rate?.unit})</div>
                <div><span className="text-slate-500">Qty awal:</span> {partialLog.qty} · <span className="text-slate-500">Upah awal:</span> {fmtIDR(Number(partialLog.amount))}</div>
              </div>
              <div>
                <Label>Qty Disetujui</Label>
                <Input type="number" step="0.01" min="0" max={Number(partialLog.qty) || 0} value={partialQty} onChange={(e) => setPartialQty(e.target.value)} />
              </div>
              <div>
                <Label>Override Nominal Upah (opsional)</Label>
                <Input type="number" step="1" min="0" max={Number(partialLog.amount) || 0} placeholder="Kosongkan untuk auto" value={partialAmount} onChange={(e) => setPartialAmount(e.target.value)} />
                <p className="text-xs mt-1 text-slate-500">Maksimal {fmtIDR(Number(partialLog.amount))} (tidak boleh melebihi upah awal).</p>
                {partialAmount.trim() !== "" && Number(partialAmount) > Number(partialLog.amount) && (
                  <p className="text-xs mt-1 text-rose-600">Nominal melebihi upah awal.</p>
                )}
                {partialAmount.trim() === "" && partialLog.rate && (
                  <p className="text-xs mt-1 text-slate-500">Akan dihitung: {fmtIDR(Math.min((Number(partialQty) || 0) * Number(partialLog.rate.rate_per_unit), Number(partialLog.amount)))}</p>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPartialOpen(false)}>Batal</Button>
            <Button className="bg-emerald-500 hover:bg-emerald-600 text-white" onClick={submitPartial} disabled={decide.isPending}>
              <Check className="h-4 w-4 mr-1" /> Setujui Sebagian
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={approveAllOpen} onOpenChange={(o) => { if (!approveAll.isPending) setApproveAllOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selectedEmployee ? `Setujui Job Log ${selectedEmployee.name}?` : "Setujui Semua Job Log?"}</DialogTitle>
            <DialogDescription>
              Pilih satu karyawan untuk menyetujui seluruh antriannya tanpa mengubah job log karyawan lain.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="approval-employee">Karyawan</Label>
            <Select value={approveEmployeeId} onValueChange={setApproveEmployeeId} disabled={approveAll.isPending}>
              <SelectTrigger id="approval-employee" className="w-full">
                <SelectValue placeholder="Pilih karyawan" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_EMPLOYEES}>Semua karyawan ({logs?.length ?? 0} job log)</SelectItem>
                {employeeOptions.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>
                    {employee.name} ({employee.count} job log)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">
              Anda akan menyetujui <b>{approvalLogs.length}</b> job log {selectedEmployee ? <>milik <b>{selectedEmployee.name}</b></> : "dari semua karyawan"} dengan total upah{" "}
              <b>{fmtIDR(approvalLogs.reduce((sum, log) => sum + Number(log.amount), 0))}</b>. Tindakan ini tidak bisa dibatalkan.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveAllOpen(false)} disabled={approveAll.isPending}>Batal</Button>
            <Button
              className="bg-emerald-500 hover:bg-emerald-600 text-white"
              disabled={countdown > 0 || approveAll.isPending || approvalLogs.length === 0}
              onClick={() => approveAll.mutate(approvalLogs.map((log) => log.id))}
            >
              {approveAll.isPending
                ? "Memproses…"
                : countdown > 0
                ? `Ya, Setujui (${countdown})`
                : selectedEmployee ? `Ya, Setujui ${selectedEmployee.name}` : "Ya, Setujui Semua"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
