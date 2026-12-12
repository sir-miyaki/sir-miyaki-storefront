/**
 * Spec 0012 — Design system & app shell (Frontend), jsdom layer.
 *
 * AC4: "Atom library exports working Price, SMButton, Tag, ProductCard,
 *       SizeSelector, QuantityStepper, AddToCart (4 phases), DropCountdown."
 * Verify plan: Price formats ZAR + strikethrough; AddToCart renders the correct
 *       label per phase; SizeSelector disables sold-out sizes.
 *
 * Each atom is rendered through the public barrel (components/ui) so the
 * "library exports" half of the criterion is also exercised.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import {
  Price,
  SMButton,
  Tag,
  ProductCard,
  SizeSelector,
  QuantityStepper,
  AddToCart,
  DropCountdown,
  FilterChips,
  Kicker,
  SMIcon,
  type SMProduct,
  type SMSize,
} from "@/components/ui";

afterEach(cleanup);

describe("AC4 — the atom barrel exports every required atom as a component", () => {
  it.each([
    ["Price", Price],
    ["SMButton", SMButton],
    ["Tag", Tag],
    ["ProductCard", ProductCard],
    ["SizeSelector", SizeSelector],
    ["QuantityStepper", QuantityStepper],
    ["AddToCart", AddToCart],
    ["DropCountdown", DropCountdown],
    ["FilterChips", FilterChips],
    ["Kicker", Kicker],
    ["SMIcon", SMIcon],
  ])("%s is exported and is a function component", (_name, atom) => {
    expect(typeof atom).toBe("function");
  });
});

describe("Verify plan — Price formats ZAR + strikethrough", () => {
  it("renders an integer amount as R{en-ZA grouped}", () => {
    render(<Price amount={1850} />);
    expect(screen.getByText("R1,850")).toBeInTheDocument();
  });

  it("formats large amounts with thousands separators", () => {
    render(<Price amount={2950} />);
    expect(screen.getByText("R2,950")).toBeInTheDocument();
  });

  it("shows compareAt struck-through when compareAt > amount (sale)", () => {
    render(<Price amount={690} compareAt={890} />);
    const sale = screen.getByText("R690");
    const compare = screen.getByText("R890");
    expect(sale).toBeInTheDocument();
    expect(compare).toBeInTheDocument();
    expect(compare).toHaveStyle({ textDecoration: "line-through" });
  });

  it("does NOT render compareAt when it is not greater than amount", () => {
    render(<Price amount={690} compareAt={690} />);
    expect(screen.queryByText("R690")).toBeInTheDocument();
    // only one price node — no struck compareAt
    expect(screen.queryAllByText("R690")).toHaveLength(1);
  });

  it("renders no compareAt node when compareAt is undefined", () => {
    const { container } = render(<Price amount={1490} />);
    expect(container.querySelector('[style*="line-through"]')).toBeNull();
  });
});

describe("Verify plan — AddToCart renders the correct label per phase (4 phases)", () => {
  it('teaser → "Locked — drops soon"', () => {
    render(<AddToCart phase="teaser" />);
    expect(screen.getByRole("button")).toHaveTextContent("Locked — drops soon");
  });

  it('notify → "Notify me" and fires onNotify', () => {
    const onNotify = vi.fn();
    render(<AddToCart phase="notify" onNotify={onNotify} />);
    const btn = screen.getByRole("button", { name: /notify me/i });
    fireEvent.click(btn);
    expect(onNotify).toHaveBeenCalledTimes(1);
  });

  it('soldout → "Sold out" and is disabled', () => {
    render(<AddToCart phase="soldout" />);
    const btn = screen.getByRole("button");
    expect(btn).toHaveTextContent("Sold out");
    expect(btn).toBeDisabled();
  });

  it('live (size chosen) → "Add to bag" and fires onAdd', () => {
    const onAdd = vi.fn();
    render(<AddToCart phase="live" onAdd={onAdd} />);
    const btn = screen.getByRole("button", { name: /add to bag/i });
    fireEvent.click(btn);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('live (no size) → "Select a size", disabled, does not fire onAdd', () => {
    const onAdd = vi.fn();
    render(<AddToCart phase="live" onAdd={onAdd} disabled />);
    const btn = screen.getByRole("button", { name: /select a size/i });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("defaults to the live phase when none is given", () => {
    render(<AddToCart />);
    expect(screen.getByRole("button")).toHaveTextContent("Add to bag");
  });
});

describe("Verify plan — SizeSelector disables sold-out sizes", () => {
  const sizes: SMSize[] = [
    { label: "XS", stock: 5 },
    { label: "S", stock: 2 },
    { label: "M", stock: 8 },
    { label: "L", stock: 0 },
    { label: "XL", stock: 3 },
  ];

  it("renders one button per size", () => {
    render(<SizeSelector sizes={sizes} onChange={() => {}} />);
    for (const s of sizes) {
      expect(screen.getByRole("button", { name: new RegExp(`^${s.label}`) })).toBeInTheDocument();
    }
  });

  it("disables the sold-out size (stock 0) and leaves in-stock sizes enabled", () => {
    render(<SizeSelector sizes={sizes} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /^L/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^M/ })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /^XS/ })).not.toBeDisabled();
  });

  it("does not invoke onChange when a sold-out size is clicked", () => {
    const onChange = vi.fn();
    render(<SizeSelector sizes={sizes} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^L/ }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("invokes onChange with the label when an available size is clicked", () => {
    const onChange = vi.fn();
    render(<SizeSelector sizes={sizes} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^XS/ }));
    expect(onChange).toHaveBeenCalledWith("XS");
  });

  it('shows "Only N left" line for a selected low-stock size', () => {
    render(<SizeSelector sizes={sizes} value="S" onChange={() => {}} />);
    expect(screen.getByText(/Only 2 left in S/i)).toBeInTheDocument();
  });

  it("does not show the low-stock line for a selected healthy-stock size", () => {
    render(<SizeSelector sizes={sizes} value="M" onChange={() => {}} />);
    expect(screen.queryByText(/Only .* left in/i)).toBeNull();
  });
});

describe("AC4 — SMButton", () => {
  it("renders children and fires onClick when enabled", () => {
    const onClick = vi.fn();
    render(<SMButton onClick={onClick}>Shop the drop</SMButton>);
    const btn = screen.getByRole("button", { name: /shop the drop/i });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire onClick when disabled", () => {
    const onClick = vi.fn();
    render(
      <SMButton onClick={onClick} disabled>
        Join
      </SMButton>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("lg size is >= 44px tall (44x44 hit-target rule)", () => {
    render(<SMButton size="lg">Join</SMButton>);
    expect(screen.getByRole("button")).toHaveStyle({ height: "52px" });
  });

  it("md size meets the 44px minimum hit target", () => {
    render(<SMButton size="md">Add</SMButton>);
    expect(screen.getByRole("button")).toHaveStyle({ height: "44px" });
  });
});

describe("AC4 — Tag tones", () => {
  it.each(["default", "voltage", "soft", "live"] as const)(
    "renders the %s tone with its content",
    (tone) => {
      render(<Tag tone={tone}>Sale</Tag>);
      expect(screen.getByText("Sale")).toBeInTheDocument();
    },
  );
});

describe("AC4 — QuantityStepper", () => {
  it("increments within max and decrements within min", () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={2} onChange={onChange} min={1} max={9} />);
    fireEvent.click(screen.getByRole("button", { name: /increase quantity/i }));
    expect(onChange).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: /decrease quantity/i }));
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("clamps at min (does not go below)", () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={1} onChange={onChange} min={1} max={9} />);
    fireEvent.click(screen.getByRole("button", { name: /decrease quantity/i }));
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it("clamps at max (does not exceed)", () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={9} onChange={onChange} min={1} max={9} />);
    fireEvent.click(screen.getByRole("button", { name: /increase quantity/i }));
    expect(onChange).toHaveBeenLastCalledWith(9);
  });
});

describe("AC4 — ProductCard", () => {
  const base: SMProduct = {
    id: "p1",
    name: "Shadow Cell Hoodie",
    collection: "Drop 002 · Shadow Cell",
    price: 1850,
    image: "https://example.com/a.jpg",
    hoverImage: "https://example.com/b.jpg",
    tag: "New",
    lowStock: 4,
  };

  it("renders the name, collection and ZAR price", () => {
    render(<ProductCard product={base} />);
    expect(screen.getByText("Shadow Cell Hoodie")).toBeInTheDocument();
    expect(screen.getByText("Drop 002 · Shadow Cell")).toBeInTheDocument();
    expect(screen.getByText("R1,850")).toBeInTheDocument();
  });

  it("renders the status tag and the low-stock pill", () => {
    render(<ProductCard product={base} />);
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText(/Only 4 left/i)).toBeInTheDocument();
  });

  it("hover-swaps to hoverImage and back", () => {
    const { container } = render(<ProductCard product={base} />);
    const img = container.querySelector("img") as HTMLImageElement;
    const link = screen.getByRole("link");
    expect(img.getAttribute("src")).toBe(base.image);
    fireEvent.mouseEnter(link);
    expect(img.getAttribute("src")).toBe(base.hoverImage);
    fireEvent.mouseLeave(link);
    expect(img.getAttribute("src")).toBe(base.image);
  });

  it("fires onOpen with the product when clicked", () => {
    const onOpen = vi.fn();
    render(<ProductCard product={base} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link"));
    expect(onOpen).toHaveBeenCalledWith(base);
  });

  it('sold-out product shows a "Sold out" tag and hides the low-stock pill', () => {
    render(<ProductCard product={{ ...base, soldOut: true }} />);
    expect(screen.getByText(/Sold out/i)).toBeInTheDocument();
    expect(screen.queryByText(/Only 4 left/i)).toBeNull();
  });

  it("strikes through compareAt on a sale product", () => {
    render(<ProductCard product={{ ...base, price: 690, compareAt: 890 }} />);
    expect(screen.getByText("R890")).toHaveStyle({ textDecoration: "line-through" });
  });
});

describe("AC4 — DropCountdown (teaser → live transition)", () => {
  it("renders countdown units while the target is in the future", () => {
    const future = Date.now() + 2 * 86_400_000 + 3 * 3_600_000;
    render(<DropCountdown target={future} />);
    expect(screen.getByText("Days")).toBeInTheDocument();
    expect(screen.getByText("Hrs")).toBeInTheDocument();
    expect(screen.getByText("Min")).toBeInTheDocument();
    expect(screen.getByText("Sec")).toBeInTheDocument();
    expect(screen.getByText(/Drop 002 — Shadow Cell/)).toBeInTheDocument();
  });

  it('at/after the target it flips to "Live now" / "Available now"', () => {
    render(<DropCountdown target={Date.now() - 1000} />);
    expect(screen.getByText(/Live now/i)).toBeInTheDocument();
    expect(screen.getByText(/Available now/i)).toBeInTheDocument();
  });
});

describe("AC4 — FilterChips", () => {
  const options = [
    { value: "all", label: "All", count: 6 },
    { value: "core", label: "Core", count: 3 },
  ];

  it("renders one tab per option with counts and marks the active one", () => {
    render(<FilterChips options={options} value="all" onChange={() => {}} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(screen.getByRole("tab", { name: /All \(6\)/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: /Core \(3\)/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("fires onChange with the option value when clicked", () => {
    const onChange = vi.fn();
    render(<FilterChips options={options} value="all" onChange={onChange} />);
    fireEvent.click(screen.getByRole("tab", { name: /Core/ }));
    expect(onChange).toHaveBeenCalledWith("core");
  });
});

describe("AC2 — SMIcon renders as a Material Symbols ligature", () => {
  it("uses the .material-symbols-outlined class with the glyph name as content", () => {
    const { container } = render(<SMIcon name="shopping_bag" />);
    const span = container.querySelector("span.material-symbols-outlined");
    expect(span).not.toBeNull();
    expect(span).toHaveTextContent("shopping_bag");
  });
});
