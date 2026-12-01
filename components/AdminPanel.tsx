
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Settings } from "@/lib/settings";
import type { Tier } from "@/lib/pricing";
import { inr } from "@/lib/pricing";

const STATUSES = ["Pending", "Payment Verified", "Processing", "Shipped", "Delivered", "Cancelled"];

type Order = any;
type InventoryBatch = {
  id: string;
  batch_code: string;
  quantity_produced: number;
  remaining_quantity: number;
  unit_cost: number;
  created_at: string;
};
type Customer = {
  id: string;
  full_name: string;
  phone: string;
  address: string | null;
  notes: string | null;
  created_at: string;
};
type Sale = {
  id: string;
  sale_no: number;
  customer_id: string | null;
  quantity: number;
  unit_price: number;
  subtotal: number;
  cost_of_goods: number;
  status: string;
  created_at: string;
};
type SalePayment = {
  id: string;
  sale_id: string;
  amount: number;
  payment_method: string | null;
  reference: string | null;
  status: string;
  verified_at?: string | null;
  created_at: string;
};
type Manager = {
  id: string;
  full_name: string;
  username: string;
  is_active: boolean;
  created_at: string;
};

export default function AdminPanel({
  orders,
  settings,
  dbReady,
}: {
  orders: Order[];
  settings: Settings;
  dbReady: boolean;
}) {
  const router = useRouter();

  const [tab, setTab] = useState<
    "orders" | "sales" | "managers" | "inventory" | "settings"
  >("orders");

  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [tiers, setTiers] = useState<Tier[]>(settings.tiers);

  const [s, setS] = useState({
    delivery: settings.delivery_charge === null ? "" : String(settings.delivery_charge),
    upi: settings.upi_id,
    wa: settings.whatsapp_number,
    ig: settings.instagram_url,
  });

  const [inventory, setInventory] = useState<InventoryBatch[]>([]);
  const [inventoryStock, setInventoryStock] = useState(0);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [batchCode, setBatchCode] = useState("");
  const [productionQty, setProductionQty] = useState("10");
  const [productionCost, setProductionCost] = useState("");
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustType, setAdjustType] = useState("adjustment");

  const [managers, setManagers] = useState<Manager[]>([]);
  const [managerLoading, setManagerLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});

  // Sales and customers
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [salePayments, setSalePayments] = useState<SalePayment[]>([]);
  const [salesLoading, setSalesLoading] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");

  const [saleCustomer, setSaleCustomer] = useState("");
  const [saleQuantity, setSaleQuantity] = useState("1");
  const [salePrice, setSalePrice] = useState("299");

  const [paymentSale, setPaymentSale] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [paymentReference, setPaymentReference] = useState("");

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? orders.filter((o) =>
          [o.order_no, o.name, o.phone, o.city, o.utr, o.status]
            .join(" ")
            .toLowerCase()
            .includes(t)
        )
      : orders;
  }, [orders, q]);

  async function loadManagers() {
    setManagerLoading(true);
    try {
      const r = await fetch("/api/admin/managers", { cache: "no-store" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not load managers.");
      setManagers(data.managers || []);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not load managers.");
    } finally {
      setManagerLoading(false);
    }
  }

  async function loadInventory() {
    setInventoryLoading(true);
    try {
      const r = await fetch("/api/admin/inventory", { cache: "no-store" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not load inventory.");
      setInventory(data.batches || []);
      setInventoryStock(Number(data.totalStock || 0));
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not load inventory.");
    } finally {
      setInventoryLoading(false);
    }
  }

  async function loadSales() {
    setSalesLoading(true);
    try {
      const r = await fetch("/api/admin/sales", { cache: "no-store" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not load sales.");

      setCustomers(data.customers || []);
      setSales(data.sales || []);
      setSalePayments(data.payments || []);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not load sales.");
    } finally {
      setSalesLoading(false);
    }
  }

  useEffect(() => {
    if (tab === "managers") loadManagers();
    if (tab === "inventory") loadInventory();
    if (tab === "sales") loadSales();
  }, [tab]);

  async function createManager(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    try {
      const r = await fetch("/api/admin/managers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, username, password }),
      });
      const data = await r.json();

      if (!r.ok) {
        setMsg(data.error || "Could not create manager.");
        return;
      }

      setFullName("");
      setUsername("");
      setPassword("");
      setMsg("Manager created successfully.");
      await loadManagers();
    } catch {
      setMsg("Network error while creating manager.");
    }
  }

  async function updateManager(id: string, body: object) {
    setMsg("");

    try {
      const r = await fetch(`/api/admin/managers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();

      if (!r.ok) {
        setMsg(data.error || "Manager update failed.");
        return;
      }

      setMsg("Manager updated successfully.");
      await loadManagers();
    } catch {
      setMsg("Network error while updating manager.");
    }
  }

  async function saveInventory(e: React.FormEvent, payload: Record<string, unknown>) {
    e.preventDefault();
    setMsg("");
    try {
      const r = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Inventory update failed.");
      setMsg("Inventory updated successfully.");
      await loadInventory();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Inventory update failed.");
    }
  }

  async function patch(id: string, body: object) {
    const r = await fetch(`/api/admin/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    setMsg(r.ok ? "Order updated." : data.error || "Update failed.");
    if (r.ok) router.refresh();
  }

  async function createCustomer(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    try {
      const r = await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "customer",
          fullName: customerName,
          phone: customerPhone,
          address: customerAddress,
          notes: customerNotes,
        }),
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not create customer.");

      setCustomerName("");
      setCustomerPhone("");
      setCustomerAddress("");
      setCustomerNotes("");
      setMsg("Customer added successfully.");
      await loadSales();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Customer creation failed.");
    }
  }

  async function createSale(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    const quantity = Number(saleQuantity);
    const unitPrice = Number(salePrice);

    if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      setMsg("Enter a valid quantity and price.");
      return;
    }

    try {
      const r = await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sale",
          customerId: saleCustomer || null,
          quantity,
          unitPrice,
        }),
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not record sale.");

      setSaleCustomer("");
      setSaleQuantity("1");
      setMsg("Sale recorded and stock deduction processed.");
      await loadSales();
      await loadInventory();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Sale recording failed.");
    }
  }

  async function createPayment(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    const amount = Number(paymentAmount);
    if (!paymentSale || !Number.isFinite(amount) || amount <= 0) {
      setMsg("Select a sale and enter a valid payment amount.");
      return;
    }

    try {
      const r = await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "payment",
          saleId: paymentSale,
          amount,
          paymentMethod,
          reference: paymentReference,
        }),
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not record payment.");

      setPaymentAmount("");
      setPaymentReference("");
      setMsg("Payment added as Pending. Verify it after checking the payment.");
      await loadSales();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Payment entry failed.");
    }
  }


                 



  async function updatePayment(paymentId: string, status: "Verified" | "Rejected") {
    setMsg("");

    try {
      const r = await fetch("/api/admin/sales", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, status }),
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Payment update failed.");

      setMsg(`Payment ${status.toLowerCase()} successfully.`);
      await loadSales();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Payment update failed.");
    }
  }


  async function deleteSale(sale: Sale) {
    if (![1, 2, 5].includes(Number(sale.sale_no))) {
      setMsg("This sale is protected from deletion.");
      return;
    }

    const customer = customerForSale(sale);
    const confirmed = window.confirm(
      `Delete Sale #${sale.sale_no}?\nCustomer: ${customer?.full_name || "No customer"}\nAmount: ${inr(Number(sale.subtotal))}\n\nThis action cannot be undone.`
    );

    if (!confirmed) return;

    setMsg("Deleting sale...");

    try {
      const r = await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          saleId: sale.id,
        }),
      });

      const data = await r.json();

      if (!r.ok) {
        throw new Error(data.error || "Could not delete sale.");
      }

      setMsg(
        `Sale #${sale.sale_no} deleted. Restored stock: ${data.result?.restored_quantity ?? 0}`
      );

      await Promise.all([loadSales(), loadInventory()]);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Sale deletion failed.");
    }
  }


  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");

    const r = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tiers,
        delivery_charge: s.delivery === "" ? null : Number(s.delivery),
        upi_id: s.upi,
        whatsapp_number: s.wa,
        instagram_url: s.ig,
      }),
    });

    const data = await r.json();
    setMsg(r.ok ? "Settings saved." : data.error || "Save failed.");
    if (r.ok) router.refresh();
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    location.href = "/admin/login";
  }

  const setTier = (i: number, k: keyof Tier, v: string) =>
    setTiers((t) => t.map((x, j) => (j === i ? { ...x, [k]: Number(v) || 0 } : x)));

  function customerForSale(sale: Sale) {
    return customers.find((customer) => customer.id === sale.customer_id);
  }

  function paidForSale(saleId: string) {
    return salePayments
      .filter((payment) => payment.sale_id === saleId && payment.status === "Verified")
      .reduce((total, payment) => total + Number(payment.amount), 0);
  }

  const totalVerifiedRevenue = salePayments
    .filter((payment) => payment.status === "Verified")
    .reduce((total, payment) => total + Number(payment.amount), 0);

  const totalOutstanding = sales
    .filter((sale) => sale.status === "Recorded")
    .reduce((total, sale) => total + Math.max(0, Number(sale.subtotal) - paidForSale(sale.id)), 0);

  const pendingPayments = salePayments.filter((payment) => payment.status === "Pending").length;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">TapSmart admin</h1>

        <div className="flex flex-wrap gap-2">
          {(["orders", "sales", "managers", "inventory", "settings"] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setMsg("");
              }}
              className={`rounded-full px-5 py-2 ${
                tab === t ? "bg-gold-400 font-semibold text-navy-950" : "border border-navy-700"
              }`}
            >
              {t === "orders"
                ? "Orders"
                : t === "sales"
                  ? "Sales & Customers"
                  : t === "managers"
                    ? "Sales Managers"
                    : t === "inventory"
                      ? "Inventory"
                      : "Settings"}
            </button>
          ))}

          <button onClick={logout} className="rounded-full border border-navy-700 px-5 py-2">
            Sign out
          </button>
        </div>
      </div>

      {!dbReady && (
        <p className="mt-4 rounded-2xl border border-[#f08a7e]/50 p-3 text-[#f3a79e]">
          Database is not connected. Add the Supabase keys to your environment variables.
        </p>
      )}

      {msg && (
        <p className="mt-4 rounded-2xl border border-gold-400/40 p-3 text-gold-300" role="status">
          {msg}
        </p>
      )}

      {tab === "orders" ? (
        <section className="mt-6">
          <input
            aria-label="Search orders"
            placeholder="Search by order no, name, phone, city, UTR or status"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="field"
          />
          <p className="mt-2 text-sm text-ivory/60">{shown.length} order(s)</p>

          <ul className="mt-4 space-y-3">
            {shown.map((o) => (
              <li key={o.id} className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
                <button
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  onClick={() => setOpen(open === o.id ? null : o.id)}
                  aria-expanded={open === o.id}
                >
                  <span>
                    <b>#{o.order_no}</b> {o.name} - {o.quantity} cards -{" "}
                    <span className="text-gold-300">{inr(o.total)}</span>
                  </span>
                  <span className="text-sm">
                    {o.status}{o.payment_verified ? " - paid" : " - payment unverified"}
                  </span>
                </button>

                {open === o.id && (
                  <div className="mt-4 grid gap-4 border-t border-navy-700 pt-4 md:grid-cols-2">
                    <div className="space-y-1 text-sm text-ivory/85">
                      <p>Phone: {o.phone}</p>
                      <p>Address: {o.address}, {o.city}, {o.state} - {o.pin}</p>
                      <p>Instagram: {o.instagram || "-"}</p>
                      <p>Notes: {o.notes || "-"}</p>
                      <p>UTR: <b>{o.utr}</b></p>
                      <p>
                        {o.quantity} x {inr(o.unit_price)} = {inr(o.subtotal)} + delivery{" "}
                        {inr(o.delivery_charge)} = <b>{inr(o.total)}</b>
                      </p>
                      <p className="text-ivory/50">
                        Placed {new Date(o.created_at).toLocaleString("en-IN")}
                      </p>
                    </div>

                    <div className="space-y-3">
                      <label htmlFor={`st-${o.id}`}>Order status</label>
                      <select
                        id={`st-${o.id}`}
                        className="field"
                        value={o.status}
                        onChange={(e) => patch(o.id, { status: e.target.value })}
                      >
                        {STATUSES.map((st) => <option key={st}>{st}</option>)}
                      </select>

                      {!o.payment_verified ? (
                        <button
                          onClick={() => patch(o.id, { payment_verified: true })}
                          className="rounded-full bg-gold-400 px-5 py-2 font-semibold text-navy-950"
                        >
                          Mark payment verified
                        </button>
                      ) : (
                        <button
                          onClick={() => patch(o.id, { payment_verified: false, status: "Pending" })}
                          className="rounded-full border border-navy-700 px-5 py-2"
                        >
                          Undo verification
                        </button>
                      )}

                      <a
                        className="block text-sm underline"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={`https://wa.me/91${o.phone}`}
                      >
                        Message customer on WhatsApp
                      </a>
                    </div>
                  </div>
                )}
              </li>
            ))}
            {!shown.length && <li className="text-ivory/60">No orders yet.</li>}
          </ul>
        </section>
      ) : tab === "sales" ? (
        <section className="mt-6 space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
              <p className="text-sm text-ivory/60">Verified sales payments</p>
              <p className="mt-2 text-2xl font-bold text-gold-300">{inr(totalVerifiedRevenue)}</p>
            </div>
            <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
              <p className="text-sm text-ivory/60">Outstanding amount</p>
              <p className="mt-2 text-2xl font-bold">{inr(totalOutstanding)}</p>
            </div>
            <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
              <p className="text-sm text-ivory/60">Pending payments</p>
              <p className="mt-2 text-2xl font-bold text-gold-300">{pendingPayments}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Sales & Customers</h2>
            <button
              type="button"
              onClick={loadSales}
              className="rounded-full border border-navy-700 px-4 py-2"
            >
              Refresh data
            </button>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <form
              onSubmit={createCustomer}
              className="space-y-3 rounded-3xl border border-navy-700 bg-navy-900 p-5"
            >
              <h3 className="text-xl font-bold text-gold-300">Add customer</h3>
              <div>
                <label>Customer name</label>
                <input
                  className="field"
                  required
                  minLength={2}
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Full name"
                />
              </div>
              <div>
                <label>Phone number</label>
                <input
                  className="field"
                  required
                  minLength={7}
                  maxLength={20}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone number"
                />
              </div>
              <div>
                <label>Address (optional)</label>
                <input
                  className="field"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Customer address"
                />
              </div>
              <div>
                <label>Notes (optional)</label>
                <textarea
                  className="field"
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Additional details"
                />
              </div>
              <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
                Save customer
              </button>
            </form>

            <form
              onSubmit={createSale}
              className="space-y-3 rounded-3xl border border-navy-700 bg-navy-900 p-5"
            >
              <h3 className="text-xl font-bold text-gold-300">Record manual sale</h3>
              <div>
                <label>Customer (optional for walk-in sale)</label>
                <select
                  className="field"
                  value={saleCustomer}
                  onChange={(e) => setSaleCustomer(e.target.value)}
                >
                  <option value="">Walk-in / no customer selected</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.full_name} - {customer.phone}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Quantity (cards)</label>
                <input
                  className="field"
                  type="number"
                  min="1"
                  max="100000"
                  required
                  value={saleQuantity}
                  onChange={(e) => setSaleQuantity(e.target.value)}
                />
              </div>
              <div>
                <label>Price per card (INR)</label>
                <input
                  className="field"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                />
              </div>
              <div className="rounded-2xl border border-navy-700 p-3">
                <p className="text-sm text-ivory/60">Sale total</p>
                <p className="text-2xl font-bold text-gold-300">
                  {inr(Math.max(0, Number(saleQuantity) || 0) * Math.max(0, Number(salePrice) || 0))}
                </p>
              </div>
              <p className="text-xs text-ivory/60">
                Stock is deducted automatically when the sale is recorded. Check the quantity before saving.
              </p>
              <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
                Record sale
              </button>
            </form>
          </div>

          <form
            onSubmit={createPayment}
            className="space-y-4 rounded-3xl border border-navy-700 bg-navy-900 p-5"
          >
            <h3 className="text-xl font-bold text-gold-300">Add customer payment</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label>Select sale</label>
                <select
                  className="field"
                  required
                  value={paymentSale}
                  onChange={(e) => setPaymentSale(e.target.value)}
                >
                  <option value="">Choose sale</option>
                  {sales.filter((sale) => sale.status === "Recorded").map((sale) => {
                    const customer = customerForSale(sale);
                    const outstanding = Math.max(0, Number(sale.subtotal) - paidForSale(sale.id));
                    return (
                      <option key={sale.id} value={sale.id}>
                        #{sale.sale_no} - {customer?.full_name || "Walk-in"} - Due {inr(outstanding)}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label>Payment amount (INR)</label>
                <input
                  className="field"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                />
              </div>
              <div>
                <label>Payment method</label>
                <select
                  className="field"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label>Reference / UTR (optional)</label>
                <input
                  className="field"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="Transaction reference"
                />
              </div>
            </div>
            <p className="text-xs text-ivory/60">
              New payments remain Pending until the Master Admin verifies them.
            </p>
            <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
              Add payment
            </button>
          </form>

          <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
            <h3 className="mb-4 text-xl font-bold">Customer list ({customers.length})</h3>
            {salesLoading ? (
              <p className="text-ivory/60">Loading customers...</p>
            ) : customers.length === 0 ? (
              <p className="text-ivory/60">No customers added yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[500px] text-left text-sm">
                  <thead className="text-ivory/60">
                    <tr>
                      <th className="p-3">Name</th>
                      <th className="p-3">Phone</th>
                      <th className="p-3">Address</th>
                      <th className="p-3">Added</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((customer) => (
                      <tr key={customer.id} className="border-t border-navy-700">
                        <td className="p-3 font-semibold">{customer.full_name}</td>
                        <td className="p-3">{customer.phone}</td>
                        <td className="p-3">{customer.address || "-"}</td>
                        <td className="p-3">{new Date(customer.created_at).toLocaleDateString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
            <h3 className="mb-4 text-xl font-bold">Sales history</h3>
            {salesLoading ? (
              <p className="text-ivory/60">Loading sales...</p>
            ) : sales.length === 0 ? (
              <p className="text-ivory/60">No manual sales recorded yet.</p>
            ) : (
              <div className="space-y-4">
                {sales.map((sale) => {
                  const customer = customerForSale(sale);
                  const paid = paidForSale(sale.id);
                  const due = Math.max(0, Number(sale.subtotal) - paid);
                  const payments = salePayments.filter((payment) => payment.sale_id === sale.id);

                  return (
                    <div key={sale.id} className="rounded-2xl border border-navy-700 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-gold-300">Sale #{sale.sale_no}</p>
                          <p>{customer?.full_name || "Walk-in customer"}</p>
                          {customer?.phone && (
                            <p className="text-sm text-ivory/60">{customer.phone}</p>
                          )}
                          <p className="mt-1 text-xs text-ivory/50">
                            {new Date(sale.created_at).toLocaleString("en-IN")}
                          </p>
                        </div>
                        <span className="rounded-full border border-navy-700 px-3 py-1 text-sm">
                          {sale.status}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                        <div>
                          <p className="text-ivory/50">Quantity</p>
                          <p className="font-semibold">{sale.quantity} cards</p>
                        </div>
                        <div>
                          <p className="text-ivory/50">Sale total</p>
                          <p className="font-semibold">{inr(Number(sale.subtotal))}</p>
                        </div>
                        <div>
                          <p className="text-ivory/50">Verified paid</p>
                          <p className="font-semibold text-green-400">{inr(paid)}</p>
                        </div>
                        <div>
                          <p className="text-ivory/50">Outstanding</p>
                          <p className="font-semibold text-gold-300">{inr(due)}</p>
                        </div>
                      </div>

                      <p className="mt-3 text-xs text-ivory/50">
                        Recorded product cost: {inr(Number(sale.cost_of_goods))}
                      </p>

                      {[1, 2, 5].includes(Number(sale.sale_no)) && (
                        <div className="mt-4 flex justify-end border-t border-navy-700 pt-3">
                          <button
                            type="button"
                            onClick={() => deleteSale(sale)}
                            className="rounded-full border border-red-500/50 px-4 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/10"
                          >
                            Delete Sale
                          </button>
                        </div>
                      )}

                      {payments.length > 0 && (
                        <div className="mt-4 border-t border-navy-700 pt-3">
                          <p className="mb-2 text-sm font-semibold">Payments</p>
                          <div className="space-y-3">
                            {payments.map((payment) => (
                              <div
                                key={payment.id}
                                className="flex flex-wrap items-center justify-between gap-3 text-sm"
                              >
                                <div>
                                  <p>{inr(Number(payment.amount))} - {payment.payment_method || "Other"}</p>
                                  <p className="text-xs text-ivory/50">
                                    {payment.reference || "No reference"} · {payment.status}
                                  </p>
                                </div>

                                {payment.status === "Pending" && (
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => updatePayment(payment.id, "Verified")}
                                      className="rounded-full bg-gold-400 px-3 py-2 text-xs font-bold text-navy-950"
                                    >
                                      Verify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updatePayment(payment.id, "Rejected")}
                                      className="rounded-full border border-navy-700 px-3 py-2 text-xs"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : tab === "managers" ? (
        <section className="mt-6 space-y-6">
          <form
            onSubmit={createManager}
            className="space-y-4 rounded-3xl border border-navy-700 bg-navy-900 p-5"
          >
            <h2 className="text-xl font-semibold">Create Sales Manager</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="manager-name">Full name</label>
                <input
                  id="manager-name"
                  className="field"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  minLength={2}
                  maxLength={80}
                  required
                />
              </div>
              <div>
                <label htmlFor="manager-username">Username</label>
                <input
                  id="manager-username"
                  className="field"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  minLength={3}
                  maxLength={40}
                  pattern="[a-z0-9._-]+"
                  required
                />
              </div>
              <div>
                <label htmlFor="manager-password">Temporary password</label>
                <input
                  id="manager-password"
                  className="field"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  maxLength={128}
                  required
                />
              </div>
            </div>
            <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
              Create manager
            </button>
          </form>

          <div className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Manager accounts</h2>
              <button
                type="button"
                onClick={loadManagers}
                className="rounded-full border border-navy-700 px-4 py-2"
              >
                Refresh
              </button>
            </div>

            {managerLoading ? (
              <p className="mt-4 text-ivory/60">Loading managers...</p>
            ) : managers.length === 0 ? (
              <p className="mt-4 text-ivory/60">No managers created yet.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {managers.map((manager) => (
                  <li key={manager.id} className="rounded-2xl border border-navy-700 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold">{manager.full_name}</p>
                        <p className="text-sm text-ivory/60">@{manager.username}</p>
                        <p className="mt-1 text-xs text-ivory/50">
                          Created {new Date(manager.created_at).toLocaleDateString("en-IN")}
                        </p>
                        <p className={`mt-1 text-sm ${manager.is_active ? "text-green-400" : "text-[#f3a79e]"}`}>
                          {manager.is_active ? "Active" : "Inactive"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateManager(manager.id, { isActive: !manager.is_active })}
                        className="rounded-full border border-navy-700 px-4 py-2"
                      >
                        {manager.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <input
                        aria-label={`New password for ${manager.username}`}
                        className="field min-w-0 flex-1"
                        type="password"
                        placeholder="New password (8-128 characters)"
                        minLength={8}
                        maxLength={128}
                        value={resetPasswords[manager.id] || ""}
                        onChange={(e) =>
                          setResetPasswords((old) => ({ ...old, [manager.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        disabled={(resetPasswords[manager.id] || "").length < 8}
                        onClick={async () => {
                          const newPassword = resetPasswords[manager.id];
                          await updateManager(manager.id, { password: newPassword });
                          setResetPasswords((old) => ({ ...old, [manager.id]: "" }));
                        }}
                        className="rounded-full bg-gold-400 px-4 py-2 font-semibold text-navy-950 disabled:opacity-40"
                      >
                        Reset password
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : tab === "inventory" ? (
        <section className="mt-6 space-y-6">
          <div className="rounded-3xl border border-gold-400/40 bg-navy-900 p-6">
            <p className="text-sm text-ivory/60">Available ready stock</p>
            <p className="mt-2 text-4xl font-bold text-gold-300">{inventoryStock} cards</p>
            <button
              type="button"
              onClick={loadInventory}
              className="mt-3 rounded-full border border-navy-700 px-4 py-2 text-sm"
            >
              Refresh stock
            </button>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <form
              onSubmit={(e) => saveInventory(e, {
                action: "production",
                batchCode,
                quantity: productionQty,
                unitCost: productionCost,
              })}
              className="space-y-3 rounded-3xl border border-navy-700 bg-navy-900 p-5"
            >
              <h2 className="text-xl font-bold text-gold-300">Add production</h2>
              <div>
                <label>Batch code</label>
                <input
                  className="field"
                  required
                  minLength={3}
                  maxLength={60}
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  placeholder="e.g. BATCH-002"
                />
              </div>
              <div>
                <label>Quantity produced</label>
                <input
                  className="field"
                  type="number"
                  min="1"
                  required
                  value={productionQty}
                  onChange={(e) => setProductionQty(e.target.value)}
                />
              </div>
              <div>
                <label>Cost per card (INR, empty = default ₹234)</label>
                <input
                  className="field"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={productionCost}
                  onChange={(e) => setProductionCost(e.target.value)}
                  placeholder="234"
                />
              </div>
              <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
                Save production
              </button>
            </form>

            <form
              onSubmit={(e) => saveInventory(e, {
                action: "adjustment",
                quantityChange: adjustQty,
                note: adjustNote,
                movementType: adjustType,
              })}
              className="space-y-3 rounded-3xl border border-navy-700 bg-navy-900 p-5"
            >
              <h2 className="text-xl font-bold text-gold-300">Stock adjustment</h2>
              <div>
                <label>Quantity change (+ add / - remove)</label>
                <input
                  className="field"
                  type="number"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  placeholder="-2 or 5"
                />
              </div>
              <div>
                <label>Reason</label>
                <select
                  className="field"
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value)}
                >
                  <option value="adjustment">General adjustment</option>
                  <option value="damaged">Damaged stock (negative only)</option>
                </select>
              </div>
              <div>
                <label>Note</label>
                <input
                  className="field"
                  required
                  minLength={3}
                  maxLength={200}
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Reason for stock change"
                />
              </div>
              <button className="rounded-full bg-gold-400 px-6 py-3 font-bold text-navy-950">
                Save adjustment
              </button>
            </form>
          </div>

          <div className="overflow-x-auto rounded-3xl border border-navy-700 bg-navy-900 p-5">
            <h2 className="mb-4 text-xl font-bold">Production batches</h2>
            {inventoryLoading ? (
              <p>Loading inventory...</p>
            ) : inventory.length === 0 ? (
              <p className="text-ivory/60">No production batches found.</p>
            ) : (
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-ivory/60">
                  <tr>
                    <th className="p-3">Batch</th>
                    <th className="p-3">Produced</th>
                    <th className="p-3">Remaining</th>
                    <th className="p-3">Unit cost</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((batch) => (
                    <tr key={batch.id} className="border-t border-navy-700">
                      <td className="p-3">{batch.batch_code}</td>
                      <td className="p-3">{batch.quantity_produced}</td>
                      <td className="p-3">{batch.remaining_quantity}</td>
                      <td className="p-3">{inr(Number(batch.unit_cost))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : (
        <form onSubmit={save} className="mt-6 space-y-6">
          <fieldset className="rounded-3xl border border-navy-700 bg-navy-900 p-5">
            <legend className="px-2 font-semibold">Price per card</legend>
            {tiers.map((t, i) => (
              <div key={i} className="mt-3 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                <div>
                  <label>From</label>
                  <input
                    className="field"
                    inputMode="numeric"
                    value={t.min}
                    onChange={(e) => setTier(i, "min", e.target.value)}
                  />
                </div>
                <div>
                  <label>To</label>
                  <input
                    className="field"
                    inputMode="numeric"
                    value={t.max}
                    onChange={(e) => setTier(i, "max", e.target.value)}
                  />
                </div>
                <div>
                  <label>Price INR</label>
                  <input
                    className="field"
                    inputMode="numeric"
                    value={t.price}
                    onChange={(e) => setTier(i, "price", e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Remove band"
                  onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                  className="h-11 rounded-full border border-navy-700 px-3"
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setTiers([...tiers, { min: 1, max: 1, price: 1 }])}
              className="mt-4 rounded-full border border-gold-400 px-4 py-2 text-gold-300"
            >
              Add price band
            </button>
            <p className="mt-2 text-sm text-ivory/60">
              Quantities outside every band show Contact for Bulk Pricing.
            </p>
          </fieldset>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="dc">Delivery charge (INR, 0 = free, empty = not set)</label>
              <input
                id="dc"
                className="field"
                inputMode="numeric"
                value={s.delivery}
                onChange={(e) => setS({ ...s, delivery: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="upi">UPI ID</label>
              <input
                id="upi"
                className="field"
                placeholder="name@bank"
                value={s.upi}
                onChange={(e) => setS({ ...s, upi: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="wa">WhatsApp number (with country code)</label>
              <input
                id="wa"
                className="field"
                value={s.wa}
                onChange={(e) => setS({ ...s, wa: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="ig">Instagram link</label>
              <input
                id="ig"
                className="field"
                value={s.ig}
                onChange={(e) => setS({ ...s, ig: e.target.value })}
              />
            </div>
          </div>

          <button className="rounded-full bg-gold-400 px-8 py-3 font-bold text-navy-950">
            Save settings
          </button>
        </form>
      )}
    </main>
  );
}

