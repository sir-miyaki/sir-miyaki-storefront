// Build plan step 3: the Overview with figures, value by value against the
// approved drawings (TH-overview, -p, -7d, -12m, -table, -first, -down,
// -nosales, -allclear, -allkinds). Pure parts: the series, the tiles, the
// rows of "Needs you today", the axis and the curves.
import { describe, expect, it } from "vitest";
import {
  COMPUTER_BOX,
  PHONE_BOX,
  PHONE_EMPTY_BOX,
  attentionTile,
  change,
  chartLabel,
  curve,
  dayKey,
  drawChart,
  plainChart,
  drawSpark,
  firstMonth,
  headlineNote,
  needs,
  randShort,
  rangeOf,
  series,
  shiftDay,
  tiles,
  trialEndsSoon,
  viewOf,
  yStep,
  type DayTotal,
  type FigureInputs,
  type NeedFacts,
} from "@/lib/dashboard/figures";

// The drawings' curves, copied from their SVGs.
const DRAWN = {"d30": "M52.0,198.6 C63.6,209.1 75.3,230.0 86.9,230.0 C98.5,230.0 110.2,191.0 121.8,175.8 C133.4,160.6 145.1,138.7 156.7,138.7 C168.3,138.7 180.0,230.0 191.6,230.0 C203.2,230.0 214.9,206.7 226.5,188.6 C238.1,170.6 249.7,121.6 261.4,121.6 C273.0,121.6 284.6,157.7 296.3,175.8 C307.9,193.9 319.5,230.0 331.2,230.0 C342.8,230.0 354.4,216.7 366.1,204.3 C377.7,192.0 389.3,181.0 401.0,155.8 C412.6,130.6 424.2,53.1 435.9,53.1 C447.5,53.1 459.1,230.0 470.8,230.0 C482.4,230.0 494.0,181.5 505.7,175.8 C517.3,170.1 528.9,170.1 540.6,170.1 C552.2,170.1 563.8,230.0 575.4,230.0 C587.1,230.0 598.7,121.6 610.3,121.6 C622.0,121.6 633.6,188.6 645.2,188.6 C656.9,188.6 668.5,175.8 680.1,175.8 C691.8,175.8 703.4,230.0 715.0,230.0 C726.7,230.0 738.3,90.2 749.9,90.2 C761.6,90.2 773.2,132.5 784.8,155.8 C796.5,179.1 808.1,230.0 819.7,230.0 C831.4,230.0 843.0,205.3 854.6,175.8 C866.3,146.3 877.9,53.1 889.5,53.1 C901.1,53.1 912.8,140.6 924.4,170.1 C936.0,199.6 947.7,230.0 959.3,230.0 C970.9,230.0 982.6,197.2 994.2,178.6 C1005.8,160.1 1017.5,139.6 1029.1,118.7 C1040.7,97.8 1052.4,75.0 1064.0,53.1", "d30p": "M52.0,121.8 C54.9,127.9 57.7,140.0 60.6,140.0 C63.5,140.0 66.4,117.4 69.2,108.6 C72.1,99.8 75.0,87.1 77.9,87.1 C80.7,87.1 83.6,140.0 86.5,140.0 C89.4,140.0 92.2,126.5 95.1,116.0 C98.0,105.6 100.9,77.2 103.7,77.2 C106.6,77.2 109.5,98.1 112.3,108.6 C115.2,119.1 118.1,140.0 121.0,140.0 C123.8,140.0 126.7,132.3 129.6,125.1 C132.5,118.0 135.3,111.6 138.2,97.0 C141.1,82.4 144.0,37.5 146.8,37.5 C149.7,37.5 152.6,140.0 155.4,140.0 C158.3,140.0 161.2,111.9 164.1,108.6 C166.9,105.3 169.8,105.3 172.7,105.3 C175.6,105.3 178.4,140.0 181.3,140.0 C184.2,140.0 187.1,77.2 189.9,77.2 C192.8,77.2 195.7,116.0 198.6,116.0 C201.4,116.0 204.3,108.6 207.2,108.6 C210.0,108.6 212.9,140.0 215.8,140.0 C218.7,140.0 221.5,59.0 224.4,59.0 C227.3,59.0 230.2,83.5 233.0,97.0 C235.9,110.5 238.8,140.0 241.7,140.0 C244.5,140.0 247.4,125.7 250.3,108.6 C253.1,91.5 256.0,37.5 258.9,37.5 C261.8,37.5 264.6,88.2 267.5,105.3 C270.4,122.4 273.3,140.0 276.1,140.0 C279.0,140.0 281.9,121.0 284.8,110.2 C287.6,99.5 290.5,87.6 293.4,75.5 C296.3,63.4 299.1,50.2 302.0,37.5", "d7": "M52.0,175.8 C108.2,175.8 164.4,53.1 220.7,53.1 C276.9,53.1 333.1,170.1 389.3,170.1 C445.6,170.1 501.8,230.0 558.0,230.0 C614.2,230.0 670.4,178.6 726.7,178.6 C782.9,178.6 839.1,118.7 895.3,118.7 C951.6,118.7 1007.8,53.1 1064.0,53.1", "d12": "M52.0,200.0 C82.7,200.0 113.3,192.9 144.0,192.9 C174.7,192.9 205.3,185.8 236.0,185.8 C266.7,185.8 297.3,188.6 328.0,188.6 C358.7,188.6 389.3,175.8 420.0,175.8 C450.7,175.8 481.3,170.1 512.0,170.1 C542.7,170.1 573.3,164.4 604.0,164.4 C634.7,164.4 665.3,157.2 696.0,157.2 C726.7,157.2 757.3,145.8 788.0,145.8 C818.7,145.8 849.3,133.0 880.0,133.0 C910.7,133.0 941.3,125.9 972.0,125.9 C1002.7,125.9 1033.3,109.3 1064.0,109.3"};

// TH-overview's 30 days, 18 November to 17 December (R12,760 in all).
const D30 = [220, 0, 380, 640, 0, 290, 760, 380, 0, 180, 520, 1240, 0, 380, 420, 0, 760, 290, 380, 0, 980, 520, 0, 380, 1240, 420, 0, 360, 780, 1240];
const NOW = new Date("2026-12-17T10:00:00Z");
const TODAY = "2026-12-17";

function inputs(over: Partial<FigureInputs> = {}, days: number[] = D30): FigureInputs {
  const sales = new Map<string, DayTotal>();
  days.forEach((rand, i) => {
    if (rand) sales.set(shiftDay(TODAY, days.length - 1 - i), { cents: rand * 100, orders: Math.max(1, Math.round(rand / 400)) });
  });
  return { now: NOW, sales, visits: new Map(), storeMadeAt: new Date("2025-06-01T00:00:00Z"), ...over };
}

describe("the address's range and view", () => {
  it("reads ?range and ?view, 30 days and the chart otherwise", () => {
    expect(rangeOf("7d")).toBe("7d");
    expect(rangeOf(["12m"])).toBe("12m");
    for (const v of ["30d", "1y", "", undefined]) expect(rangeOf(v)).toBe("30d");
    expect(viewOf("table")).toBe("table");
    expect(viewOf(["chart"])).toBe("chart");
    expect(viewOf(undefined)).toBe("chart");
  });

  it("counts days in South Africa's time", () => {
    expect(dayKey(new Date("2026-12-17T21:59:00Z"))).toBe("2026-12-17");
    expect(dayKey(new Date("2026-12-17T22:00:00Z"))).toBe("2026-12-18");
    expect(shiftDay("2026-12-01", 1)).toBe("2026-11-30");
  });
});

describe("the sales chart (TH-overview, -7d, -12m)", () => {
  it("draws the 30 days as TH-overview: the same curve, axis, labels and total", () => {
    const s = series(inputs(), "30d");
    expect(s.points).toHaveLength(30);
    expect(s.points[0].label).toBe("18 Nov");
    expect(s.points[29].label).toBe("17 Dec");
    expect(s.totalCents).toBe(1_276_000);
    expect(s.totalCents).toBe(s.points.reduce((a, p) => a + p.cents, 0));
    const d = drawChart(s, COMPUTER_BOX);
    expect(d.line).toBe(DRAWN.d30);
    expect(d.area).toBe(`${DRAWN.d30} L1064.0,230.0 L52.0,230.0 Z`);
    expect(d.ticks.map((t) => [t.y.toFixed(1), t.label, t.base])).toEqual([
      ["16.0", "R1.5k", false],
      ["87.3", "R1k", false],
      ["158.7", "R500", false],
      ["230.0", "R0", true],
    ]);
    expect(d.xLabels.map((l) => [l.x.toFixed(1), l.text, l.anchor])).toEqual([
      ["52.0", "18 Nov", "start"],
      ["296.3", "25 Nov", "middle"],
      ["540.6", "2 Dec", "middle"],
      ["784.8", "9 Dec", "middle"],
      ["1064.0", "17 Dec", "end"],
    ]);
    expect(d.last).toEqual({ x: 1064, y: expect.closeTo(53.1, 1), label: "R1,240" });
    expect(d.dots[0].title).toBe("18 Nov · R220");
    expect(d.hit[0].x.toFixed(1)).toBe("34.6");
    expect(d.hit[0].width.toFixed(1)).toBe("34.9");
    expect(chartLabel(s)).toBe("Sales each day for the last 30 days, R12,760 in total");
  });

  it("draws 7 days, 12 months and the first month plain, as TH-overview-7d, -12m, -first and -first-p", () => {
    const old = inputs();
    expect(plainChart(series(old, "30d"), old)).toBe(false);
    expect(plainChart(series(old, "7d"), old)).toBe(true);
    expect(plainChart(series(old, "12m"), old)).toBe(true);
    const young = { ...old, storeMadeAt: new Date(old.now.getTime() - 5 * 86_400_000) };
    const s = series(young, "30d");
    expect(plainChart(s, young)).toBe(true);
    const d = drawChart(s, COMPUTER_BOX, false, true);
    expect(d.hit[0].x.toFixed(1)).toBe("40.0");
    expect(d.hit[1].x.toFixed(1)).toBe("74.9");
    expect(d.hit[0].width).toBe(24);
    const p = drawChart(s, PHONE_EMPTY_BOX, true, true);
    expect(p.xLabels.map((l) => [l.x.toFixed(1), l.text, l.anchor])).toEqual([
      ["40.0", "18 Nov", "start"],
      ["302.0", "17 Dec", "end"],
    ]);
  });

  it("draws the phone's 30 days as TH-overview-p", () => {
    const s = series(inputs(), "30d");
    const d = drawChart(s, PHONE_BOX, true);
    expect(d.line).toBe(DRAWN.d30p);
    expect(d.xLabels.map((l) => [l.x.toFixed(1), l.text, l.anchor])).toEqual([
      ["52.0", "18 Nov", "start"],
      ["181.3", "3 Dec", "middle"],
      ["302.0", "17 Dec", "end"],
    ]);
    expect(d.ticks.map((t) => t.y.toFixed(1))).toEqual(["16.0", "57.3", "98.7", "140.0"]);
    expect(d.hit[0].width.toFixed(1)).toBe("8.6");
    expect(chartLabel(s, true)).toBe("Sales each day for 30 days, R12,760 in total");
  });

  it("draws 7 days as TH-overview-7d, flat at every point, and compares with the 7 days before", () => {
    const s = series(inputs(), "7d");
    expect(s.points.map((p) => p.label)).toEqual(["11 Dec", "12 Dec", "13 Dec", "14 Dec", "15 Dec", "16 Dec", "17 Dec"]);
    expect(s.totalCents).toBe(442_000);
    const d = drawChart(s, COMPUTER_BOX);
    expect(d.line).toBe(DRAWN.d7);
    expect(d.hit[0]).toEqual({ x: 40, width: 24 });
    expect(d.xLabels.map((l) => l.anchor)).toEqual(["start", "middle", "middle", "middle", "middle", "middle", "end"]);
    expect(chartLabel(s)).toBe("Sales each day for the last 7 days, R4,420 in total");
    expect(s.beforeCents).toBe((760 + 290 + 380 + 0 + 980 + 520 + 0) * 100);
    const note = headlineNote(s, inputs());
    expect(note).toEqual({ kind: "change", change: { up: true, percent: 51 }, text: "51% on the 7 days before" });
  });

  it("draws 12 months as TH-overview-12m, the headline the sum of the months", () => {
    const sales = new Map<string, DayTotal>();
    const months = [2100, 2600, 3100, 2900, 3800, 4200, 4600, 5100, 5900, 6800, 7300, 8460];
    months.forEach((rand, i) => sales.set(`2026-${String(i + 1).padStart(2, "0")}-10`, { cents: rand * 100, orders: 1 }));
    const inp = inputs({ sales });
    const s = series(inp, "12m");
    expect(s.points.map((p) => p.label)).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(s.points[0].title).toBe("Jan 2026");
    expect(s.totalCents).toBe(5_686_000);
    const d = drawChart(s, COMPUTER_BOX);
    expect(d.line).toBe(DRAWN.d12);
    expect(d.ticks.map((t) => t.label)).toEqual(["R15k", "R10k", "R5k", "R0"]);
    expect(d.last.label).toBe("R8,460");
    expect(d.dots[11].title).toBe("Dec 2026 · R8,460");
    expect(headlineNote(s, inp)).toEqual({ kind: "text", text: "December so far", phone: "" });
    expect(chartLabel(s)).toBe("Sales each month for the last 12 months, R56,860 in total");
  });

  it("shows no sales as TH-overview-nosales: R750 at the top, no value at the end", () => {
    const s = series(inputs({}, []), "30d");
    expect(s.totalCents).toBe(0);
    const d = drawChart(s, PHONE_EMPTY_BOX, true);
    expect(d.ticks.map((t) => t.label)).toEqual(["R750", "R500", "R250", "R0"]);
    expect(d.last).toEqual({ x: 302, y: 140, label: null });
    expect(d.xLabels.map((l) => l.text)).toEqual(["18 Nov", "17 Dec"]);
    expect(chartLabel(s)).toBe("No sales in the last 30 days");
    expect(headlineNote(s, inputs({}, []))).toBeNull();
  });

  it("compares 30 days with the 30 before, up (TH-overview) or down (TH-overview-down)", () => {
    const before = inputs();
    for (let i = 30; i < 60; i += 1) before.sales.set(shiftDay(TODAY, i), { cents: 34_872, orders: 1 });
    const note = headlineNote(series(before, "30d"), before);
    expect(note).toEqual({ kind: "change", change: { up: true, percent: 22 }, text: "22% on the 30 days before" });
    for (let i = 30; i < 60; i += 1) before.sales.set(shiftDay(TODAY, i), { cents: 46_738, orders: 1 });
    expect(headlineNote(series(before, "30d"), before)).toEqual({ kind: "change", change: { up: false, percent: 9 }, text: "9% on the 30 days before" });
  });

  it("says it's the first month when there's nothing before (TH-overview-first)", () => {
    const inp = inputs({ storeMadeAt: new Date("2026-12-10T08:00:00Z") }, [1240]);
    expect(firstMonth(inp)).toBe(true);
    expect(headlineNote(series(inp, "30d"), inp)).toEqual({ kind: "text", text: "Your first month, so there’s nothing to compare yet", phone: "First month" });
    // An older store with nothing in the 30 days before shows no comparison.
    const older = inputs({}, [1240]);
    expect(headlineNote(series(older, "30d"), older)).toBeNull();
  });

  it("works out the axis and the change", () => {
    expect(yStep(0)).toBe(250);
    expect(yStep(1240)).toBe(500);
    expect(yStep(8460)).toBe(5000);
    expect(yStep(100)).toBe(50);
    expect(yStep(9)).toBe(5);
    expect(yStep(4)).toBe(2);
    expect(yStep(2)).toBe(1);
    expect(yStep(800)).toBe(500);
    expect(randShort(1500)).toBe("R1.5k");
    expect(randShort(15000)).toBe("R15k");
    expect(randShort(250)).toBe("R250");
    expect(change(122, 100)).toEqual({ up: true, percent: 22 });
    expect(change(100, 100)).toBeNull();
    expect(change(5, 0)).toBeNull();
    expect(curve([])).toBe("");
    expect(curve([{ x: 1, y: 2 }])).toBe("M1.0,2.0");
  });
});

describe("the tiles (TH-overview, -first, -down, -nosales)", () => {
  function withHistory(): FigureInputs {
    const inp = inputs();
    // Earlier months have sales, so the sparklines show.
    inp.sales.set("2026-06-10", { cents: 500_000, orders: 4 });
    for (let d = 1; d <= 17; d += 1) inp.visits.set(`2026-12-${String(d).padStart(2, "0")}`, 130);
    for (let d = 1; d <= 30; d += 1) inp.visits.set(`2026-11-${String(d).padStart(2, "0")}`, 110);
    return inp;
  }

  it("shows this month's sales and orders, and visits against the same days of last month", () => {
    const t = tiles(withHistory());
    expect([t.sales.kick, t.sales.phoneKick, t.sales.value, t.sales.line]).toEqual(["Sales in December", "Sales in Dec", "R8,150", "You keep all of it"]);
    expect([t.orders.kick, t.orders.value, t.orders.line]).toEqual(["Orders", "20", "11 this week"]);
    // 17 days of 130 against 17 days of 110.
    expect([t.visits.value, t.visits.line, t.visits.phoneLine]).toEqual(["2,210", "Up 18% on November", "Up 18% on Nov"]);
    expect(t.sales.spark).toHaveLength(12);
    expect(t.sales.sparkLabel).toBe("Sales in December over the last 12 months");
    expect(t.orders.sparkLabel).toBe("Orders over the last 12 months");
    expect(t.visits.sparkLabel).toBe("Store visits over the last 12 months");
    expect(t.visits.spark?.slice(-2)).toEqual([3300, 2210]);
  });

  it("says visits are down (TH-overview-down), the same, or have nothing to compare", () => {
    const inp = withHistory();
    for (let d = 1; d <= 30; d += 1) inp.visits.set(`2026-11-${String(d).padStart(2, "0")}`, 148);
    expect([tiles(inp).visits.line, tiles(inp).visits.phoneLine]).toEqual(["Down 12% on November", "Down 12% on Nov"]);
    for (let d = 1; d <= 30; d += 1) inp.visits.set(`2026-11-${String(d).padStart(2, "0")}`, 130);
    expect([tiles(inp).visits.line, tiles(inp).visits.phoneLine]).toEqual(["Same as November", "Same as Nov"]);
    for (let d = 1; d <= 30; d += 1) inp.visits.delete(`2026-11-${String(d).padStart(2, "0")}`);
    expect([tiles(inp).visits.line, tiles(inp).visits.phoneLine]).toEqual(["First month, nothing to compare yet", "First month"]);
  });

  it("shows a first month without sparklines and with no visits yet (TH-overview-first)", () => {
    const t = tiles(inputs({ storeMadeAt: new Date("2026-12-10T08:00:00Z") }, [1240]));
    expect([t.sales.value, t.orders.value, t.orders.line]).toEqual(["R1,240", "3", "3 this week"]);
    expect([t.visits.value, t.visits.line, t.visits.phoneLine]).toEqual(["0", "Visits show here once shoppers open your store", "Counted from today"]);
    expect([t.sales.spark, t.orders.spark, t.visits.spark]).toEqual([null, null, null]);
  });

  it("shows a month with no sales (TH-overview-nosales)", () => {
    const inp = inputs({}, []);
    inp.sales.set("2026-10-10", { cents: 100_000, orders: 2 });
    const t = tiles(inp);
    expect([t.sales.value, t.sales.line, t.orders.value, t.orders.line]).toEqual(["R0", "No sales yet this month", "0", "None yet"]);
    expect(t.sales.spark).toBeNull();
  });

  it("draws the sparkline as the tiles do: 3 to 197 across, 4 to 36 down", () => {
    const s = drawSpark([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(s.line.startsWith("M3.0,36.0 ")).toBe(true);
    expect(s.end).toEqual({ x: 197, y: 4 });
    expect(s.area.endsWith(" L197.0,40 L3.0,40 Z")).toBe(true);
    expect(drawSpark([5, 5, 5]).end.y).toBe(20);
  });
});

describe("Needs you today (TH-overview, -allkinds, -allclear)", () => {
  const facts: NeedFacts = {
    slug: "grocery",
    toSend: { count: 2, refs: ["KS-1052", "KS-1051"] },
    paymentsLinked: false,
    products: 0,
    waiting: [{ reference: "KS-1053", provider: "payfast" }],
    low: [{ id: "p1", name: "Seasonal fruit box", stock: 2 }],
    trial: { endsAt: new Date("2026-12-31T08:00:00Z"), amountCents: 103_500 },
    now: new Date("2026-12-28T10:00:00Z"),
  };

  it("lists every kind of row word for word, each linking to its page", () => {
    const rows = needs(facts);
    expect(rows.map((r) => [r.icon, r.title, r.body, r.tag, r.action, r.href])).toEqual([
      ["local_shipping", "Send 2 paid orders", "KS-1052 and KS-1051 are paid and waiting to be sent.", "paid", "Open orders", "/dashboard/grocery/orders"],
      ["link", "Link PayFast", "Shoppers can't pay you until PayFast is linked.", "attention", "Link PayFast", "/dashboard/grocery/settings"],
      ["inventory_2", "Add your first products", "Your store has no products yet.", "trial", "Add product", "/dashboard/grocery/products/new"],
      ["schedule", "Order KS-1053 is waiting for payment", "PayFast hasn’t confirmed this payment yet. Don’t send it until it shows as paid.", "waiting", "Open order", "/dashboard/grocery/orders/KS-1053"],
      ["inventory", "Seasonal fruit box is running low", "2 left. Add more stock so shoppers can keep buying it.", "low", "Edit product", "/dashboard/grocery/products/p1"],
      ["event", "Your free trial ends in 3 days", "Your card is charged R1,035 on 31 December unless you cancel before then.", "trial", "See plan", "/dashboard/grocery/settings/plan"],
    ]);
    expect(rows[0].phoneBody).toBe("KS-1052 and KS-1051 are paid and waiting.");
    const tile = attentionTile(rows);
    expect([tile.value, tile.line, tile.phoneLine]).toEqual(["6", "2 orders to send, and 4 more things", "2 orders to send"]);
  });

  it("counts TH-overview's three: 2 orders to send and PayFast", () => {
    const rows = needs({ ...facts, waiting: [], low: [], trial: null });
    expect(rows).toHaveLength(3);
    const tile = attentionTile(rows);
    expect([tile.kick, tile.icon, tile.value, tile.line, tile.phoneLine]).toEqual(["Need attention", "error", "3", "2 orders to send, PayFast not linked", "2 orders to send"]);
  });

  it("says nothing needs you (TH-overview-allclear)", () => {
    const rows = needs({ ...facts, toSend: { count: 0, refs: [] }, paymentsLinked: true, products: 3, waiting: [], low: [], trial: null });
    expect(rows).toEqual([]);
    const tile = attentionTile(rows);
    expect([tile.value, tile.line, tile.phoneLine]).toEqual(["0", "Nothing needs you today", "Nothing needs you"]);
  });

  it("words one order, three orders, Paystack, a trial's last day, and rows without orders to send", () => {
    const one = needs({ ...facts, toSend: { count: 1, refs: ["KS-1"] }, paymentsLinked: true, products: 1, waiting: [{ reference: "KS-9", provider: "paystack" }], low: [], trial: null });
    expect(one[0].title).toBe("Send 1 paid order");
    expect(one[0].body).toBe("KS-1 is paid and waiting to be sent.");
    expect(one[1].body).toBe("Paystack hasn’t confirmed this payment yet. Don’t send it until it shows as paid.");
    expect(attentionTile(one).line).toBe("1 order to send, order KS-9 waiting for payment");
    const three = needs({ ...facts, toSend: { count: 3, refs: ["A", "B"] }, paymentsLinked: true, products: 1, waiting: [], low: [], trial: null });
    expect(three[0].body).toBe("A, B and 1 more are paid and waiting to be sent.");
    expect(attentionTile(three).line).toBe("3 orders to send");
    // The count isn't capped by how many references are read.
    const many = needs({ ...facts, toSend: { count: 60, refs: ["A", "B"] }, paymentsLinked: true, products: 1, waiting: [], low: [], trial: null });
    expect(many[0].title).toBe("Send 60 paid orders");
    expect(many[0].body).toBe("A, B and 58 more are paid and waiting to be sent.");
    const today = needs({ ...facts, toSend: { count: 0, refs: [] }, paymentsLinked: true, products: 1, waiting: [], low: [], trial: { endsAt: new Date("2026-12-28T20:00:00Z"), amountCents: 57_500 } });
    expect(today[0].title).toBe("Your free trial ends today");
    expect(today[0].body).toBe("Your card is charged R575 tomorrow unless you cancel today.");
    expect([attentionTile(today).line, attentionTile(today).phoneLine]).toEqual(["Nothing to send, free trial ending", "Nothing to send"]);
    const two = needs({ ...facts, toSend: { count: 0, refs: [] }, products: 1, waiting: [], trial: null });
    expect([attentionTile(two).line, attentionTile(two).phoneLine]).toEqual(["Nothing to send, and 2 more things", "Nothing to send"]);
    expect(trialEndsSoon(new Date("2026-12-31T08:00:00Z"), facts.now)).toBe(true);
    expect(trialEndsSoon(new Date("2027-01-01T08:00:00Z"), facts.now)).toBe(false);
    expect(trialEndsSoon(new Date("2026-12-27T08:00:00Z"), facts.now)).toBe(false);
  });
});
