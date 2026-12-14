/**
 * The pay page's hand-over to PayFast (components/storefront/AutoSubmit.tsx).
 *
 * After checkout the app's router draws the pay page for a moment while the
 * checkout form also loads it in full. A hand-over started from the router's
 * drawing was cut off by the full load, and the full load then saw the
 * hand-over as done, leaving the shopper on the pay page. These tests pin
 * that the hand-over runs only on a page opened by a full load at its own
 * address, and still only once.
 */
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoSubmit, openedByFullLoad } from "@/components/storefront/AutoSubmit";

const PAY = "/kgosi-demo-streetwear/pay/KG-ABCDEFGHJK";

function opened(url: string | null) {
  const entries = url === null ? [] : [{ name: url } as PerformanceEntry];
  return vi.spyOn(window.performance, "getEntriesByType").mockReturnValue(entries as PerformanceEntryList);
}

function payPage(onceKey = "KG-ABCDEFGHJK") {
  return render(
    <>
      <form id="payfast-form" action="https://sandbox.payfast.co.za/eng/process" method="post">
        <input type="hidden" name="amount" value="430.00" />
      </form>
      <AutoSubmit formId="payfast-form" onceKey={onceKey} />
    </>,
  );
}

describe("AutoSubmit", () => {
  let submit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", PAY);
    submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the shopper to PayFast when the pay page was opened by a full load", () => {
    opened(`${window.location.origin}${PAY}`);
    payPage();
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.contexts[0] as HTMLFormElement).id).toBe("payfast-form");
    expect(window.sessionStorage.getItem("kgosi-pay:KG-ABCDEFGHJK")).toBe("1");
  });

  it("waits when the router only drew the pay page on the way from checkout", () => {
    opened(`${window.location.origin}/kgosi-demo-streetwear/checkout`);
    payPage();
    expect(submit).not.toHaveBeenCalled();
    // Nothing is marked as sent, so the full load that follows still sends.
    expect(window.sessionStorage.getItem("kgosi-pay:KG-ABCDEFGHJK")).toBeNull();
  });

  it("sends after the full load that follows the router's drawing", () => {
    opened(`${window.location.origin}/kgosi-demo-streetwear/checkout`);
    payPage().unmount();
    vi.restoreAllMocks();
    submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    opened(`${window.location.origin}${PAY}`);
    payPage();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("waits when the router drew another order's pay page", () => {
    opened(`${window.location.origin}/kgosi-demo-streetwear/pay/KG-ZZZZZZZZZZ`);
    payPage();
    expect(submit).not.toHaveBeenCalled();
  });

  it("doesn't send an order that was already sent, even on a full load", () => {
    window.sessionStorage.setItem("kgosi-pay:KG-ABCDEFGHJK", "1");
    opened(`${window.location.origin}${PAY}`);
    payPage();
    expect(submit).not.toHaveBeenCalled();
  });

  it("doesn't send again when the shopper comes back to the pay page", () => {
    opened(`${window.location.origin}${PAY}`);
    payPage().unmount();
    payPage();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("ignores a query or hash when comparing addresses", () => {
    opened(`${window.location.origin}${PAY}?from=checkout#top`);
    payPage();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps sending, as before, when the browser can't say how the page was opened", () => {
    opened(null);
    payPage();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the form isn't on the page", () => {
    opened(`${window.location.origin}${PAY}`);
    render(<AutoSubmit formId="missing-form" onceKey="KG-ZZZZZZZZZZ" />);
    expect(submit).not.toHaveBeenCalled();
  });

  it("does nothing when the page can't remember what it sent", () => {
    opened(`${window.location.origin}${PAY}`);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    payPage();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("openedByFullLoad", () => {
  afterEach(() => vi.restoreAllMocks());

  const win = (name: unknown, pathname = PAY, throws = false) =>
    ({
      location: { pathname },
      performance: {
        getEntriesByType: () => {
          if (throws) throw new Error("no timing");
          return name === undefined ? [] : [{ name }];
        },
      },
    }) as unknown as Window;

  it("matches the page's own address", () => {
    expect(openedByFullLoad(win(`https://staging.kgosi.shop${PAY}`))).toBe(true);
  });

  it("doesn't match another page's address", () => {
    expect(openedByFullLoad(win("https://staging.kgosi.shop/kgosi-demo-streetwear/checkout"))).toBe(false);
  });

  it("counts as opened here when the browser gives no answer", () => {
    expect(openedByFullLoad(win(undefined))).toBe(true);
    expect(openedByFullLoad(win(""))).toBe(true);
    expect(openedByFullLoad(win(42))).toBe(true);
    expect(openedByFullLoad(win("not a url"))).toBe(true);
    expect(openedByFullLoad(win("x", PAY, true))).toBe(true);
    expect(openedByFullLoad({ location: { pathname: PAY } } as unknown as Window)).toBe(true);
  });
});
