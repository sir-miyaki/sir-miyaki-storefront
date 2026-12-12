// Sir Miyaki — signed-in account dashboard, route /account.
// Verbatim port of AccountDashboard from designs/components/account.jsx: a
// PageHead (kicker "Account" + name + "email · Member since …") and tabbed
// content — Orders, Addresses, Returns, Details. The prototype hardcodes mock
// orders/addresses; here the data is bound to the live Customer from
// GET /api/account (orders[] + addresses[]) so the dashboard reflects the seam.
//
// Responsive (README §Account/Auth): the 200px sidebar becomes a horizontal tab
// strip above the content on phone/tablet, full sidebar at 720px.
"use client";

import { useState } from "react";
import { SMButton, Kicker, Tag, Price } from "@/components/ui";
import { SMField } from "./SMField";
import type { SMCustomer } from "@/lib/account-client";

type Tab = "orders" | "addresses" | "returns" | "details";

const TABS: [Tab, string][] = [
  ["orders", "Orders"],
  ["addresses", "Addresses"],
  ["returns", "Returns"],
  ["details", "Details"],
];

export interface AccountDashboardProps {
  customer: SMCustomer;
  onSignOut: () => void;
  onShop?: () => void;
}

/** Format an ISO timestamp the way the prototype shows order dates ("02 Jun 2026"). */
function formatOrderDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
}

/** "Shipped" reads positive (voltage/live); everything else is neutral/soft. */
function statusTone(status: string): "live" | "soft" {
  return status.toLowerCase() === "shipped" ? "live" : "soft";
}

export function AccountDashboard({ customer, onSignOut, onShop }: AccountDashboardProps) {
  const [tab, setTab] = useState<Tab>("orders");

  const orders = customer.orders;
  const addresses = customer.addresses;

  return (
    <main>
      {/* PageHead (ported from account.jsx) */}
      <section style={{ padding: "48px var(--gutter) 0" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Kicker style={{ display: "block", marginBottom: 14 }}>Account</Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(40px, 6vw, 64px)",
              color: "var(--fg-heading)",
              margin: 0,
              lineHeight: 0.95,
            }}
          >
            {customer.name}
          </h1>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 15,
              color: "var(--fg-body)",
              lineHeight: 1.6,
              margin: "18px 0 0",
              maxWidth: 520,
            }}
          >
            {customer.email} · Member since {customer.memberSince}
          </p>
        </div>
      </section>

      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div className="sm-account-layout">
          {/* Sidebar → horizontal tab strip on mobile */}
          <aside className="sm-account-nav">
            {TABS.map(([k, l]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                aria-pressed={tab === k}
                className="sm-account-tab"
                style={{
                  textAlign: "left",
                  minHeight: 44,
                  padding: "10px 14px",
                  borderRadius: "var(--radius-sm)",
                  border: 0,
                  cursor: "pointer",
                  background: tab === k ? "var(--bg-raised)" : "transparent",
                  color: tab === k ? "var(--fg-heading)" : "var(--fg-muted)",
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  fontWeight: tab === k ? 700 : 500,
                }}
              >
                {l}
              </button>
            ))}
            <button
              onClick={onSignOut}
              className="sm-account-signout"
              style={{
                textAlign: "left",
                minHeight: 44,
                padding: "10px 14px",
                marginTop: 8,
                border: 0,
                background: "transparent",
                color: "var(--fg-muted)",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              Sign out
            </button>
          </aside>

          <div>
            {tab === "orders" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {orders.length === 0 ? (
                  <div style={{ padding: "48px 0", textAlign: "center" }}>
                    <Kicker style={{ display: "block", marginBottom: 12 }}>No orders yet</Kicker>
                    <p
                      style={{
                        color: "var(--fg-muted)",
                        fontSize: 13,
                        marginBottom: 20,
                      }}
                    >
                      When you place an order it&apos;ll show up here.
                    </p>
                    <SMButton variant="outline" onClick={onShop}>
                      Shop the collection
                    </SMButton>
                  </div>
                ) : (
                  orders.map((o) => {
                    const itemCount = o.items.reduce((s, i) => s + i.qty, 0);
                    return (
                      <div
                        key={o.id}
                        className="sm-order-row"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 18,
                          padding: "18px 20px",
                          border: "1px solid var(--border-default)",
                          borderRadius: "var(--radius-md)",
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontFamily: "var(--font-mono)",
                              fontSize: 13,
                              color: "var(--fg-heading)",
                              fontWeight: 500,
                            }}
                          >
                            {o.id}
                          </div>
                          <Kicker style={{ fontSize: 10 }}>
                            {formatOrderDate(o.createdAt)} · {itemCount} item
                            {itemCount > 1 ? "s" : ""}
                          </Kicker>
                        </div>
                        <Tag tone={statusTone(o.status)}>{o.status}</Tag>
                        <Price amount={o.total} size={14} />
                        <SMButton variant="ghost" size="sm" iconAfter="arrow_forward">
                          View
                        </SMButton>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {tab === "addresses" && (
              <div className="sm-address-grid">
                {addresses.length === 0 ? (
                  <div style={{ padding: "48px 0", textAlign: "center", gridColumn: "1 / -1" }}>
                    <Kicker style={{ display: "block", marginBottom: 12 }}>No saved addresses</Kicker>
                    <p style={{ color: "var(--fg-muted)", fontSize: 13 }}>
                      Add an address at checkout and it&apos;ll be saved here.
                    </p>
                  </div>
                ) : (
                  addresses.map((a) => (
                    <div
                      key={a.id}
                      style={{
                        padding: "18px 20px",
                        border: "1px solid var(--border-default)",
                        borderRadius: "var(--radius-md)",
                      }}
                    >
                      <Tag tone="soft">{a.label}</Tag>
                      <p
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize: 14,
                          color: "var(--fg-body)",
                          lineHeight: 1.6,
                          margin: "12px 0 0",
                        }}
                      >
                        {a.line1}
                        <br />
                        {a.cityLine}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "returns" && (
              <div style={{ padding: "48px 0", textAlign: "center" }}>
                <Kicker style={{ display: "block", marginBottom: 12 }}>No active returns</Kicker>
                <p
                  style={{
                    color: "var(--fg-muted)",
                    fontSize: 13,
                    marginBottom: 20,
                  }}
                >
                  14-day returns on unworn pieces. Drops are final sale.
                </p>
                <SMButton variant="outline" onClick={onShop}>
                  Start a return
                </SMButton>
              </div>
            )}

            {tab === "details" && (
              <div style={{ maxWidth: 380, display: "flex", flexDirection: "column", gap: 16 }}>
                <SMField label="Name" value={customer.name} onChange={() => {}} />
                <SMField label="Email" value={customer.email} onChange={() => {}} />
                <SMField
                  label="Phone"
                  value={customer.orders[0]?.contact.phone || ""}
                  onChange={() => {}}
                />
                <SMButton variant="solid">Save changes</SMButton>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Mobile-first responsive layer — base ~360px stacks tabs above content. */}
      <style>{`
        .sm-account-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 28px;
        }
        .sm-account-nav {
          display: flex;
          flex-direction: row;
          flex-wrap: wrap;
          gap: 4px;
          align-self: start;
          border-bottom: 1px solid var(--border-default);
          padding-bottom: 12px;
        }
        .sm-account-signout {
          margin-top: 0 !important;
          margin-left: auto;
        }
        .sm-address-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 14px;
        }
        .sm-order-row {
          flex-wrap: wrap;
        }
        @media (min-width: 460px) {
          .sm-address-grid {
            grid-template-columns: 1fr 1fr;
          }
          .sm-order-row {
            flex-wrap: nowrap;
          }
        }
        @media (min-width: 720px) {
          .sm-account-layout {
            grid-template-columns: 200px 1fr;
            gap: 40px;
          }
          .sm-account-nav {
            flex-direction: column;
            flex-wrap: nowrap;
            gap: 2px;
            border-bottom: 0;
            padding-bottom: 0;
          }
          .sm-account-signout {
            margin-top: 8px !important;
            margin-left: 0;
          }
        }
      `}</style>
    </main>
  );
}

export default AccountDashboard;
