'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Truck, Search, Plus, Star, Eye, Loader2, X, Phone, Mail, MapPin, Building2, User, FileText, ChevronRight, Download, Package, CalendarDays, ClipboardCheck, AlertTriangle, Hash, Clock, CheckCircle2, Circle, Award, Timer, MessageSquare, Smartphone, Send, MoreVertical, DollarSign, ClipboardList } from 'lucide-react';
import { parseInitialNamedMember } from '@/lib/tab-url';
import { buildPendingGrnAttempt, parsePendingGrnAttempt, restorePendingGrnQuantities } from '@/lib/grn-idempotency';

// v2.253.0 THE BIRTH'S FIFTH FACE — the supplier's roster wears the
// violet birth (the branch roster's own chip), the aisle's band as the
// house's rail-coloured dot (the ONE home the map reads).
// v2.255.0 THE SUPPLIERS' LENS — chipLabel joins (the rail's own words).
import { bandHouse, chipLabel, daysVoice, type CadenceBand } from '@/lib/cadence-band';
// v2.256.0 THE LENS'S EAR — Escape stands the lens down (the one home;
// the dialog guard lives in the hook, never a copy).
import { useLensEscape } from '@/lib/use-lens-escape';
// v2.258.0 THE METRICS' ANSWER — the metric predicates' one home: the
// Performance card's numbers answer BY the orders behind them.
import {
  poMetricPredicate, poMetricVoice, poMetricEmptyVoice, poMetricFamily,
  type PoMetricKind, type PoMetricLens,
} from '@/lib/po-metrics';
// v2.423.0 THE ARC'S FOURTH WORD — the shelf drill's ONE arithmetic: the
// summary reads the grouping strip's own reduce, the rows wear the
// low-stock family (out / low / ok) — never a second copy.
import {
  supplierShelfSummary, shelfRowState, shelfShortfall, shelfOwedRows, shelfOwedUnits,
} from '@/lib/product-groups';
// v2.424.0 THE ARC'S FIFTH WORD: the sheet's reorder action folds the
// owed rows into the SAME pocket the inventory banner uses (one home —
// the shape/store/one-way laws already written), and the census voice
// names the maker when every carried row agrees.
import { buildOrderHandoff, orderHandoffSupplier, writeOrderHandoff } from '@/lib/order-handoff';
// The branch's name rides STORE_LIST (the receipts' own source of truth),
// the same derivation the inventory banner's send face speaks.
import { STORE_LIST } from '@/lib/store-info';

import { useAppStore } from '@/lib/stores';
import {
  suppliersApi, purchaseOrdersApi, productsApi,
  formatKES, formatDate,
  openWhatsApp, openEmail, openSMS,
  type SupplierItem,
  type PurchaseOrderListItem,
  type ProductListItem,
  type SupplierSendOrderResult,
} from '@/lib/api';
import { handleError } from '@/lib/error-handler';
import { formatQty } from '@/lib/utils/financialMath';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SupplierPerformanceCard } from '@/components/suppliers/supplier-performance-card';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
// v2.423.0: the shelf drill's own door — a right-side sheet, the roster
// stays live underneath.
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LandingChip } from '@/components/landing-chip';

// v2.255.0 THE SUPPLIERS' LENS — the row's own band, read from above:
// the family the wire's spoke wore, or the silent absence (a hand-raised
// order, a failed read). The cast stays behind a membership check — a
// string that is not one of the four houses IS the silence, never a
// guessed family. Module-level: the memos read it clean (no deps) — the
// org ledger's and the branch roster's own law, ported to the third face.
const supplierPoBand = (po: PurchaseOrderListItem): CadenceBand | null => {
  const b = po.originStockTake?.walkAisle?.band;
  return b === 'fresh' || b === 'stale' || b === 'beyond' || b === 'never' ? b : null;
};

const AVATAR_GRADIENTS = [
  'from-rose-500 to-pink-600',
  'from-violet-500 to-purple-600',
  'from-cyan-500 to-teal-600',
  'from-emerald-500 to-green-600',
  'from-amber-500 to-orange-600',
  'from-red-500 to-rose-600',
  'from-teal-500 to-cyan-600',
  'from-orange-500 to-amber-600',
];

function getAvatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function _getPOStatusBadge(status: string) {
  switch (status) {
    case 'DRAFT': return 'bg-gray-100 text-gray-700 dark:bg-gray-800/50 dark:text-gray-300';
    case 'SENT': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
    case 'CONFIRMED': return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300';
    case 'RECEIVED': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
    case 'CANCELLED': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300';
    default: return 'bg-muted text-muted-foreground';
  }
}

function getPaymentTermsLabel(terms: string): string {
  switch (terms) {
    case 'NET_15': return 'Net 15';
    case 'NET_30': return 'Net 30';
    case 'NET_60': return 'Net 60';
    case 'IMMEDIATE': return 'Immediate';
    default: return terms;
  }
}

function StarRating({ rating, onRate, readonly = false }: { rating: number; onRate?: (r: number) => void; readonly?: boolean }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={readonly}
          onClick={() => onRate?.(star)}
          className={`transition-colors ${readonly ? 'cursor-default' : 'cursor-pointer hover:scale-110'}`}
        >
          <Star
            className={`h-4 w-4 ${
              star <= rating
                ? 'text-amber-400 fill-amber-400'
                : 'text-gray-300 dark:text-gray-600'
            }`}
          />
        </button>
      ))}
    </div>
  );
}

// PO Status Timeline Component

function POStatusTimeline({ status }: { status: string }) {
  const steps = ['DRAFT', 'SENT', 'CONFIRMED', 'RECEIVED'];
  const currentIndex = steps.indexOf(status);
  const isCancelled = status === 'CANCELLED';

  return (
    <div className="flex items-center gap-1">
      {steps.map((step, i) => {
        const _isCompleted = !isCancelled && i <= currentIndex;
        const isCurrent = !isCancelled && i === currentIndex;
        const isPast = !isCancelled && i < currentIndex;

        return (
          <React.Fragment key={step}>
            {i > 0 && (
              <div className={`w-4 h-0.5 ${isPast ? 'bg-green-400' : 'bg-muted-foreground/20'}`} />
            )}
            <div className="flex flex-col items-center" title={step}>
              {isCurrent ? (
                <div className="w-4 h-4 rounded-full bg-primary flex items-center justify-center">
                  <div className="w-1.5 h-1.5 rounded-full bg-white" />
                </div>
              ) : isPast ? (
                <CheckCircle2 className="w-4 h-4 text-green-500" />
              ) : (
                <Circle className="w-4 h-4 text-muted-foreground/30" />
              )}
              <span className={`text-[8px] mt-0.5 ${isCurrent ? 'text-primary font-bold' : isPast ? 'text-green-700' : 'text-muted-foreground/40'}`}>
                {step}
              </span>
            </div>
          </React.Fragment>
        );
      })}
      {isCancelled && (
        <Badge className="text-[9px] bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 ml-2">
          CANCELLED
        </Badge>
      )}
    </div>
  );
}

// PO Receiving Progress Component

function POReceivingProgress({ po }: { po: PurchaseOrderListItem }) {
  if (!po.items || po.items.length === 0) return null;

  const totalOrdered = po.items.reduce((s, item) => s + item.quantity, 0);
  const totalReceived = po.items.reduce((s, item) => s + item.receivedQty, 0);
  const pct = totalOrdered > 0 ? (totalReceived / totalOrdered) * 100 : 0;
  const isPartial = pct > 0 && pct < 100;
  const isComplete = pct >= 100;

  return (
    <div className="flex items-center gap-2 text-xs">
      <Progress value={pct} className="h-1.5 flex-1" />
      <span className={`font-medium whitespace-nowrap ${isComplete ? 'text-green-700' : isPartial ? 'text-amber-700' : 'text-muted-foreground'}`}>
        {totalReceived}/{totalOrdered}
      </span>
    </div>
  );
}

// Delivery Status Indicator

function DeliveryStatusIndicator({ po }: { po: PurchaseOrderListItem }) {
  const now = new Date().getTime();
  const expected = po.expectedDate ? new Date(po.expectedDate).getTime() : null;

  if (po.status === 'RECEIVED') {
    return (
      <Badge className="text-[9px] bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400 gap-0.5">
        <CheckCircle2 className="h-3 w-3" /> Delivered
      </Badge>
    );
  }

  if (po.status === 'CANCELLED') {
    return (
      <Badge className="text-[9px] bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 gap-0.5">
        <AlertTriangle className="h-3 w-3" /> Cancelled
      </Badge>
    );
  }

  if (expected && now > expected) {
    return (
      <Badge className="text-[9px] bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 gap-0.5">
        <AlertTriangle className="h-3 w-3" /> Overdue
      </Badge>
    );
  }

  if (expected) {
    const daysLeft = Math.ceil((expected - now) / 86400000);
    return (
      <Badge className="text-[9px] bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 gap-0.5">
        <Clock className="h-3 w-3" /> {daysLeft}d left
      </Badge>
    );
  }

  return (
    <Badge className="text-[9px] bg-gray-100 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400 gap-0.5">
      <Clock className="h-3 w-3" /> Pending
    </Badge>
  );
}

// Supplier Performance Card (local, PO-based variant)

function SupplierPOPerformanceCard({ purchaseOrders, onDrillToOrders }: { purchaseOrders: PurchaseOrderListItem[]; onDrillToOrders?: (kind: PoMetricKind) => void }) {
  // v2.258.0 THE METRICS' ANSWER — the counts read the ONE home's
  // predicates (the same rule the roster's metric lens filters by): a
  // tile's % and its drill count cannot disagree. The drill is additive,
  // never assumed — a face without the callback keeps the plain words.
  const onTimeCount = purchaseOrders.filter((po) => poMetricPredicate('onTime', po)).length;
  const lateCount = purchaseOrders.filter((po) => poMetricPredicate('late', po)).length;
  const openCount = purchaseOrders.filter((po) => poMetricPredicate('open', po)).length;
  const drill = (kind: PoMetricKind, n: number) =>
    onDrillToOrders ? (
      <button
        type="button"
        data-testid={`supplier-po-metric-drill-${kind}`}
        title={`see the ${n} ${n === 1 ? 'order' : 'orders'} behind this number — opens the Purchase Orders sub-tab with the ${poMetricVoice(kind)} lens pressed`}
        onClick={() => onDrillToOrders(kind)}
        className={`inline-flex h-5 items-center gap-1 rounded-full px-2 text-[10px] font-semibold ring-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${poMetricFamily(kind).chip}`}
      >
        {poMetricVoice(kind)} <span className="tabular-nums opacity-80">{n}</span>
      </button>
    ) : (
      <span className="text-[10px] text-muted-foreground">
        {poMetricVoice(kind)} <span className="tabular-nums">{n}</span>
      </span>
    );
  const receivedPOs = purchaseOrders.filter(po => po.status === 'RECEIVED');
  const onTimePOs = receivedPOs.filter(po => {
    if (!po.expectedDate) return true;
    return new Date(po.createdAt).getTime() <= new Date(po.expectedDate).getTime();
  });
  const fulfilledPOs = purchaseOrders.filter(po => po.status !== 'CANCELLED');
  // v2.250.0: the gate's guard — the reduce sums only what the wire
  // carried (a masked row contributes its absence, never a NaN).
  const _totalPOValue = purchaseOrders.filter(po => po.status !== 'CANCELLED').reduce((s, po) => s + (po.totalAmount ?? 0), 0);

  const onTimeRate = receivedPOs.length > 0 ? Math.round((onTimePOs.length / receivedPOs.length) * 100) : 0;
  const fulfillmentRate = purchaseOrders.length > 0 ? Math.round((fulfilledPOs.length / purchaseOrders.length) * 100) : 100;
  const avgLeadTime = receivedPOs.length > 0
    ? Math.round(receivedPOs.reduce((s, po) => {
        const created = new Date(po.orderDate).getTime();
        const delivered = po.expectedDate ? new Date(po.expectedDate).getTime() : created;
        return s + Math.max(Math.ceil((delivered - created) / 86400000), 1);
      }, 0) / receivedPOs.length)
    : 0;

  // Quality rating based on received vs ordered quantities
  const qualityRating = receivedPOs.length > 0
    ? Math.min(5, Math.round((fulfillmentRate / 20) * 10) / 10)
    : 0;

  return (
    <Card className="backdrop-blur-sm bg-card/80 border-border/50">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Award className="h-4 w-4 text-amber-500" /> Supplier Performance
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-green-50/80 dark:bg-green-900/20 backdrop-blur-sm border border-green-200/30 dark:border-green-800/30">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="h-4 w-4 text-green-700" />
              <span className="text-xs text-muted-foreground">On-Time Rate</span>
            </div>
            <p className="text-xl font-bold text-green-700">{onTimeRate}%</p>
            <div className="mt-1 h-1 bg-green-200/50 rounded-full overflow-hidden">
              <div className="h-full bg-green-500 rounded-full" style={{ width: `${onTimeRate}%` }} />
            </div>
            {/* v2.258.0: the number answers by its orders — the drill chips
                speak the two halves of the received set (on time / late). */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {drill('onTime', onTimeCount)}
              {drill('late', lateCount)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-blue-50/80 dark:bg-blue-900/20 backdrop-blur-sm border border-blue-200/30 dark:border-blue-800/30">
            <div className="flex items-center gap-2 mb-1">
              <ClipboardCheck className="h-4 w-4 text-blue-600" />
              <span className="text-xs text-muted-foreground">Fulfillment Rate</span>
            </div>
            <p className="text-xl font-bold text-blue-600">{fulfillmentRate}%</p>
            <div className="mt-1 h-1 bg-blue-200/50 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full" style={{ width: `${fulfillmentRate}%` }} />
            </div>
            {/* v2.258.0: what the fulfillment rate does not yet cover — the
                orders still in flight, one honest drill away. */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {drill('open', openCount)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-900/20 backdrop-blur-sm border border-amber-200/30 dark:border-amber-800/30">
            <div className="flex items-center gap-2 mb-1">
              <Timer className="h-4 w-4 text-amber-700" />
              <span className="text-xs text-muted-foreground">Avg. Lead Time</span>
            </div>
            <p className="text-xl font-bold text-amber-700">{avgLeadTime > 0 ? `${avgLeadTime}d` : '-'}</p>
          </div>
          <div className="p-3 rounded-lg bg-purple-50/80 dark:bg-purple-900/20 backdrop-blur-sm border border-purple-200/30 dark:border-purple-800/30">
            <div className="flex items-center gap-2 mb-1">
              <Star className="h-4 w-4 text-purple-600" />
              <span className="text-xs text-muted-foreground">Quality Rating</span>
            </div>
            <p className="text-xl font-bold text-purple-600">{qualityRating > 0 ? qualityRating : '-'}/5</p>
            {qualityRating > 0 && <StarRating rating={Math.round(qualityRating)} readonly />}
          </div>
        </div>

        {purchaseOrders.length === 0 && (
          <div className="text-center py-6 text-muted-foreground">
            <Award className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">No purchase orders to evaluate performance</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ADD/EDIT SUPPLIER DIALOG

function AddSupplierDialog({
  open,
  onOpenChange,
  storeId,
  editSupplier,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  editSupplier?: SupplierItem | null;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: '', email: '', phone: '', address: '', city: '',
    contactPerson: '', taxPin: '', paymentTerms: 'NET_30',
    rating: 3, notes: '',
  });

  React.useEffect(() => {
    if (editSupplier) {
      setForm({
        name: editSupplier.name || '',
        email: editSupplier.email || '',
        phone: editSupplier.phone || '',
        address: editSupplier.address || '',
        city: editSupplier.city || '',
        contactPerson: editSupplier.contactPerson || '',
        taxPin: editSupplier.taxPin || '',
        paymentTerms: editSupplier.paymentTerms || 'NET_30',
        rating: editSupplier.rating || 3,
        notes: editSupplier.notes || '',
      });
    } else {
      setForm({
        name: '', email: '', phone: '', address: '', city: '',
        contactPerson: '', taxPin: '', paymentTerms: 'NET_30',
        rating: 3, notes: '',
      });
    }
  }, [editSupplier, open]);

  const createMutation = useMutation({
    mutationFn: (data: typeof form) => suppliersApi.create({ storeId, ...data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Supplier created successfully');
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Create supplier');
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: typeof form) => suppliersApi.update(editSupplier!.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-detail'] });
      toast.success('Supplier updated successfully');
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Update supplier');
      toast.error(msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Supplier name is required');
      return;
    }
    if (editSupplier) {
      updateMutation.mutate(form);
    } else {
      createMutation.mutate(form);
    }
  };

  const isLoading = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editSupplier ? 'Edit Supplier' : 'Add New Supplier'}</DialogTitle>
          <DialogDescription>
            {editSupplier ? 'Update supplier information' : 'Add a new supplier to your store'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="name">Supplier Name *</Label>
              <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Bamburi Cement Ltd" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="supplier@email.com" className="pl-10" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+254 700 000 000" className="pl-10" />
              </div>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="address">Address</Label>
              <Input id="address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Street address" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="city">City</Label>
              <Input id="city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Nairobi" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactPerson">Contact Person</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input id="contactPerson" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} placeholder="John Doe" className="pl-10" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="taxPin">Tax PIN</Label>
              <Input id="taxPin" value={form.taxPin} onChange={(e) => setForm({ ...form, taxPin: e.target.value })} placeholder="P0512345678" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentTerms">Payment Terms</Label>
              <Select value={form.paymentTerms} onValueChange={(v) => setForm({ ...form, paymentTerms: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="IMMEDIATE">Immediate</SelectItem>
                  <SelectItem value="NET_15">Net 15</SelectItem>
                  <SelectItem value="NET_30">Net 30</SelectItem>
                  <SelectItem value="NET_60">Net 60</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Rating</Label>
              <StarRating rating={form.rating} onRate={(r) => setForm({ ...form, rating: r })} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Additional notes about this supplier..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editSupplier ? 'Update Supplier' : 'Add Supplier'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CreatePODialog({
  open,
  onOpenChange,
  storeId,
  suppliers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  suppliers: SupplierItem[];
}) {
  const queryClient = useQueryClient();
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [poItems, setPoItems] = useState<{ productId: string; name: string; sku: string; quantity: string; unitCost: string; currentStock: number }[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [lowStockLoading, setLowStockLoading] = useState(false);

  // Product search query (debounced via query key)
  const { data: productSearchData, isLoading: productSearchLoading } = useQuery({
    queryKey: ['po-product-search', storeId, productSearch],
    queryFn: () => productsApi.search(productSearch, storeId),
    enabled: open && productSearch.length >= 2,
  });

  const searchResults: ProductListItem[] = Array.isArray(productSearchData?.data) ? productSearchData.data : [];

  // Add product from search dropdown
  const addProductFromSearch = (product: ProductListItem) => {
    if (poItems.find(i => i.productId === product.id)) {
      toast.error('Product already added');
      return;
    }
    setPoItems([...poItems, {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      quantity: '1',
      unitCost: String(product.costPrice),
      currentStock: product.quantityInStock,
    }]);
    setProductSearch('');
  };

  // Add low stock items
  const addLowStockItems = async () => {
    setLowStockLoading(true);
    try {
      const res = await productsApi.list({ storeId, limit: 200 });
      const allProducts: ProductListItem[] = Array.isArray(res?.data) ? res.data : [];
      const lowStockProducts = allProducts.filter(
        (p) => p.isActive && p.quantityInStock <= p.reorderLevel && !poItems.find(i => i.productId === p.id)
      );
      if (lowStockProducts.length === 0) {
        toast.info('No low-stock products found');
        return;
      }
      const newItems = lowStockProducts.map((p) => ({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        quantity: String(Math.max(Math.ceil(p.reorderLevel * 2 - p.quantityInStock), 1)),
        unitCost: String(p.costPrice),
        currentStock: p.quantityInStock,
      }));
      setPoItems([...poItems, ...newItems]);
      toast.success(`Added ${newItems.length} low-stock item${newItems.length > 1 ? 's' : ''}`);
    } catch (_err) {
      toast.error('Failed to load low-stock products');
    } finally {
      setLowStockLoading(false);
    }
  };

  const removeItem = (index: number) => {
    setPoItems(poItems.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, field: 'quantity' | 'unitCost', value: string) => {
    const updated = [...poItems];
    updated[index] = { ...updated[index], [field]: value };
    setPoItems(updated);
  };

  const totalAmount = poItems.reduce((sum, item) => {
    return sum + (parseFloat(item.quantity) || 0) * (parseFloat(item.unitCost) || 0);
  }, 0);

  const createMutation = useMutation({
    mutationFn: () => purchaseOrdersApi.create({
      storeId,
      supplierId,
      expectedDate: expectedDate || undefined,
      notes: notes || undefined,
      items: poItems
        .filter((item) => item.productId && parseFloat(item.quantity) > 0)
        .map((item) => ({
          productId: item.productId,
          quantity: parseFloat(item.quantity),
          unitCost: parseFloat(item.unitCost),
        })),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Purchase order created successfully');
      onOpenChange(false);
      setSupplierId('');
      setExpectedDate('');
      setNotes('');
      setPoItems([]);
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Create purchase order');
      toast.error(msg);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Purchase Order</DialogTitle>
          <DialogDescription>Create a new purchase order for a supplier</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Supplier *</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                <SelectContent>
                  {suppliers.filter((s) => s.isActive).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Expected Delivery Date</Label>
              <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </div>
          </div>

          <Separator />

          {/* Product Search with Dropdown */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Add Products</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLowStockItems}
                disabled={lowStockLoading}
              >
                {lowStockLoading ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 mr-1 text-amber-700" />
                )}
                Add Low Stock Items
              </Button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9 h-9"
                placeholder="Search products by name or SKU..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
            </div>
            {/* Search Results Dropdown */}
            {productSearch.length >= 2 && (
              <div className="border rounded-md max-h-48 overflow-y-auto bg-background shadow-sm">
                {productSearchLoading ? (
                  <div className="p-3 text-center">
                    <Loader2 className="h-4 w-4 animate-spin mx-auto text-muted-foreground" />
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="p-3 text-center text-xs text-muted-foreground">No products found</div>
                ) : (
                  searchResults
                    .filter(p => !poItems.find(i => i.productId === p.id))
                    .slice(0, 10)
                    .map(product => (
                      <button
                        key={product.id}
                        className="w-full text-left px-3 py-2 hover:bg-muted/50 transition-colors flex items-center justify-between"
                        onClick={() => addProductFromSearch(product)}
                      >
                        <div>
                          <p className="text-sm font-medium">{product.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">{product.sku}</p>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Stock: {product.quantityInStock} &middot; {formatKES(product.costPrice)}
                        </div>
                      </button>
                    ))
                )}
              </div>
            )}
          </div>

          {/* PO Items List */}
          {poItems.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Order Items ({poItems.length}) &middot; Total Qty: {poItems.reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0)}
              </p>
              <div className="border rounded-md divide-y max-h-60 overflow-y-auto custom-scrollbar">
                {poItems.map((item, index) => (
                  <div key={item.productId || index} className="flex items-center gap-3 px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{item.name || 'Unknown'}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {item.sku}
                        {item.currentStock !== undefined && (
                          <span className="ml-2 text-amber-700">
                            <Package className="h-3 w-3 inline mr-0.5" />
                            {formatQty(item.currentStock)} in stock
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-16">
                        <Label className="text-[10px] text-muted-foreground">Qty</Label>
                        <Input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                          className="h-7 text-xs text-center"
                        />
                      </div>
                      <div className="w-24">
                        <Label className="text-[10px] text-muted-foreground">Unit Price</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitCost}
                          onChange={(e) => updateItem(index, 'unitCost', e.target.value)}
                          className="h-7 text-xs text-center"
                        />
                      </div>
                      <div className="text-right w-20">
                        <Label className="text-[10px] text-muted-foreground">Total</Label>
                        <p className="text-xs font-medium">
                          {formatKES((parseFloat(item.quantity) || 0) * (parseFloat(item.unitCost) || 0))}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0"
                        onClick={() => removeItem(index)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              {totalAmount > 0 && (
                <div className="text-right text-sm font-medium pt-2 border-t">
                  Total: {formatKES(totalAmount)}
                </div>
              )}
            </div>
          )}

          {poItems.length === 0 && productSearch.length < 2 && (
            <div className="text-center py-6 text-muted-foreground border rounded-md border-dashed">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">Search for products above or add low-stock items</p>
            </div>
          )}

          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Order notes..." rows={2} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              type="button"
              onClick={() => createMutation.mutate()}
              disabled={!supplierId || poItems.length === 0 || createMutation.isPending}
            >
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create PO
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReceivePODialog({
  open,
  onOpenChange,
  purchaseOrder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purchaseOrder: PurchaseOrderListItem | null;
}) {
  const queryClient = useQueryClient();
  const [receivedQtys, setReceivedQtys] = useState<Record<string, string>>({});
  const receiveIdempotencyKeyRef = useRef<string | null>(null);
  const receiveIdempotencyStorageKey = purchaseOrder
    ? `mbt:grn-idempotency:${purchaseOrder.id}`
    : null;
  const clearReceiveIdempotencyKey = () => {
    receiveIdempotencyKeyRef.current = null;
    if (receiveIdempotencyStorageKey && typeof window !== 'undefined') {
      window.sessionStorage.removeItem(receiveIdempotencyStorageKey);
    }
  };
  const getReceiveIdempotencyKey = (receivedItems: { itemId: string; receivedQty: number }[]) => {
    const stored = receiveIdempotencyStorageKey && typeof window !== 'undefined'
      ? parsePendingGrnAttempt(window.sessionStorage.getItem(receiveIdempotencyStorageKey))
      : null;
    const attempt = buildPendingGrnAttempt(stored, receivedItems, () => crypto.randomUUID());
    receiveIdempotencyKeyRef.current = attempt.key;
    if (receiveIdempotencyStorageKey && typeof window !== 'undefined') {
      window.sessionStorage.setItem(receiveIdempotencyStorageKey, JSON.stringify(attempt));
    }
    return attempt.key;
  };

  React.useEffect(() => {
    const pending = receiveIdempotencyStorageKey && typeof window !== 'undefined'
      ? parsePendingGrnAttempt(window.sessionStorage.getItem(receiveIdempotencyStorageKey))
      : null;
    receiveIdempotencyKeyRef.current = pending?.key ?? null;
    if (purchaseOrder?.items) {
      const initial: Record<string, string> = {};
      purchaseOrder.items.forEach((item) => {
        const remaining = item.quantity - item.receivedQty;
        initial[item.id] = remaining > 0 ? String(remaining) : '0';
      });
      setReceivedQtys(restorePendingGrnQuantities(
        initial,
        pending,
        purchaseOrder.items.map((item) => item.id),
      ));
    }
  }, [purchaseOrder, open]);

  const receiveMutation = useMutation({
    mutationFn: (idempotencyKey: string) => {
      if (!purchaseOrder) throw new Error('No PO selected');
      const receivedItems = Object.entries(receivedQtys)
        .filter(([, qty]) => parseFloat(qty) > 0)
        .map(([itemId, qty]) => ({ itemId, receivedQty: parseFloat(qty) }));
      if (receivedItems.length === 0) throw new Error('No items to receive');
      return purchaseOrdersApi.receiveItems(purchaseOrder.id, receivedItems, idempotencyKey);
    },
    onSuccess: () => {
      clearReceiveIdempotencyKey();
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-detail'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Items received and stock updated');
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Receive PO items');
      toast.error(msg);
    },
  });

  if (!purchaseOrder?.items) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Receive Items - {purchaseOrder.poNumber}</DialogTitle>
          <DialogDescription>Enter quantities received for each item. Stock will be updated automatically.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar">
          {(Array.isArray(purchaseOrder.items) ? purchaseOrder.items : []).map((item) => {
            const remaining = item.quantity - item.receivedQty;
            const product = item.product;
            return (
              <div key={item.id} className="flex items-center gap-3 border rounded-lg p-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{product?.name || 'Unknown'}</p>
                  <p className="text-xs text-muted-foreground">
                    Ordered: {item.quantity} · Received: {item.receivedQty} · Remaining: {remaining}
                  </p>
                </div>
                <div className="w-24">
                  <Input
                    type="number"
                    min="0"
                    max={remaining}
                    value={receivedQtys[item.id] || '0'}
                    onChange={(e) => {
                      clearReceiveIdempotencyKey();
                      setReceivedQtys({ ...receivedQtys, [item.id]: e.target.value });
                    }}
                    className="h-9 text-sm"
                    disabled={remaining <= 0}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            type="button"
            onClick={() => {
              const receivedItems = Object.entries(receivedQtys)
                .filter(([, qty]) => parseFloat(qty) > 0)
                .map(([itemId, qty]) => ({ itemId, receivedQty: parseFloat(qty) }));
              const idempotencyKey = getReceiveIdempotencyKey(receivedItems);
              receiveMutation.mutate(idempotencyKey);
            }}
            disabled={receiveMutation.isPending}
          >
            {receiveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Receive Items
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupplierDetailView({
  supplierId,
  onBack,
  storeId,
}: {
  supplierId: string;
  onBack: () => void;
  storeId: string;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [receivePOOpen, setReceivePOOpen] = useState(false);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrderListItem | null>(null);
  // v2.258.0: the detail's own sub-tab wheel — the metrics' drill turns
  // it (Performance → Orders, lens pressed); a manual click keeps the
  // wheel honest through onValueChange.
  const [detailTab, setDetailTab] = useState('info');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['supplier-detail', supplierId],
    queryFn: () => suppliersApi.get(supplierId),
    enabled: !!supplierId,
  });

  const supplier = data?.data;

  const { data: poData } = useQuery({
    queryKey: ['purchase-orders-supplier', storeId, supplierId],
    queryFn: () => purchaseOrdersApi.list({ storeId, supplierId, limit: 50 }),
    enabled: !!supplierId,
  });

  // v2.255.0: the roster's own memo — the branch roster's own law (the
  // identity per fetch, the lens's memos read a stable dep).
  const purchaseOrders: PurchaseOrderListItem[] = useMemo(
    () => (Array.isArray(poData?.data) ? poData.data : []),
    [poData]
  );

  // v2.255.0 THE SUPPLIERS' LENS — the band rung (the org ledger's and
  // the branch roster's own law, ported to the third face): 'ALL' stands
  // for the whole roster; a house (or the silence) narrows the VIEW.
  // State of the surface, never of the fetch — the wire's rungs
  // (storeId + supplierId) stay the wire's.
  const [bandLens, setBandLens] = useState<'ALL' | CadenceBand | 'silent'>('ALL');
  // v2.258.0 THE METRICS' ANSWER — the metric rung: the Performance
  // card's tiles drill to the orders behind their numbers (the same
  // purchaseOrders the roster holds — the fetch never moves). The ear
  // below lifts BOTH instruments. (The state declares BEFORE the ear
  // that reads it — a const read above its own declaration is the TDZ,
  // and the error boundary wears the fall.)
  const [metricLens, setMetricLens] = useState<PoMetricLens>('all');
  // v2.256.0 THE LENS'S EAR — the keyboard's lift. v2.258.0: the surface
  // wears ONE ear with the COMBINED lift — two independent window
  // listeners race (the live walk caught it twice: a discrete event's
  // synchronous flush retires the other ear before its turn in the same
  // Escape, so one press lifted one instrument and which one varied).
  // One listener, one press, both instruments down — the view fully
  // returns, and a dialog's Escape stays the dialog's (the guard lives
  // in the hook, never a copy).
  useLensEscape(
    bandLens !== 'ALL' || metricLens !== 'all',
    () => { setBandLens('ALL'); setMetricLens('all'); }
  );

  // the lens's own counts — REAL numbers over the roster's rows (every
  // row lands in exactly one family; the sums read the roster). A pressed
  // house keeps its number — the counts read the rows, never the view.
  const bandCounts = useMemo(() => {
    const c = { fresh: 0, stale: 0, beyond: 0, never: 0, silent: 0 };
    for (const po of purchaseOrders) {
      const b = supplierPoBand(po);
      if (b) c[b] += 1;
      else c.silent += 1;
    }
    return c;
  }, [purchaseOrders]);

  // the lens first (the house's own narrowing) — the roster holds no
  // other reading controls (no needle, no sort rungs here), so the lens
  // is the view's own answer; the fetch never moves.
  const bandOrders = useMemo(
    () =>
      bandLens === 'ALL'
        ? purchaseOrders
        : purchaseOrders.filter((po) =>
            bandLens === 'silent' ? supplierPoBand(po) == null : supplierPoBand(po) === bandLens
          ),
    [purchaseOrders, bandLens]
  );
  // v2.258.0: the composed reading — the metric lens narrows what the
  // band lens already answered (AND, never OR). The name the rows and
  // the badge read stays the view's own: one reading, two instruments.
  const lensedOrders = useMemo(
    () =>
      metricLens === 'all'
        ? bandOrders
        : bandOrders.filter((po) => poMetricPredicate(metricLens, po)),
    [bandOrders, metricLens]
  );

  const deleteMutation = useMutation({
    mutationFn: () => suppliersApi.delete(supplierId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Supplier deactivated');
      onBack();
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Deactivate supplier');
      toast.error(msg);
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!supplier) return null;

  const summary = supplier.summary || { totalPOs: 0, totalPOValue: 0, pendingPOs: 0 };
  // v2.255.0 bugfix — the read copies before it sorts: the old line
  // sorted the fetched array IN PLACE, i.e. the react-query cache's own
  // array (every other reader of the key would see the reordered rows).
  const lastOrderDate = purchaseOrders.length > 0
    ? [...purchaseOrders].sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime())[0]?.orderDate
    : null;

  return (
    <div className="space-y-4">
      {/* Header - Glass-morphism */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronRight className="h-4 w-4 rotate-180 mr-1" />
          Back
        </Button>
        <Avatar className="h-12 w-12">
          <AvatarFallback className={`bg-gradient-to-br ${getAvatarGradient(supplier.name)} text-white font-bold`}>
            {supplier.name.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold">{supplier.name}</h2>
            <Badge className={`text-xs ${supplier.isActive ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'}`}>
              <span className={`w-1.5 h-1.5 rounded-full mr-1 ${supplier.isActive ? 'bg-green-500' : 'bg-red-500'}`} />
              {supplier.isActive ? 'Active' : 'Inactive'}
            </Badge>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <StarRating rating={supplier.rating} readonly />
            <span className="text-xs text-muted-foreground">({supplier.rating}/5)</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending || !supplier.isActive}
          >
            {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Deactivate'}
          </Button>
        </div>
      </div>

      {/* Summary Cards - Glass-morphism */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-l-4 border-l-blue-500 backdrop-blur-sm bg-card/80">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total POs</p>
                <p className="text-xl font-bold">{summary.totalPOs}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-amber-500 backdrop-blur-sm bg-card/80">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Pending Orders</p>
                <p className="text-xl font-bold">{summary.pendingPOs}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-green-500 backdrop-blur-sm bg-card/80">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                <Truck className="h-5 w-5 text-green-700 dark:text-green-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Spend</p>
                <p className="text-xl font-bold">{formatKES(summary.totalPOValue)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-violet-500 backdrop-blur-sm bg-card/80">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center shrink-0">
                <CalendarDays className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Last Order</p>
                <p className="text-lg font-bold">{lastOrderDate ? formatDate(lastOrderDate) : '-'}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs — v2.258.0: controlled, the metrics' drill switches to the
          orders sub-tab with the metric lens pressed (the drill needs the
          wheel; a manual click keeps working through onValueChange). */}
      <Tabs value={detailTab} onValueChange={(v) => setDetailTab(v)}>
        <TabsList>
          <TabsTrigger value="info">Info</TabsTrigger>
          <TabsTrigger value="orders">Purchase Orders</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="contact">Contact</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="mt-4">
          <Card className="backdrop-blur-sm bg-card/80">
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Payment Terms</p>
                  <p className="font-medium">{getPaymentTermsLabel(supplier.paymentTerms)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Tax PIN</p>
                  <p className="font-medium">{supplier.taxPin || '-'}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Contact Person</p>
                  <p className="font-medium">{supplier.contactPerson || '-'}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">City</p>
                  <p className="font-medium">{supplier.city || '-'}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">Address</p>
                  <p className="font-medium">{supplier.address || '-'}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">Notes</p>
                  <p className="font-medium whitespace-pre-wrap">{supplier.notes || '-'}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="orders" className="mt-4">
          <Card className="backdrop-blur-sm bg-card/80">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Purchase Orders</CardTitle>
                {/* v2.255.0: the badge speaks the lens — a pressed house
                    answers N of M (the honest narrowing), 'ALL' keeps the
                    roster's own count. */}
                <Badge variant="outline" className="tabular-nums">
                  {metricLens !== 'all'
                    ? `${lensedOrders.length} of ${purchaseOrders.length} orders`
                    : bandLens === 'ALL'
                    ? `${purchaseOrders.length} orders`
                    : `${lensedOrders.length} of ${purchaseOrders.length} orders`}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {/* v2.255.0 THE SUPPLIERS' LENS — the band rail, the org
                  ledger's and the branch roster's own lens ported to the
                  third face: the four houses the aisles speak + the silent
                  absence, each chip answering with its REAL count over the
                  rows the roster ALREADY holds. A press narrows the view
                  (the fetch never moves — the wire's rungs stay the
                  wire's); the birth chips' dots below stay v2.253's. */}
              {purchaseOrders.length > 0 && (
                <div
                  data-testid="supplier-po-band-row"
                  className="flex flex-wrap items-center gap-1.5 px-4 pt-4"
                  title="the roster's own lens — a press narrows the view (the fetch stays); Escape stands the lens down"
                >
                  {(['fresh', 'stale', 'beyond', 'never'] as const).map((b) => {
                    const house = bandHouse(b);
                    const pressed = bandLens === b;
                    const n = bandCounts[b];
                    return (
                      <button
                        key={b}
                        type="button"
                        data-testid={`supplier-po-band-${b}`}
                        aria-pressed={pressed}
                        onClick={() => setBandLens(pressed ? 'ALL' : b)}
                        title={`${chipLabel(b)} — ${n === 0 ? 'no order' : `${n} ${n === 1 ? 'order' : 'orders'}`} on this roster wears the house; a press narrows the view (the fetch stays)`}
                        className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold uppercase tracking-wide tabular-nums ring-1 transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${pressed ? house.pressed : house.chip} ${pressed ? '' : 'hover:brightness-[0.97] dark:hover:brightness-110'}`}
                      >
                        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${pressed ? 'bg-white/80 dark:bg-slate-950/50' : house.rail}`} />
                        {chipLabel(b)} <span className="opacity-70">{n}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    data-testid="supplier-po-band-silent"
                    aria-pressed={bandLens === 'silent'}
                    onClick={() => setBandLens(bandLens === 'silent' ? 'ALL' : 'silent')}
                    title={`no band — ${bandCounts.silent === 0 ? 'no order' : `${bandCounts.silent} ${bandCounts.silent === 1 ? 'order' : 'orders'}`} on this roster keeps the silence (a hand-raised birth, or a read that fell honest)`}
                    className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold uppercase tracking-wide tabular-nums ring-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 ${bandLens === 'silent' ? 'bg-slate-800 text-white ring-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:ring-slate-100' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-600 dark:hover:bg-slate-800'}`}
                  >
                    no band <span className="opacity-70">{bandCounts.silent}</span>
                  </button>
                </div>
              )}
              {/* v2.258.0 THE METRICS' ANSWER — the metric rung's own rail:
                  ONE chip when a metric is pressed, wearing the tile's own
                  family, answering with the composed count (band ∩ metric),
                  a click stands it down. Escape stands it down too (the
                  metric ear rides beside the band's). */}
              {metricLens !== 'all' && purchaseOrders.length > 0 && (
                <div
                  data-testid="supplier-po-metric-row"
                  className="flex flex-wrap items-center gap-1.5 px-4 pt-2"
                  title="the metrics' answer — the performance card's number, drilled to the orders behind it; a press narrows the view (the fetch stays); Escape stands the lens down"
                >
                  <button
                    type="button"
                    data-testid="supplier-po-metric-chip"
                    aria-pressed="true"
                    onClick={() => setMetricLens('all')}
                    title={`${poMetricVoice(metricLens)} — ${lensedOrders.length} ${lensedOrders.length === 1 ? 'order' : 'orders'} behind the number; a click stands the metric down`}
                    className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold uppercase tracking-wide tabular-nums ring-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${poMetricFamily(metricLens).pressed}`}
                  >
                    <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full bg-white/80 dark:bg-slate-950/50`} />
                    {poMetricVoice(metricLens)} <span className="opacity-80">{lensedOrders.length}</span>
                    <X className="h-3 w-3 opacity-70" aria-hidden="true" />
                  </button>
                </div>
              )}
              {purchaseOrders.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No purchase orders yet</p>
                  <p className="text-xs mt-1">Create a PO to start tracking orders</p>
                </div>
              ) : lensedOrders.length === 0 ? (
                <div
                  data-testid="supplier-po-lens-empty"
                  className="text-center py-8 text-muted-foreground px-4"
                >
                  {/* v2.255.0: the lens's own empty face — the honest answer
                      when the pressed house empties the view (the roster
                      itself still holds rows; the face says so and offers
                      the lift — the words never lie about the rows). */}
                  <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">
                    {metricLens !== 'all'
                      ? `No order on this roster ${poMetricEmptyVoice(metricLens)}`
                      : bandLens === 'silent'
                      ? 'No order on this roster keeps the silence'
                      : `No order on this roster wears ${bandLens}`}
                  </p>
                  <p className="text-xs mt-1">
                    {purchaseOrders.length} {purchaseOrders.length === 1 ? 'order' : 'orders'} on the roster — lift the lens to see {purchaseOrders.length === 1 ? 'it' : 'them'}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3 h-7 text-xs"
                    data-testid="supplier-po-band-clear"
                    onClick={() => setBandLens('ALL')}
                  >
                    <X className="h-3 w-3 mr-1" /> Clear the lens
                  </Button>
                  {metricLens !== 'all' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3 ml-2 h-7 text-xs"
                      data-testid="supplier-po-metric-clear"
                      onClick={() => setMetricLens('all')}
                    >
                      <X className="h-3 w-3 mr-1" /> Clear the metric
                    </Button>
                  )}
                </div>
              ) : (
                <div className="max-h-96 overflow-auto custom-scrollbar">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>PO #</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Status Timeline</TableHead>
                        <TableHead>Delivery</TableHead>
                        <TableHead>Received</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lensedOrders.map((po) => (
                        <TableRow key={po.id}>
                          <TableCell className="font-mono text-sm">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {po.poNumber}
                              {/* v2.253.0 THE BIRTH'S FIFTH FACE — the
                                  supplier's PO roster wears the violet birth
                                  (the branch roster's own chip, the SAME
                                  title voice): the sheet's id, the walk
                                  order's aisle, the days the aisle was last
                                  heard. The chip wears its aisle's band as
                                  the house's rail-coloured dot (the ONE
                                  home). A hand-raised PO renders the silent
                                  absence; a row whose read fell silent keeps
                                  the plain violet. */}
                              {po.originStockTake && (
                                <Badge
                                  data-testid="supplier-po-birth-chip"
                                  className="font-sans text-[9px] bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300 gap-0.5"
                                  title={`born at count sheet ${po.originStockTake.id}${po.originStockTake.walkAisle?.name ? ` — the walk order named ${po.originStockTake.walkAisle.name}` : ''}${po.originStockTake.walkAisle?.band ? ` — last heard ${daysVoice({ band: po.originStockTake.walkAisle.band as CadenceBand, daysSince: po.originStockTake.walkAisle.daysSince ?? null })}` : ''}`}
                                >
                                  {po.originStockTake.walkAisle?.band && (
                                    <span
                                      data-testid="supplier-po-band-dot"
                                      aria-hidden="true"
                                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${bandHouse(po.originStockTake.walkAisle.band as CadenceBand).rail}`}
                                    />
                                  )}
                                  <ClipboardList className="h-3 w-3" />
                                  BORN AT A COUNT SHEET
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{formatDate(po.orderDate)}</TableCell>
                          <TableCell>
                            <POStatusTimeline status={po.status} />
                          </TableCell>
                          <TableCell>
                            <DeliveryStatusIndicator po={po} />
                          </TableCell>
                          <TableCell className="w-[120px]">
                            <POReceivingProgress po={po} />
                          </TableCell>
                          <TableCell className="font-medium">{formatKES(po.totalAmount)}</TableCell>
                          <TableCell className="text-right">
                            {po.status !== 'CANCELLED' && po.status !== 'RECEIVED' && po.items && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => { setSelectedPO(po); setReceivePOOpen(true); }}
                              >
                                <ClipboardCheck className="h-3 w-3 mr-1" /> Receive
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="performance" className="mt-4">
          <SupplierPOPerformanceCard
            purchaseOrders={purchaseOrders}
            onDrillToOrders={(kind) => { setMetricLens(kind); setDetailTab('orders'); }}
          />
        </TabsContent>

        <TabsContent value="contact" className="mt-4">
          <Card className="backdrop-blur-sm bg-card/80">
            <CardContent className="p-4 space-y-4">
              {supplier.phone && (
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                    <Phone className="h-5 w-5 text-green-700 dark:text-green-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Phone</p>
                    <p className="font-medium">{supplier.phone}</p>
                  </div>
                </div>
              )}
              {supplier.email && (
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                    <Mail className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Email</p>
                    <p className="font-medium">{supplier.email}</p>
                  </div>
                </div>
              )}
              {supplier.contactPerson && (
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                    <User className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Contact Person</p>
                    <p className="font-medium">{supplier.contactPerson}</p>
                  </div>
                </div>
              )}
              {supplier.address && (
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center">
                    <MapPin className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Address</p>
                    <p className="font-medium">{[supplier.address, supplier.city].filter(Boolean).join(', ')}</p>
                  </div>
                </div>
              )}
              {supplier.taxPin && (
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                    <Hash className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">KRA PIN</p>
                    <p className="font-medium">{supplier.taxPin}</p>
                  </div>
                </div>
              )}
              {!supplier.phone && !supplier.email && !supplier.contactPerson && !supplier.address && !supplier.taxPin && (
                <div className="text-center py-8 text-muted-foreground">
                  <Building2 className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No contact information available</p>
                </div>
              )}

              {/* Send options */}
              <Separator />
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Quick Send</p>
                <div className="flex flex-wrap gap-2">
                  {supplier.phone && (
                    <>
                      <Button
                        size="sm"
                        className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                        onClick={() => {
                          const message = `Hello ${supplier.name}, this is Mbumah Hardware. We wanted to reach out regarding our supplier relationship.`;
                          openWhatsApp(supplier.phone!, message);
                        }}
                      >
                        <MessageSquare className="h-4 w-4" /> WhatsApp
                      </Button>
                      <Button
                        size="sm"
                        className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
                        onClick={() => {
                          const message = `Hello ${supplier.name}, this is Mbumah Hardware. We wanted to reach out regarding our supplier relationship.`;
                          openSMS(supplier.phone!, message);
                        }}
                      >
                        <Phone className="h-4 w-4" /> SMS
                      </Button>
                    </>
                  )}
                  {supplier.email && (
                    <Button
                      size="sm"
                      className="gap-1.5 bg-orange-600 hover:bg-orange-700 text-white"
                      onClick={() => {
                        const subject = `Mbumah Hardware - Supplier Communication`;
                        const body = `Dear ${supplier.contactPerson || supplier.name},\n\nThis is a message from Mbumah Hardware.\n\nBest regards,\nMbumah Hardware Team`;
                        openEmail(supplier.email!, subject, body);
                      }}
                    >
                      <Mail className="h-4 w-4" /> Email
                    </Button>
                  )}
                  {!supplier.phone && !supplier.email && (
                    <p className="text-xs text-muted-foreground">No phone or email available for sending.</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AddSupplierDialog open={editOpen} onOpenChange={setEditOpen} storeId={storeId} editSupplier={supplier} />
      <ReceivePODialog open={receivePOOpen} onOpenChange={setReceivePOOpen} purchaseOrder={selectedPO} />
    </div>
  );
}

function POActions({ po, storeId: _storeId }: { po: PurchaseOrderListItem; storeId: string }) {
  const queryClient = useQueryClient();
  const [receiveOpen, setReceiveOpen] = useState(false);

  const { data: poDetail } = useQuery({
    queryKey: ['purchase-order-detail', po.id],
    queryFn: () => purchaseOrdersApi.get(po.id),
    enabled: receiveOpen,
  });

  const statusMutation = useMutation({
    mutationFn: ({ status, notes }: { status: string; notes?: string }) =>
      purchaseOrdersApi.updateStatus(po.id, status, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('PO status updated');
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Update PO status');
      toast.error(msg);
    },
  });

  const nextStatusMap: Record<string, string> = {
    DRAFT: 'SENT',
    SENT: 'CONFIRMED',
    CONFIRMED: 'RECEIVED',
  };

  const nextStatus = nextStatusMap[po.status];

  return (
    <div className="flex items-center gap-1 justify-end">
      {nextStatus && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            statusMutation.mutate({ status: nextStatus });
          }}
          disabled={statusMutation.isPending}
        >
          {statusMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : `Mark ${nextStatus}`}
        </Button>
      )}
      {po.status === 'CONFIRMED' && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            setReceiveOpen(true);
          }}
        >
          <ClipboardCheck className="h-3 w-3 mr-1" /> Receive
        </Button>
      )}
      {po.status === 'DRAFT' && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs text-red-600 hover:text-red-700"
          onClick={(e) => {
            e.stopPropagation();
            statusMutation.mutate({ status: 'CANCELLED' });
          }}
          disabled={statusMutation.isPending}
        >
          Cancel
        </Button>
      )}
      <ReceivePODialog open={receiveOpen} onOpenChange={setReceiveOpen} purchaseOrder={poDetail?.data || null} />
    </div>
  );
}

// Send Order Dialog
//
// Send a purchase order (or a custom message) to a supplier via WhatsApp or
// Email. Calls suppliersApi.sendOrder(id, { channel, purchaseOrderId, message })
// which returns { waLink, channel, recipient, message, subject } - opens the
// waLink in a new tab on success.

function SendOrderDialog({
  open,
  onOpenChange,
  supplier,
  storeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: SupplierItem | null;
  storeId: string;
}) {
  const queryClient = useQueryClient();
  // Lazy initialisers - when the parent remounts this dialog with a new `key`
  // (per supplier.id), these run once with the new supplier so the form
  // pre-fills correctly. Avoids setState-in-effect.
  const [channel, setChannel] = useState<'WHATSAPP' | 'EMAIL'>('WHATSAPP');
  const [purchaseOrderId, setPurchaseOrderId] = useState<string>('none');
  const [message, setMessage] = useState(() =>
    `Hello ${supplier?.contactPerson || supplier?.name || 'there'}, this is Mbumah Hardware. ` +
    `We would like to place an order. Please confirm availability and pricing. Thank you!`,
  );

  // Load this supplier's POs so the user can attach one (optional).
  const { data: poData, isLoading: poLoading } = useQuery({
    queryKey: ['supplier-purchase-orders', storeId, supplier?.id],
    queryFn: () => purchaseOrdersApi.list({ storeId, supplierId: supplier?.id, limit: 50 }),
    enabled: !!supplier && open,
  });
  const purchaseOrders: PurchaseOrderListItem[] = Array.isArray(poData?.data) ? poData.data : [];

  const sendMutation = useMutation({
    mutationFn: async (): Promise<SupplierSendOrderResult> => {
      if (!supplier) throw new Error('No supplier selected');
      // Either a PO id OR a custom message must be provided.
      const payload: {
        purchaseOrderId?: string;
        message?: string;
        channel: 'WHATSAPP' | 'EMAIL';
      } = { channel };
      if (purchaseOrderId && purchaseOrderId !== 'none') {
        payload.purchaseOrderId = purchaseOrderId;
        if (message.trim()) payload.message = message.trim();
      } else {
        if (!message.trim()) throw new Error('Message is required when no purchase order is selected');
        payload.message = message.trim();
      }
      // Preferred: typed API client (returns ApiResponse<SupplierSendOrderResult>).
      try {
        const res = await suppliersApi.sendOrder(supplier.id, payload);
        if (res?.data) return res.data;
      } catch {
        // fall through to direct fetch
      }
      // Fallback: direct fetch with same-origin credentials.
      const r = await fetch(`/api/suppliers/${supplier.id}/send-order`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await r.json()) as { success?: boolean; data?: SupplierSendOrderResult; error?: string };
      if (!json.success || !json.data) {
        throw new Error(json.error || `Request failed: ${r.status}`);
      }
      return json.data;
    },
    onSuccess: (result) => {
      toast.success(`Order sent to ${supplier?.name || 'supplier'} via ${result.channel}`);
      // Open the WhatsApp / mailto link in a new tab so the user can dispatch it.
      if (result.waLink) {
        try {
          window.open(result.waLink, '_blank');
        } catch {
          /* pop-up blocked - link is also visible in the success toast */
        }
      }
      queryClient.invalidateQueries({ queryKey: ['messages', storeId] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders', storeId] });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = handleError(err, 'Send order to supplier');
      toast.error(msg);
    },
  });

  if (!supplier) return null;

  // Channel-specific helper text
  const channelMissing = channel === 'WHATSAPP' ? !supplier.phone : !supplier.email;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={
        <span className="flex items-center gap-2">
          <Send className="h-5 w-5 text-primary" />
          Send Order to {supplier.name}
        </span>
      }
      description={
        channel === 'WHATSAPP'
          ? `Generates a WhatsApp deep link ${supplier.phone ? `to ${supplier.phone}` : '(no phone on file)'} you can open and send.`
          : `Generates an email ${supplier.email ? `to ${supplier.email}` : '(no email on file)'} with the order details.`
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sendMutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => sendMutation.mutate()}
            disabled={sendMutation.isPending || channelMissing || (purchaseOrderId === 'none' && !message.trim())}
            className="bg-green-600 hover:bg-green-700 text-white gap-2"
          >
            {sendMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send via {channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {channelMissing && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800 dark:text-amber-300">
              This supplier has no {channel === 'WHATSAPP' ? 'phone number' : 'email address'} on file.
              {channel === 'WHATSAPP'
                ? ' Switch to Email or update the supplier profile first.'
                : ' Switch to WhatsApp or update the supplier profile first.'}
            </p>
          </div>
        )}

        {/* Channel */}
        <div className="space-y-2">
          <Label>Channel</Label>
          <Select value={channel} onValueChange={(v) => setChannel(v as 'WHATSAPP' | 'EMAIL')}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="WHATSAPP">
                <span className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-green-700" /> WhatsApp
                </span>
              </SelectItem>
              <SelectItem value="EMAIL">
                <span className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-amber-700" /> Email
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Optional PO selector */}
        <div className="space-y-2">
          <Label>Purchase Order <span className="text-muted-foreground">(optional)</span></Label>
          <Select value={purchaseOrderId} onValueChange={setPurchaseOrderId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a purchase order..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No PO - send custom message</SelectItem>
              {poLoading ? (
                <SelectItem value="__loading" disabled>Loading…</SelectItem>
              ) : purchaseOrders.length === 0 ? (
                <SelectItem value="__empty" disabled>No purchase orders on file</SelectItem>
              ) : (
                purchaseOrders.map((po) => (
                  <SelectItem key={po.id} value={po.id}>
                    {po.poNumber} · {formatKES(po.totalAmount)} · {po.status}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            Selecting a PO attaches the full order details (items, totals, expected delivery date) to the message.
          </p>
        </div>

        {/* Custom message (optional when a PO is selected, required otherwise) */}
        <div className="space-y-2">
          <Label>
            Custom Message
            {purchaseOrderId !== 'none' && <span className="text-muted-foreground"> (optional add-on)</span>}
            {purchaseOrderId === 'none' && <span className="text-red-500"> *</span>}
          </Label>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            placeholder="Type an optional message to accompany the order…"
            className="resize-y"
          />
          <p className="text-[11px] text-muted-foreground">{message.length} characters</p>
        </div>

        {/* Recipient summary */}
        <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Recipient</span>
            <span className="font-medium">
              {channel === 'WHATSAPP' ? (supplier.phone || '-') : (supplier.email || '-')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Contact person</span>
            <span className="font-medium">{supplier.contactPerson || '-'}</span>
          </div>
        </div>
      </div>
    </ResponsiveDialog>
  );
}

// v2.331.0 THE SUPPLIERS LENS'S OWN WORD — the suppliers desk's active
// filter answers the address bar too: `?sup-status=active` lands the
// roster with the active lens already chosen (the customers desk's
// `?cust-debt=` law, one release later, on the next desk). The law is
// MEMBERSHIP, ONE home (`parseInitialNamedMember`): the value must name
// a lens the desk actually offers — case-sensitive (the desk's own
// words are lowercase, so `ACTIVE` is an unknown word, not a clever
// match) — and anything missing or unknown answers 'all' (never
// stranded). The word is desk-prefixed per the Task 44 collision law: a
// desk-prefixed word can never leak across client-side tab switches,
// and the bare `?status=` word belongs to the /hr/performance route (a
// different URL space, pinned in the v2.328 test).
// Collision-checked at round start: no reader of `sup-status` exists anywhere in src/.
// Read-on-mount ONLY (the one-writer law): the landing word is the
// LANDING lens, never rewritten; the Select owns the state after.
export const SUP_STATUS_FILTERS = ['all', 'active', 'inactive'] as const;

function initialSupStatus(): string {
  if (typeof window === 'undefined') return 'all';
  return parseInitialNamedMember(window.location.search, 'sup-status', SUP_STATUS_FILTERS, 'all');
}

// v2.332.0 THE PURCHASE-ORDER LENS'S OWN WORD — the suppliers desk's PO
// status lens answers the address bar too: `?sup-po=SENT` lands the
// purchase-orders section with the sent lens already chosen (the
// suppliers desk's SECOND word — the desk that inherited `?sup-status=`
// now speaks for its other lens as well). The law is the SAME
// MEMBERSHIP through the ONE home (`parseInitialNamedMember`): the
// value must name a lens the PO Select actually offers — case-sensitive
// (the PO lens's own words are UPPERCASE, so `draft` is an unknown
// word, not a clever match — the inverse voice, the po-status desk's
// gait) — and anything missing or unknown answers 'all' (never
// stranded). The word is desk-prefixed per the Task 44 collision law: a
// desk-prefixed word can never leak across client-side tab switches,
// and the purchase-orders desk's own `?po-status=` word stays the
// roster's — this word names the suppliers SECTION's lens.
// Collision-checked at round start: no reader of `sup-po` exists anywhere in src/.
// Read-on-mount ONLY (the one-writer law): the landing word is the
// LANDING lens, never rewritten; the Select owns the state after.
export const SUP_PO_FILTERS = ['all', 'DRAFT', 'SENT', 'CONFIRMED', 'RECEIVED', 'CANCELLED'] as const;

function initialSupPo(): string {
  if (typeof window === 'undefined') return 'all';
  return parseInitialNamedMember(window.location.search, 'sup-po', SUP_PO_FILTERS, 'all');
}

export default function SuppliersTab() {
  const currentStoreId = useAppStore((s) => s.currentStoreId);
  const _queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // v2.331.0 THE SUPPLIERS LENS'S OWN WORD — the seed reads `?sup-status=`
  // (membership law, one home); a hand-driven Select afterwards is the
  // human's truth.
  const [filterStatus, setFilterStatus] = useState<string>(initialSupStatus);
  // v2.331.0 THE LANDING WORD — the address-bar word the desk answered at
  // mount ('all' when the landing carried no lens). The chip speaks it
  // ONCE: dismissed or hand-changed, the landing is over and the chip
  // retires — an honest face never claims a landing that is done (the
  // customers desk's rose chip law, worn in the lens's emerald).
  const [landedSupStatus] = useState<string>(initialSupStatus);
  const [landingLive, setLandingLive] = useState(true);

  // v2.331.0: a hand-driven change retires the landing word — the chip
  // speaks the ADDRESS BAR's landing, never the human's next choice.
  const chooseSupStatus = (value: string) => {
    setFilterStatus(value);
    setLandingLive(false);
  };
  const [addOpen, setAddOpen] = useState(false);
  const [createPOOpen, setCreatePOOpen] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  // v2.332.0: the PO lens's seed reads `?sup-po=` (membership law, one
  // home); a hand-driven Select afterwards is the human's truth.
  const [poFilterStatus, setPoFilterStatus] = useState<string>(initialSupPo);
  // v2.332.0 THE LANDING WORD — the address-bar word the PO section
  // answered at mount ('all' when the landing carried no lens). The chip
  // speaks it ONCE: dismissed or hand-changed, the landing is over and
  // the chip retires — an honest face never claims a landing that is
  // done (the portable chip law, worn in the lens's cyan).
  const [landedSupPo] = useState<string>(initialSupPo);
  const [poLandingLive, setPoLandingLive] = useState(true);

  // v2.332.0: a hand-driven change retires the PO landing word — the
  // chip speaks the ADDRESS BAR's landing, never the human's next choice.
  const chooseSupPo = (value: string) => {
    setPoFilterStatus(value);
    setPoLandingLive(false);
  };
  // Send Order dialog state
  const [sendOrderOpen, setSendOrderOpen] = useState(false);
  const [sendOrderSupplier, setSendOrderSupplier] = useState<SupplierItem | null>(null);
  // v2.423.0 THE ARC'S FOURTH WORD — the shelf drill's door: the
  // products chip grows the PRESS (the row's own click keeps opening
  // the full detail drill — the chip answers the narrower question,
  // "what does this supplier provide", without leaving the roster).
  const [shelfSupplier, setShelfSupplier] = useState<SupplierItem | null>(null);

  // Debounce search input by 300ms so typing doesn't fire a request per keystroke.
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery]);

  const { data: suppliersData, isLoading: suppliersLoading } = useQuery({
    queryKey: ['suppliers', currentStoreId, debouncedSearch, filterStatus],
    queryFn: () => suppliersApi.list({
      storeId: currentStoreId,
      search: debouncedSearch || undefined,
      isActive: filterStatus === 'all' ? undefined : filterStatus === 'active' ? 'true' : 'false',
      limit: 100,
    }),
    enabled: !!currentStoreId,
  });

  const { data: poData, isLoading: poLoading } = useQuery({
    queryKey: ['purchase-orders', currentStoreId, poFilterStatus],
    queryFn: () => purchaseOrdersApi.list({
      storeId: currentStoreId,
      status: poFilterStatus === 'all' ? undefined : poFilterStatus,
      limit: 50,
    }),
    enabled: !!currentStoreId,
  });

  const suppliers: SupplierItem[] = Array.isArray(suppliersData?.data) ? suppliersData.data : [];
  const purchaseOrders: PurchaseOrderListItem[] = Array.isArray(poData?.data) ? poData.data : [];

  const activeSuppliers = suppliers.filter((s) => s.isActive).length;
  const pendingPOs = purchaseOrders.filter((po) => ['DRAFT', 'SENT', 'CONFIRMED'].includes(po.status)).length;
  const totalPayables = purchaseOrders
    .filter((po) => po.status !== 'CANCELLED')
    .reduce((sum, po) => sum + po.totalAmount, 0);
  const _avgRating = suppliers.length > 0
    ? (suppliers.reduce((s, sup) => s + sup.rating, 0) / suppliers.length).toFixed(1)
    : '0';

  const exportCSV = () => {
    const headers = ['Name', 'Email', 'Phone', 'City', 'Contact Person', 'Payment Terms', 'Rating', 'Active', 'PO Count', 'Product Count'];
    const rows = suppliers.map((s) => [
      s.name,
      s.email || '',
      s.phone || '',
      s.city || '',
      s.contactPerson || '',
      getPaymentTermsLabel(s.paymentTerms),
      String(s.rating),
      String(s.isActive),
      String(s.purchaseOrderCount || 0),
      // v2.420.0 THE ARC'S FIRST WORD: the roster's size rides the export.
      String(s.productCount || 0),
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `suppliers_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast.success('CSV exported successfully');
  };

  if (selectedSupplierId) {
    return (
      <div className="p-1">
        <SupplierDetailView
          supplierId={selectedSupplierId}
          onBack={() => setSelectedSupplierId(null)}
          storeId={currentStoreId}
        />
      </div>
    );
  }

  return (
    <div className="p-1 space-y-4">
      {/* Overview Stats - Glass-morphism with gradient icons */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="glass-card stagger-1 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-default">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-sm">
                <Truck className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">Total Suppliers</p>
                <p className="text-xl font-bold">{suppliers.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass-card stagger-2 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-default">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-600 text-white shadow-sm">
                <Building2 className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">Active Suppliers</p>
                <p className="text-xl font-bold">{activeSuppliers}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass-card stagger-3 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-default">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-sm">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">Pending Orders</p>
                <p className="text-xl font-bold">{pendingPOs}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass-card stagger-4 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-default">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-gradient-to-br from-purple-500 to-purple-600 text-white shadow-sm">
                <DollarSign className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">Total Payables</p>
                <p className="text-xl font-bold whitespace-nowrap">{formatKES(totalPayables)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add Supplier Button */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="h-9 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white shadow-sm"
          onClick={() => setAddOpen(true)}
        >
          <Plus className="h-4 w-4 mr-1" /> Add Supplier
        </Button>
      </div>

      {/* Supplier Performance Cards */}
      {suppliers.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {suppliers.slice(0, 6).map((supplier, index) => {
            // Compute simple performance data from available info
            const supplierPOs = purchaseOrders.filter((po) => po.supplierId === supplier.id);
            const nonCancelledPOs = supplierPOs.filter((po) => po.status !== 'CANCELLED');
            const totalSpend = nonCancelledPOs.reduce((sum, po) => sum + po.totalAmount, 0);
            const receivedPOs = supplierPOs.filter((po) => po.status === 'RECEIVED');
            const onTimePOs = receivedPOs.filter((po) => {
              if (!po.expectedDate || !po.receivedAt) return true;
              return new Date(po.receivedAt) <= new Date(po.expectedDate);
            });
            const onTimeRate = receivedPOs.length > 0 ? Math.round((onTimePOs.length / receivedPOs.length) * 100) : 100;
            const outstandingPOs = supplierPOs.filter((po) => ['DRAFT', 'SENT', 'CONFIRMED'].includes(po.status));
            const outstandingBalance = outstandingPOs.reduce((sum, po) => sum + po.totalAmount, 0);
            const lastOrderDate = supplierPOs.length > 0 ? supplierPOs.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime())[0].orderDate : null;
            const recentOrders = supplierPOs.filter((po) => {
              const d = new Date(po.orderDate);
              const threeMonthsAgo = new Date();
              threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
              return d >= threeMonthsAgo;
            });
            const trend: 'up' | 'down' | 'stable' = recentOrders.length > nonCancelledPOs.length / 4 ? 'up' : recentOrders.length === 0 ? 'down' : 'stable';

            const performanceData = {
              supplierId: supplier.id,
              supplierName: supplier.name,
              contactPerson: supplier.contactPerson,
              email: supplier.email,
              phone: supplier.phone,
              rating: supplier.rating,
              paymentTerms: supplier.paymentTerms,
              metrics: {
                totalOrders: nonCancelledPOs.length,
                totalSpend,
                onTimeDeliveryRate: onTimeRate,
                avgFulfillmentDays: 0,
                qualityRating: supplier.rating,
                topProducts: [],
                outstandingBalance,
                lastOrderDate,
                trend,
                performanceScore: Math.round((onTimeRate / 100) * 5 * 0.4 + supplier.rating * 0.3 + Math.min(nonCancelledPOs.length / 10, 1) * 5 * 0.3),
              },
            };

            return (
              <SupplierPerformanceCard
                key={supplier.id}
                data={performanceData}
                rank={index + 1}
                onClick={() => setSelectedSupplierId(supplier.id)}
              />
            );
          })}
        </div>
      )}

      {/* Supplier List - Cards */}
      <Card className="glass-card">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <CardTitle className="text-base">Suppliers</CardTitle>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search suppliers..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 h-9 w-full sm:w-56"
                />
              </div>
              {/* v2.331.0: the hand-driven Select is voice 2 — a
                  hand-driven change retires the landing word. */}
              <Select value={filterStatus} onValueChange={chooseSupStatus}>
                <SelectTrigger className="h-9 w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
              {/* v2.331.0 THE LANDING WORD CHIP, FOURTH WEARING — a link
                  that landed the roster pre-filtered wears a chip naming
                  the word it answered (?sup-status=…), styled in the
                  lens's own EMERALD family (the active-supplier semantic
                  color the desk already speaks) with dark-mode variants,
                  the Link2 icon, a `title` tooltip, and a one-press
                  dismissal that clears the lens the word seeded. The
                  chip retires the moment the human owns the filter —
                  a hand-driven Select or the chip's own dismissal.
                  `data-testid="sup-landing-word"` — the QA walk's
                  handle. */}
              {landingLive && landedSupStatus !== 'all' && filterStatus === landedSupStatus && (
                <LandingChip
                  variant="quiet"
                  storey={200}
                  hue="emerald"
                  data-testid="sup-landing-word"
                  title="The desk landed with this filter from the address bar — press to clear it"
                  label={`landed ?sup-status=${landedSupStatus}`}
                  onDismiss={() => {
                    setFilterStatus('all');
                    setLandingLive(false);
                  }}
                />
              )}
              <Button variant="outline" size="sm" className="h-9" onClick={exportCSV} disabled={suppliers.length === 0}>
                <Download className="h-4 w-4 mr-1" />
                <span className="hidden sm:inline">Export</span>
              </Button>
              <Button size="sm" className="h-9" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                <span className="hidden sm:inline">Add</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {suppliersLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : suppliers.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <div className="relative mx-auto w-20 h-20 mb-4">
                <div className="absolute inset-0 bg-muted/50 backdrop-blur-sm rounded-2xl border border-border/30" />
                <Truck className="absolute inset-0 m-auto h-10 w-10 text-muted-foreground/30" />
              </div>
              <p className="text-base font-medium">No suppliers found</p>
              <p className="text-sm text-muted-foreground mt-1">Add your first supplier to get started</p>
              <Button size="sm" className="mt-3" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4 mr-1" /> Add Supplier
              </Button>
            </div>
          ) : (
            <div className="max-h-96 overflow-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="hidden md:table-cell">Contact</TableHead>
                    <TableHead className="hidden sm:table-cell">City</TableHead>
                    <TableHead>Rating</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Last Order</TableHead>
                    <TableHead className="text-right">POs</TableHead>
                    {/* v2.420.0 THE ARC'S FIRST WORD: the supplier's own product
                        roster size — the desk answers "what does this supplier
                        provide" in one read (the wire's productCount). */}
                    <TableHead className="text-right">Products</TableHead>
                    <TableHead className="w-[60px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.map((supplier) => (
                    <TableRow
                      key={supplier.id}
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => setSelectedSupplierId(supplier.id)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className={`bg-gradient-to-br ${getAvatarGradient(supplier.name)} text-white text-xs font-bold`}>
                              {supplier.name.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium text-sm">{supplier.name}</p>
                            {supplier.contactPerson && (
                              <p className="text-xs text-muted-foreground">{supplier.contactPerson}</p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="space-y-0.5">
                          {supplier.phone && (
                            <p className="text-xs flex items-center gap-1"><Phone className="h-3 w-3" />{supplier.phone}</p>
                          )}
                          {supplier.email && (
                            <p className="text-xs flex items-center gap-1 truncate max-w-[180px]"><Mail className="h-3 w-3 shrink-0" />{supplier.email}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-sm">{supplier.city || '-'}</TableCell>
                      <TableCell>
                        <StarRating rating={supplier.rating} readonly />
                      </TableCell>
                      <TableCell>
                        <Badge className={`text-xs ${supplier.isActive ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full mr-1 inline-block ${supplier.isActive ? 'bg-green-500' : 'bg-red-500'}`} />
                          {supplier.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">
                        {supplier.purchaseOrders?.[0]?.orderDate ? formatDate(supplier.purchaseOrders[0].orderDate) : '-'}
                      </TableCell>
                      <TableCell className="text-right font-medium">{supplier.purchaseOrderCount || 0}</TableCell>
                      {/* v2.420.0: the arc's answer on the supplier's own row —
                          a zero reads honestly (this supplier provides nothing
                          yet), never hidden.
                          v2.423.0 THE ARC'S FOURTH WORD: the chip grows the
                          PRESS — one press opens the shelf drill (a right-side
                          sheet listing this supplier's products, the roster
                          staying live underneath). The row's own click still
                          opens the full detail drill — the chip answers the
                          narrower question without leaving the roster, so the
                          press stops the row's propagation. The zero chip is
                          pressable too: the honest empty shelf is a REAL
                          face, never a hidden one. */}
                      <TableCell className="text-right">
                        <button
                          type="button"
                          data-testid="sup-products-chip"
                          title={`Open ${supplier.name}'s shelf — the products this supplier provides`}
                          aria-label={`Open ${supplier.name}'s shelf — ${(supplier.productCount || 0)} product${(supplier.productCount || 0) === 1 ? '' : 's'} provided`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setShelfSupplier(supplier);
                          }}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                            (supplier.productCount || 0) > 0
                              ? 'bg-sky-100 text-sky-700 hover:bg-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25'
                              : 'bg-muted text-muted-foreground hover:bg-muted/70 dark:hover:bg-muted/50'
                          }`}
                        >
                          <Package className="h-3 w-3" />
                          {supplier.productCount || 0}
                        </button>
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 shrink-0"
                              aria-label={`Actions for ${supplier.name}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                              {supplier.name}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={(e) => {
                                e.preventDefault();
                                setSendOrderSupplier(supplier);
                                setSendOrderOpen(true);
                              }}
                              className="gap-2 cursor-pointer"
                            >
                              <Send className="h-4 w-4 text-green-700" />
                              Send Order…
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={(e) => {
                                e.preventDefault();
                                setSelectedSupplierId(supplier.id);
                              }}
                              className="gap-2 cursor-pointer"
                            >
                              <Eye className="h-4 w-4" />
                              View Details
                            </DropdownMenuItem>
                            {supplier.phone && (
                              <DropdownMenuItem
                                onSelect={(e) => {
                                  e.preventDefault();
                                  openWhatsApp(
                                    supplier.phone!,
                                    `Hello ${supplier.name}, this is Mbumah Hardware. We wanted to reach out regarding our supplier relationship.`,
                                  );
                                }}
                                className="gap-2 cursor-pointer"
                              >
                                <Phone className="h-4 w-4 text-green-700" />
                                Quick WhatsApp
                              </DropdownMenuItem>
                            )}
                            {supplier.phone && (
                              <DropdownMenuItem
                                onSelect={(e) => {
                                  e.preventDefault();
                                  openSMS(
                                    supplier.phone!,
                                    `Hello ${supplier.name}, this is Mbumah Hardware. We wanted to reach out regarding our supplier relationship.`,
                                  );
                                }}
                                className="gap-2 cursor-pointer"
                              >
                                <Smartphone className="h-4 w-4 text-emerald-700" />
                                Quick SMS
                              </DropdownMenuItem>
                            )}
                            {supplier.email && (
                              <DropdownMenuItem
                                onSelect={(e) => {
                                  e.preventDefault();
                                  openEmail(
                                    supplier.email!,
                                    `Mbumah Hardware - Supplier Communication`,
                                    `Dear ${supplier.contactPerson || supplier.name},\n\nThis is a message from Mbumah Hardware.\n\nBest regards,\nMbumah Hardware Team`,
                                  );
                                }}
                                className="gap-2 cursor-pointer"
                              >
                                <Mail className="h-4 w-4 text-amber-700" />
                                Quick Email
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Purchase Orders Section - */}
      <Card className="backdrop-blur-sm bg-card/80 border-border/50">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <CardTitle className="text-base">Purchase Orders</CardTitle>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* v2.332.0: the hand-driven Select is voice 2 — a
                  hand-driven change retires the landing word. */}
              <Select value={poFilterStatus} onValueChange={chooseSupPo}>
                <SelectTrigger className="h-9 w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="SENT">Sent</SelectItem>
                  <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                  <SelectItem value="RECEIVED">Received</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
              {/* v2.332.0 THE LANDING WORD CHIP, FIFTH WEARING — a link
                  that landed the PO section pre-filtered wears a chip
                  naming the word it answered (?sup-po=…), styled in the
                  lens's own CYAN family (the delivery-tracking hue —
                  the vocabulary now reads indigo/amber/rose/emerald/
                  cyan across the five lenses) with dark-mode variants,
                  the Link2 icon, a `title` tooltip, and a one-press
                  dismissal that clears the lens the word seeded. The
                  chip retires the moment the human owns the filter —
                  a hand-driven Select or the chip's own dismissal.
                  `data-testid="sup-po-landing-word"` — the QA walk's
                  handle. */}
              {poLandingLive && landedSupPo !== 'all' && poFilterStatus === landedSupPo && (
                <LandingChip
                  variant="quiet"
                  storey={200}
                  hue="cyan"
                  data-testid="sup-po-landing-word"
                  title="The desk landed with this filter from the address bar — press to clear it"
                  label={`landed ?sup-po=${landedSupPo}`}
                  onDismiss={() => {
                    setPoFilterStatus('all');
                    setPoLandingLive(false);
                  }}
                />
              )}
              <Button size="sm" className="h-9" onClick={() => setCreatePOOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                <span className="hidden sm:inline">New PO</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {poLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
            </div>
          ) : purchaseOrders.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <div className="relative mx-auto w-16 h-16 mb-3">
                <div className="absolute inset-0 bg-muted/50 backdrop-blur-sm rounded-2xl border border-border/30" />
                <Package className="absolute inset-0 m-auto h-8 w-8 text-muted-foreground/30" />
              </div>
              <p className="font-medium text-sm">No purchase orders</p>
              <p className="text-xs mt-1">Create a purchase order to track supplier deliveries</p>
            </div>
          ) : (
            <div className="max-h-96 overflow-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>PO #</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status Timeline</TableHead>
                    <TableHead>Delivery</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseOrders.map((po) => (
                    <TableRow key={po.id}>
                      <TableCell className="font-mono text-sm">{po.poNumber}</TableCell>
                      <TableCell className="text-sm">{po.supplier?.name || '-'}</TableCell>
                      <TableCell className="text-sm">{formatDate(po.orderDate)}</TableCell>
                      <TableCell>
                        <POStatusTimeline status={po.status} />
                      </TableCell>
                      <TableCell>
                        <DeliveryStatusIndicator po={po} />
                      </TableCell>
                      <TableCell className="text-right font-medium">{formatKES(po.totalAmount)}</TableCell>
                      <TableCell className="text-right">
                        <POActions po={po} storeId={currentStoreId} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <AddSupplierDialog open={addOpen} onOpenChange={setAddOpen} storeId={currentStoreId} />
      <CreatePODialog open={createPOOpen} onOpenChange={setCreatePOOpen} storeId={currentStoreId} suppliers={suppliers} />
      <SendOrderDialog
        key={sendOrderSupplier?.id ?? 'none'}
        open={sendOrderOpen}
        onOpenChange={(open) => {
          setSendOrderOpen(open);
          if (!open) setSendOrderSupplier(null);
        }}
        supplier={sendOrderSupplier}
        storeId={currentStoreId}
      />
      {/* v2.423.0 THE ARC'S FOURTH WORD: the shelf drill — the chip's own
          door, keyed by the supplier so a second press on another row
          opens THAT supplier's shelf fresh (the SendOrderDialog's own
          keying law). */}
      <SupplierShelfSheet
        key={shelfSupplier?.id ?? 'shelf-none'}
        supplier={shelfSupplier}
        storeId={currentStoreId}
        onOpenChange={(open) => {
          if (!open) setShelfSupplier(null);
        }}
      />
    </div>
  );
}

/* v2.423.0 THE ARC'S FOURTH WORD — THE SUPPLIER OPENS ITS SHELF.
 *
 * The products chip's door: a right-side sheet answering "what does
 * this supplier provide" without leaving the roster. ONE fetch (the
 * wire's own supplierId filter — the drill never downloads the whole
 * catalog), ONE arithmetic (supplierShelfSummary reads the grouping
 * strip's own reduce; the rows wear shelfRowState's out/low/ok
 * families), and the honest faces:
 *   - the summary strip speaks the shelf's voice (N products · M units ·
 *     KES shelf value) — the SAME numbers the inventory lens's card
 *     speaks for the same supplier, from the same home;
 *   - every row wears its family: rose 'Out of stock', amber 'Low —
 *     stock ≤ reorder', emerald healthy (the inventory desk's own
 *     low-stock vocabulary, never a second copy);
 *   - an empty answer reads the honest empty shelf ("provides nothing
 *     yet") — the zero chip's press keeps its face;
 *   - the sheet closes without disturbing the roster (no state of the
 *     desk's own moves — the roster's filters, landing chips and
 *     selections stay exactly as the human left them);
 *   - v2.424.0 THE ARC'S FIFTH WORD: the debt's own strip — the census
 *     speaks what the order would carry and the press folds the owed
 *     rows into the PO desk's pocket (ONE home with the banner's send:
 *     the same envelope, the same one-way laws, the desk's own pre-pick
 *     dressing the maker's pen from the live shelf).
 */
function SupplierShelfSheet({
  supplier,
  storeId,
  onOpenChange,
}: {
  supplier: SupplierItem | null;
  storeId: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['supplier-shelf', storeId, supplier?.id],
    // enabled keeps the fetch honest — the id rides only when the door
    // names its supplier (no non-null assertion: the lint baseline is
    // bought, never borrowed).
    queryFn: () => productsApi.list({ storeId, supplierId: supplier?.id ?? '', limit: 500 }),
    enabled: !!supplier && !!storeId,
  });

  const rows: ProductListItem[] = Array.isArray(data?.data) ? data.data : [];
  // The shelf's own voice — the grouping lib's arithmetic, keyed to THIS
  // supplier (a stale row never rides the shelf: the helper keeps only
  // the rows the id claims).
  const summary = supplier ? supplierShelfSummary(rows, supplier.id) : { products: 0, totalUnits: 0, shelfValue: 0, shelfCost: 0 };
  // v2.424.0 THE ARC'S FIFTH WORD — the action's arithmetic: the owed
  // rows the order would carry (the lib's own filter keyed to THIS
  // supplier — the id is the truth), the census's unit voice, and the
  // maker's census (every carried row names the same maker on this
  // wire, so the toast speaks the name; any mixed world stays quiet —
  // the honest absence, never a majority's guess).
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const owedRows = supplier ? shelfOwedRows(rows, supplier.id) : [];
  const owedUnits = shelfOwedUnits(owedRows);
  const owedMaker = orderHandoffSupplier(owedRows);
  const owed = owedRows.length > 0;
  // The strip's honest faces: emerald only when EVERY row is healthy —
  // a shelf with a red or amber row never wears the healthy green (the
  // census speaks the order's shape, never a mood).
  const allOk = rows.length > 0 && rows.every((p) => shelfRowState(p.quantityInStock, p.reorderLevel) === 'ok');
  // The branch's name as the pocket prints it (STORE_LIST's own voice,
  // the banner's honest fallback when the wire carries a store the list
  // has not met).
  const reorderStoreName = STORE_LIST.find((s) => s.id === storeId)?.name ?? 'MBUMAH HARDWARE';
  // THE FOLD (the banner's own order of operations): the rows ride the
  // sessionStorage pocket, the sheet closes, the shell walks to the PO
  // desk — whose mount consumes the envelope ONE time and opens the
  // create form with the rows pre-picked (the desk's own pre-pick law
  // dresses the supplier's pen from the live shelf, never the pocket's
  // names). A fold that lands empty never walks (an order of zero lines
  // would be a lie with a receipt).
  const onReorder = () => {
    if (!supplier || !owed) return;
    const payload = buildOrderHandoff(storeId, reorderStoreName, new Date(), owedRows);
    if (payload.items.length === 0) return;
    writeOrderHandoff(payload);
    onOpenChange(false);
    setActiveTab('purchase-orders');
    toast.success(`The shelf's debt rides to the purchase order desk — ${payload.lines} line${payload.lines === 1 ? '' : 's'}, ${payload.units} unit${payload.units === 1 ? '' : 's'} carried${owedMaker ? ` for ${owedMaker}` : ''}.`);
  };

  return (
    <Sheet open={!!supplier} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg overflow-y-auto custom-scrollbar"
        data-testid="sup-shelf-sheet"
      >
        <SheetHeader className="pb-2">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Avatar className="h-7 w-7">
              <AvatarFallback className={`bg-gradient-to-br ${supplier ? getAvatarGradient(supplier.name) : ''} text-white text-[10px] font-bold`}>
                {supplier ? supplier.name.slice(0, 2).toUpperCase() : ''}
              </AvatarFallback>
            </Avatar>
            <span data-testid="sup-shelf-title">{supplier ? `${supplier.name}'s shelf` : 'Shelf'}</span>
          </SheetTitle>
          <SheetDescription className="text-xs" data-testid="sup-shelf-summary">
            {supplier
              ? `${summary.products} product${summary.products === 1 ? '' : 's'} · ${formatQty(summary.totalUnits)} unit${summary.totalUnits === 1 ? '' : 's'} on the shelf · ${formatKES(summary.shelfValue)} shelf value`
              : ''}
          </SheetDescription>
        </SheetHeader>

        {supplier && (
          <div className="px-4 pb-6 space-y-2">
            {isLoading ? (
              <div className="space-y-2 pt-2">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
              </div>
            ) : rows.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground" data-testid="sup-shelf-empty">
                <Package className="mx-auto h-8 w-8 mb-2 opacity-40" />
                <p className="text-sm font-medium">{supplier.name} provides nothing yet</p>
                <p className="text-xs mt-1">Assign this supplier to a product on the inventory desk and its shelf fills here.</p>
              </div>
            ) : (
              rows.map((p) => {
                const state = shelfRowState(p.quantityInStock, p.reorderLevel);
                return (
                  <div
                    key={p.id}
                    data-testid="sup-shelf-row"
                    data-shelf-state={state}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                      state === 'out'
                        ? 'border-rose-200 bg-rose-50/60 dark:border-rose-500/25 dark:bg-rose-500/10'
                        : state === 'low'
                          ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-500/10'
                          : 'border-border/60 bg-card hover:bg-muted/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">{p.sku}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold tabular-nums">{formatQty(p.quantityInStock)}</p>
                      <p
                        className={`text-[11px] leading-tight ${
                          state === 'out'
                            ? 'text-rose-600 dark:text-rose-400'
                            : state === 'low'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {state === 'out' ? 'Out of stock' : state === 'low' ? `Low — owes ${formatQty(shelfShortfall(p.quantityInStock, p.reorderLevel))} to reorder` : 'Healthy'}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">{formatKES(p.pricePerUnit)}</p>
                    </div>
                  </div>
                );
              })
            )}
            {/* v2.424.0 THE ARC'S FIFTH WORD — the debt's own strip: the
                census speaks what the order would carry (the family keyed
                to the honest state — amber owes, emerald all-healthy,
                neutral the at-level world), and the press folds the owed
                rows into the pocket and walks to the PO desk (the create
                form opens with the rows pre-picked, the maker's pen
                dressed by the desk's own pre-pick law). */}
            {!isLoading && rows.length > 0 && (
              <div
                data-testid="sup-shelf-actions"
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                  owed
                    ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-500/10'
                    : allOk
                      ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/25 dark:bg-emerald-500/10'
                      : 'border-border/60 bg-card'
                }`}
              >
                <div className="min-w-0">
                  <p
                    data-testid="sup-shelf-owed"
                    className={`text-xs font-medium ${
                      owed
                        ? 'text-amber-700 dark:text-amber-300'
                        : allOk
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {owed
                      ? `${owedRows.length} product${owedRows.length === 1 ? '' : 's'} ${owedRows.length === 1 ? 'owes' : 'owe'} ${formatQty(owedUnits)} unit${owedUnits === 1 ? '' : 's'} to reorder`
                      : allOk
                        ? 'All healthy — nothing to reorder'
                        : 'Nothing to reorder — every shelf sits at or above its level'}
                  </p>
                  <p className="text-[11px] leading-tight text-muted-foreground">
                    The press asks the purchase order desk for the positive gaps only.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="sup-shelf-reorder"
                  disabled={!owed}
                  onClick={onReorder}
                  title={owed
                    ? `Fold the owed rows into the purchase order desk — the create form opens with the rows pre-picked${owedMaker ? ` for ${owedMaker}` : ''}`
                    : 'Nothing to reorder yet — the order carries only the shelves under their levels with units to ask'}
                  aria-label={owed
                    ? `Reorder this shelf (${owedRows.length} product${owedRows.length === 1 ? '' : 's'}, ${formatQty(owedUnits)} units owed) into a purchase order`
                    : 'Nothing to reorder'}
                  className="h-8 shrink-0 gap-1.5 rounded-md border-amber-300 px-3 text-xs font-medium transition-colors hover:bg-amber-100 hover:text-amber-900 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  Reorder this shelf
                </Button>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
