
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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

type Payment = {
  id: string;
  sale_id: string;
  amount: number;
  payment_method: string | null;
  reference: string | null;
  status: string;
  verified_at?: string | null;
  created_at: string;
};

type DashboardData = {
  manager: {
    id: string;
    fullName: string;
    username: string;
  };
  customers: Customer[];
  sales: Sale[];
  payments: Payment[];
};

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);

const inputClass =
  "mt-2 w-full rounded-xl border border-white/10 bg-[#101d35] px-4 py-3 text-white outline-none focus:border-[#d6b15e]";

const buttonClass =
  "rounded-xl bg-[#d6b15e] px-5 py-3 font-semibold text-[#101a2d] transition hover:bg-[#e8c879] disabled:cursor-not-allowed disabled:opacity-50";

export default function ManagerDashboard({
  managerName,
}: {
  managerName: string;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/manager/sales", {
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not load dashboard");
      }

      setData(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const verifiedRevenue = useMemo(() => {
    if (!data) return 0;
    return data.payments
      .filter((payment) => payment.status === "Verified")
      .reduce((sum, payment) => sum + Number(payment.amount), 0);
  }, [data]);

  const outstanding = useMemo(() => {
    if (!data) return 0;

    return data.sales
      .filter((sale) => sale.status === "Recorded")
      .reduce((total, sale) => {
        const verified = data.payments
          .filter(
            (payment) =>
              payment.sale_id === sale.id &&
              payment.status === "Verified"
          )
          .reduce((sum, payment) => sum + Number(payment.amount), 0);

        return total + Math.max(0, Number(sale.subtotal) - verified);
      }, 0);
  }, [data]);

  const pendingPayments = useMemo(() => {
    if (!data) return [];
    return data.payments.filter(
      (payment) => payment.status === "Pending"
    );
  }, [data]);

  const pendingAmount = pendingPayments.reduce(
    (sum, payment) => sum + Number(payment.amount),
    0
  );

  const getCustomerName = (customerId: string | null) => {
    if (!customerId || !data) return "Walk-in Customer";
    return (
      data.customers.find((customer) => customer.id === customerId)
        ?.full_name || "Customer"
    );
  };

  const getSaleNumber = (saleId: string) => {
    return data?.sales.find((sale) => sale.id === saleId)?.sale_no ?? "—";
  };

  async function submitAction(payload: Record<string, unknown>) {
    setSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/manager/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Request failed");
      }

      setMessage("Successfully saved!");
      await loadData();
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong"
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function addCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const success = await submitAction({
      action: "customer",
      fullName: customerName,
      phone: customerPhone,
      address: customerAddress,
      notes: customerNotes,
    });

    if (success) {
      setCustomerName("");
      setCustomerPhone("");
      setCustomerAddress("");
      setCustomerNotes("");
    }
  }

  async function addSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const success = await submitAction({
      action: "sale",
      customerId: saleCustomer || null,
      quantity: Number(saleQuantity),
      unitPrice: Number(salePrice),
    });

    if (success) {
      setSaleCustomer("");
      setSaleQuantity("1");
      setSalePrice("299");
    }
  }

  async function addPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const success = await submitAction({
      action: "payment",
      saleId: paymentSale,
      amount: Number(paymentAmount),
      paymentMethod,
      reference: paymentReference,
    });

    if (success) {
      setPaymentSale("");
      setPaymentAmount("");
      setPaymentReference("");
    }
  }

  async function logout() {
    try {
      await fetch("/api/manager/logout", { method: "POST" });
    } finally {
      window.location.assign("/manager/login");
    }
  }

  const tabs = [
    ["overview", "Dashboard"],
    ["customers", "My Customers"],
    ["sales", "My Sales"],
    ["payments", "My Payments"],
  ];

  if (loading && !data) {
    return (
      <main className="min-h-screen bg-[#0b1425] p-8 text-white">
        <p>Loading your dashboard...</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-screen bg-[#0b1425] p-8 text-white">
        <h1 className="text-2xl font-bold">TapSmart Manager</h1>
        <p className="mt-4 text-red-300">{error || "Dashboard unavailable"}</p>
        <button className={`${buttonClass} mt-5`} onClick={loadData}>
          Try Again
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b1425] text-white">
      <header className="border-b border-white/10 bg-[#101d35]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5">
          <div>
            <h1 className="text-2xl font-bold tracking-wide">
              TapSmart <span className="text-[#d6b15e]">Manager</span>
            </h1>
            <p className="mt-1 text-sm text-white/60">
              Welcome, {managerName || data.manager.fullName}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={loadData}
              className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/10"
            >
              Refresh
            </button>
            <button
              onClick={logout}
              className="rounded-xl border border-red-400/40 px-4 py-2 text-sm text-red-300 hover:bg-red-400/10"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-7">
        <nav className="mb-7 flex flex-wrap gap-2">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setActiveTab(id);
                setMessage("");
                setError("");
              }}
              className={`rounded-xl px-4 py-3 text-sm font-semibold ${
                activeTab === id
                  ? "bg-[#d6b15e] text-[#101a2d]"
                  : "border border-white/10 bg-[#101d35] text-white/75 hover:bg-white/10"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {message && (
          <div className="mb-5 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
            {message}
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {error}
          </div>
        )}

        {activeTab === "overview" && (
          <>
            <h2 className="mb-5 text-xl font-bold">Dashboard Overview</h2>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["My Sales", data.sales.length.toString()],
                ["Verified Revenue", money(verifiedRevenue)],
                ["Outstanding", money(outstanding)],
                ["Pending Payments", pendingPayments.length.toString()],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-white/10 bg-[#101d35] p-5"
                >
                  <p className="text-sm text-white/55">{label}</p>
                  <p className="mt-3 text-2xl font-bold text-[#e2bd68]">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#101d35] p-5">
                <p className="text-sm text-white/55">My Customers</p>
                <p className="mt-2 text-3xl font-bold">
                  {data.customers.length}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#101d35] p-5">
                <p className="text-sm text-white/55">Pending Payment Amount</p>
                <p className="mt-2 text-3xl font-bold text-[#e2bd68]">
                  {money(pendingAmount)}
                </p>
              </div>
            </div>

            <section className="mt-7 rounded-2xl border border-white/10 bg-[#101d35] p-5">
              <h3 className="mb-4 text-lg font-bold">Recent Sales</h3>
              {data.sales.length === 0 ? (
                <p className="text-white/50">No sales recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="text-white/50">
                      <tr>
                        <th className="py-3">Sale No.</th>
                        <th>Customer</th>
                        <th>Quantity</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sales.slice(0, 5).map((sale) => (
                        <tr key={sale.id} className="border-t border-white/10">
                          <td className="py-3">#{sale.sale_no}</td>
                          <td>{getCustomerName(sale.customer_id)}</td>
                          <td>{sale.quantity}</td>
                          <td>{money(Number(sale.subtotal))}</td>
                          <td>{sale.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "customers" && (
          <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
            <form
              onSubmit={addCustomer}
              className="rounded-2xl border border-white/10 bg-[#101d35] p-5"
            >
              <h2 className="mb-4 text-xl font-bold">Add Customer</h2>

              <label className="text-sm text-white/70">Customer Name</label>
              <input
                className={inputClass}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                minLength={2}
                maxLength={100}
                placeholder="Full name"
              />

              <label className="mt-4 block text-sm text-white/70">Phone Number</label>
              <input
                className={inputClass}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                required
                minLength={7}
                maxLength={20}
                placeholder="Phone number"
              />

              <label className="mt-4 block text-sm text-white/70">Address</label>
              <input
                className={inputClass}
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Optional address"
              />

              <label className="mt-4 block text-sm text-white/70">Notes</label>
              <textarea
                className={inputClass}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                placeholder="Optional notes"
                rows={3}
              />

              <button disabled={saving} className={`${buttonClass} mt-5 w-full`}>
                {saving ? "Saving..." : "Save Customer"}
              </button>
            </form>

            <section className="rounded-2xl border border-white/10 bg-[#101d35] p-5">
              <h2 className="mb-4 text-xl font-bold">My Customers</h2>
              {data.customers.length === 0 ? (
                <p className="text-white/50">No customers added yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.customers.map((customer) => (
                    <div
                      key={customer.id}
                      className="rounded-xl border border-white/10 p-4"
                    >
                      <p className="font-semibold">{customer.full_name}</p>
                      <p className="mt-1 text-sm text-white/60">
                        {customer.phone}
                      </p>
                      {customer.address && (
                        <p className="mt-1 text-sm text-white/50">
                          {customer.address}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "sales" && (
          <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
            <form
              onSubmit={addSale}
              className="rounded-2xl border border-white/10 bg-[#101d35] p-5"
            >
              <h2 className="mb-4 text-xl font-bold">Record Sale</h2>

              <label className="text-sm text-white/70">Customer</label>
              <select
                className={inputClass}
                value={saleCustomer}
                onChange={(e) => setSaleCustomer(e.target.value)}
              >
                <option value="">Walk-in Customer</option>
                {data.customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.full_name} - {customer.phone}
                  </option>
                ))}
              </select>

              <label className="mt-4 block text-sm text-white/70">Quantity</label>
              <input
                className={inputClass}
                type="number"
                min="1"
                max="100000"
                step="1"
                required
                value={saleQuantity}
                onChange={(e) => setSaleQuantity(e.target.value)}
              />

              <label className="mt-4 block text-sm text-white/70">Price Per Card (₹)</label>
              <input
                className={inputClass}
                type="number"
                min="0"
                max="10000000"
                step="0.01"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
              />

              <div className="mt-4 rounded-xl bg-[#0b1425] p-4">
                <p className="text-sm text-white/55">Sale Total</p>
                <p className="mt-1 text-2xl font-bold text-[#e2bd68]">
                  {money(
                    Math.max(0, Number(saleQuantity) || 0) *
                    Math.max(0, Number(salePrice) || 0)
                  )}
                </p>
              </div>

              <button disabled={saving} className={`${buttonClass} mt-5 w-full`}>
                {saving ? "Saving..." : "Record Sale"}
              </button>
              <p className="mt-3 text-xs text-white/45">
                Stock is deducted automatically when the sale is recorded.
              </p>
            </form>

            <section className="rounded-2xl border border-white/10 bg-[#101d35] p-5">
              <h2 className="mb-4 text-xl font-bold">My Sales History</h2>
              {data.sales.length === 0 ? (
                <p className="text-white/50">No sales recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead className="text-white/50">
                      <tr>
                        <th className="py-3">Sale No.</th>
                        <th>Customer</th>
                        <th>Qty</th>
                        <th>Total</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sales.map((sale) => (
                        <tr key={sale.id} className="border-t border-white/10">
                          <td className="py-3">#{sale.sale_no}</td>
                          <td>{getCustomerName(sale.customer_id)}</td>
                          <td>{sale.quantity}</td>
                          <td>{money(Number(sale.subtotal))}</td>
                          <td>{new Date(sale.created_at).toLocaleDateString("en-IN")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "payments" && (
          <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
            <form
              onSubmit={addPayment}
              className="rounded-2xl border border-white/10 bg-[#101d35] p-5"
            >
              <h2 className="mb-4 text-xl font-bold">Add Payment Entry</h2>

              <label className="text-sm text-white/70">Select Your Sale</label>
              <select
                className={inputClass}
                value={paymentSale}
                onChange={(e) => setPaymentSale(e.target.value)}
                required
              >
                <option value="">Choose sale</option>
                {data.sales
                  .filter((sale) => sale.status === "Recorded")
                  .map((sale) => (
                    <option key={sale.id} value={sale.id}>
                      #{sale.sale_no} - {getCustomerName(sale.customer_id)} - {money(Number(sale.subtotal))}
                    </option>
                  ))}
              </select>

              <label className="mt-4 block text-sm text-white/70">Amount Received (₹)</label>
              <input
                className={inputClass}
                type="number"
                min="0.01"
                max="100000000"
                step="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                required
              />

              <label className="mt-4 block text-sm text-white/70">Payment Method</label>
              <select
                className={inputClass}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option>UPI</option>
                <option>Cash</option>
                <option>Bank Transfer</option>
                <option>Other</option>
              </select>

              <label className="mt-4 block text-sm text-white/70">Reference / Note</label>
              <input
                className={inputClass}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Optional transaction reference"
              />

              <button disabled={saving} className={`${buttonClass} mt-5 w-full`}>
                {saving ? "Saving..." : "Submit Payment"}
              </button>

              <p className="mt-3 text-xs text-white/45">
                Payment entries remain Pending until the Master Admin verifies them.
              </p>
            </form>

            <section className="rounded-2xl border border-white/10 bg-[#101d35] p-5">
              <h2 className="mb-4 text-xl font-bold">My Payment History</h2>
              {data.payments.length === 0 ? (
                <p className="text-white/50">No payment entries yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4"
                    >
                      <div>
                        <p className="font-semibold">
                          {money(Number(payment.amount))}
                        </p>
                        <p className="mt-1 text-xs text-white/50">
                          Sale #{getSaleNumber(payment.sale_id)} · {payment.payment_method || "Method not specified"}
                        </p>
                        <p className="mt-1 text-xs text-white/40">
                          {new Date(payment.created_at).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payment.status === "Verified"
                            ? "bg-green-500/15 text-green-300"
                            : payment.status === "Rejected"
                            ? "bg-red-500/15 text-red-300"
                            : "bg-yellow-500/15 text-yellow-300"
                        }`}
                      >
                        {payment.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        <footer className="mt-10 border-t border-white/10 py-5 text-center text-xs text-white/35">
          TapSmart Manager Portal · Payment verification is controlled by Master Admin
        </footer>
      </div>
    </main>
  );
}
