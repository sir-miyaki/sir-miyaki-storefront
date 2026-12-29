// Build plan step 5, part 2 (jsdom): the moving parts of the Aisles screens.
// Dragging a row or Alt + arrow changes the order and saves it (CT-list);
// sub-aisle chips are added and removed (CT-edit); the sub-aisle list follows
// the chosen aisle (CT-product); a failed save shows its words.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AisleList, moveItem, type ListRow } from "@/app/dashboard/[slug]/products/aisles/AisleList";
import { AisleForm } from "@/app/dashboard/[slug]/products/aisles/AisleForm";
import { ProductPlaceForm } from "@/app/dashboard/[slug]/products/[id]/aisle/ProductPlaceForm";
import { aisleWords } from "@/lib/dashboard/aisle-words";

afterEach(cleanup);

const rows: ListRow[] = ["Fruit & veg", "Dairy & eggs", "Bakery"].map((name, i) => ({ id: `g${i}`, name, icon: "egg", subs: "", count: "0 products", href: `/x/${i}` }));
const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector("b")?.textContent);

describe("moveItem", () => {
  it("moves one item and leaves bad moves alone", () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    const same = [1, 2];
    expect(moveItem(same, 0, 0)).toBe(same);
    expect(moveItem(same, 0, 5)).toBe(same);
    expect(moveItem(same, -1, 0)).toBe(same);
  });
});

describe("AisleList (CT-list)", () => {
  it("dragging a row onto another saves the new order", () => {
    const reorder = vi.fn(async () => true);
    render(<AisleList rows={rows} label="Your aisles" reorder={reorder} move={vi.fn()} />);
    const items = screen.getAllByRole("listitem");
    const dt = { effectAllowed: "" };
    fireEvent.dragStart(items[0], { dataTransfer: dt });
    expect(items[0].getAttribute("data-dragging")).toBe("true");
    fireEvent.dragOver(items[2]);
    fireEvent.drop(items[2]);
    expect(names()).toEqual(["Dairy & eggs", "Bakery", "Fruit & veg"]);
    expect(reorder).toHaveBeenCalledWith(["g1", "g2", "g0"]);
    fireEvent.dragEnd(screen.getAllByRole("listitem")[0]);
    // A drop with nothing dragged changes nothing.
    fireEvent.drop(screen.getAllByRole("listitem")[0]);
    expect(reorder).toHaveBeenCalledTimes(1);
  });

  it("Alt + arrow moves a row with the keyboard; other keys and the ends do nothing", () => {
    const reorder = vi.fn(async () => true);
    render(<AisleList rows={rows} label="Your aisles" reorder={reorder} move={vi.fn()} />);
    const link = () => screen.getAllByRole("link");
    fireEvent.keyDown(link()[1], { key: "ArrowUp", altKey: true });
    expect(names()).toEqual(["Dairy & eggs", "Fruit & veg", "Bakery"]);
    fireEvent.keyDown(link()[1], { key: "ArrowDown", altKey: true });
    expect(names()).toEqual(["Dairy & eggs", "Bakery", "Fruit & veg"]);
    fireEvent.keyDown(link()[0], { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(link()[0], { key: "ArrowDown" });
    fireEvent.keyDown(link()[0], { key: "x", altKey: true });
    expect(reorder).toHaveBeenCalledTimes(2);
  });
});

const groceryWords = aisleWords("Grocery");
function editForm(action = vi.fn(async () => ({}))) {
  return render(
    <AisleForm
      words={groceryWords}
      name="Fruit & veg"
      icon="nutrition"
      icons={["nutrition", "eco", "spa", "local_florist"]}
      subs={["Fruit", "Vegetables"]}
      showInBar
      products={[
        { id: "p1", name: "Strawberries", note: "· Fruit", inThis: true },
        { id: "p2", name: "Long-grain rice (2 kg)", note: "· in Pantry", inThis: false },
        { id: "p3", name: "Loose", note: "", inThis: false },
      ]}
      cancelHref="/back"
      maxName={40}
      action={action}
    />,
  );
}
const hidden = (c: HTMLElement) => (c.querySelector('input[name="subs"]') as HTMLInputElement).value;

describe("AisleForm (CT-edit)", () => {
  it("draws the drawn fields, ticks and buttons", () => {
    const { container } = editForm();
    expect(screen.getByRole("heading", { name: "Aisle" })).toBeTruthy();
    expect((screen.getByDisplayValue("Fruit & veg") as HTMLInputElement).maxLength).toBe(40);
    expect((container.querySelector('input[value="nutrition"]') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Show this aisle in my store’s aisle bar/) as HTMLInputElement).checked).toBe(true);
    expect((container.querySelector('input[value="p1"]') as HTMLInputElement).checked).toBe(true);
    expect((container.querySelector('input[value="p2"]') as HTMLInputElement).checked).toBe(false);
    expect(container.textContent).toContain("Long-grain rice (2 kg) · in Pantry");
    expect(screen.getByRole("button", { name: /Save aisle/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/back");
    // No Delete aisle unless the page gives it somewhere to go.
    expect(screen.queryByRole("link", { name: /Delete aisle/ })).toBeNull();
  });

  it("adds and removes sub-aisles", () => {
    const { container } = editForm();
    expect(hidden(container)).toBe("Fruit\nVegetables");
    fireEvent.click(screen.getByRole("button", { name: "Remove Fruit" }));
    expect(hidden(container)).toBe("Vegetables");
    fireEvent.click(screen.getByRole("button", { name: /^add Add$|Add/ }));
    const box = screen.getByLabelText("New sub-aisle");
    fireEvent.change(box, { target: { value: " Salad and herbs " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(hidden(container)).toBe("Vegetables\nSalad and herbs");
    // A repeat is left out; Escape and an empty box add nothing.
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    fireEvent.change(screen.getByLabelText("New sub-aisle"), { target: { value: "vegetables" } });
    fireEvent.blur(screen.getByLabelText("New sub-aisle"));
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    fireEvent.change(screen.getByLabelText("New sub-aisle"), { target: { value: "Nope" } });
    fireEvent.keyDown(screen.getByLabelText("New sub-aisle"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    fireEvent.keyDown(screen.getByLabelText("New sub-aisle"), { key: "a" });
    fireEvent.blur(screen.getByLabelText("New sub-aisle"));
    expect(hidden(container)).toBe("Vegetables\nSalad and herbs");
  });

  it("a failed save shows the message and the field's words, keeping what was typed", async () => {
    const action = vi.fn(async () => ({ ok: false, message: "Please fix the marked fields.", errors: { name: "Make this shorter.", subs: "Add up to 20." }, values: { name: "Typed" } }));
    const { container } = editForm(action);
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(await screen.findByText("Please fix the marked fields.")).toBeTruthy();
    expect(screen.getByText("The aisle wasn’t saved")).toBeTruthy();
    expect(screen.getByText("Make this shorter.")).toBeTruthy();
    expect(screen.getByText("Add up to 20.")).toBeTruthy();
    expect(action).toHaveBeenCalled();
  });
});

describe("ProductPlaceForm (CT-product)", () => {
  const groups = [
    { id: "a", name: "Fruit & veg", subs: [{ id: "s1", name: "Fruit" }] },
    { id: "b", name: "Pantry", subs: [{ id: "s2", name: "Tins" }] },
  ];
  const choices = [
    { value: "each", label: "Each" },
    { value: "kilo", label: "By the kilo" },
    { value: "litre", label: "By the litre" },
  ];
  it("the sub-aisle list follows the chosen aisle", () => {
    const { container } = render(
      <ProductPlaceForm groupLabel="Aisle" subLabel="Sub-aisle" noneLabel="No aisle" soldBy="kilo" soldByChoices={choices} groups={groups} categoryId="a" subCategoryId="s1" featured cancelHref="/p" action={vi.fn(async () => ({}))} />,
    );
    const sub = () => container.querySelector('select[name="subCategoryId"]') as HTMLSelectElement;
    expect(sub().value).toBe("s1");
    fireEvent.change(container.querySelector('select[name="categoryId"]')!, { target: { value: "b" } });
    expect([...sub().options].map((o) => o.textContent)).toEqual(["", "Tins"]);
    expect(sub().value).toBe("");
    // "No aisle" comes first; Sold by offers the three approved choices.
    expect((container.querySelector('select[name="categoryId"]') as HTMLSelectElement).options[0].textContent).toBe("No aisle");
    const sold = container.querySelector('select[name="soldBy"]') as HTMLSelectElement;
    expect(sold.value).toBe("kilo");
    expect([...sold.options].map((o) => o.textContent)).toEqual(["Each", "By the kilo", "By the litre"]);
    expect((screen.getByLabelText(/Popular this week/) as HTMLInputElement).checked).toBe(true);
  });
  it("shows a refused save", async () => {
    const { container } = render(
      <ProductPlaceForm groupLabel="Category" subLabel="Sub-category" noneLabel="No category" soldBy="each" soldByChoices={choices} groups={[]} categoryId="" subCategoryId="" featured={false} cancelHref="/p" action={vi.fn(async () => ({ ok: false, message: "Choose one of your own." }))} />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(await screen.findByText("Choose one of your own.")).toBeTruthy();
  });
});

describe("Move up and Move down (CT-list, approved 28 Dec)", () => {
  it("each row posts its id and direction in a plain form; the ends are off", () => {
    const move = vi.fn();
    const { container } = render(<AisleList rows={[...rows.slice(0, 2), { ...rows[2], tag: "Not in the bar" }]} label="Your aisles" reorder={vi.fn(async () => true)} move={move} />);
    const ups = screen.getAllByRole("button", { name: /^Move .+ up$/ }) as HTMLButtonElement[];
    const downs = screen.getAllByRole("button", { name: /^Move .+ down$/ }) as HTMLButtonElement[];
    expect(ups.map((b) => b.disabled)).toEqual([true, false, false]);
    expect(downs.map((b) => b.disabled)).toEqual([false, false, true]);
    expect(ups[1].getAttribute("aria-label")).toBe("Move Dairy & eggs up");
    const form = ups[1].closest("form")!;
    expect(form.querySelector<HTMLInputElement>('input[name="id"]')!.value).toBe("g1");
    expect(form.querySelector<HTMLInputElement>('input[name="dir"]')!.value).toBe("up");
    expect(container.querySelectorAll("form")).toHaveLength(6);
    // CT-saved-hidden's tag on a hidden aisle.
    expect(screen.getAllByRole("listitem")[2].textContent).toContain("Not in the bar");
  });
});

describe("AisleForm (CT-new, CT-error)", () => {
  function newForm(action = vi.fn(async () => ({}))) {
    return render(
      <AisleForm
        words={groceryWords}
        isNew
        name=""
        icon="nutrition"
        icons={["nutrition", "egg", "bakery_dining", "set_meal", "grocery", "local_drink", "ac_unit", "cleaning_services", "eco", "spa", "local_florist", "cookie"]}
        subs={[]}
        showInBar
        products={[{ id: "p1", name: "Strawberries", note: "", inThis: false }]}
        cancelHref="/back"
        maxName={40}
        action={action}
      />,
    );
  }
  it("draws the name hint, twelve icons and the sub-aisle box with Add", () => {
    const { container } = newForm();
    expect((container.querySelector('input[name="name"]') as HTMLInputElement).placeholder).toBe("Like Fruit & veg");
    expect(container.querySelectorAll('input[name="icon"]')).toHaveLength(12);
    expect(container.querySelector('input[value="cookie"]')).toBeTruthy();
    const box = screen.getByLabelText("New sub-aisle") as HTMLInputElement;
    expect(box.name).toBe("newSub");
    fireEvent.change(box, { target: { value: "Fruit" } });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(hidden(container)).toBe("Fruit");
    expect(box.value).toBe("");
    fireEvent.change(box, { target: { value: "Vegetables" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.keyDown(box, { key: "a" });
    expect(hidden(container)).toBe("Fruit\nVegetables");
    expect(screen.getByRole("button", { name: "Remove Fruit" })).toBeTruthy();
  });
  it("CT-error: the banner and the field's words", async () => {
    const action = vi.fn(async () => ({ ok: false, message: "Add a name, then press Save aisle again.", errors: { name: "Add a name, like Fruit & veg." }, values: { name: "" } }));
    const { container } = newForm(action);
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    const alert = await screen.findAllByRole("alert");
    expect(alert[0].textContent).toBe("errorThe aisle wasn’t savedAdd a name, then press Save aisle again.");
    expect(screen.getByText("Add a name, like Fruit & veg.")).toBeTruthy();
    expect(container.querySelector('input[name="name"]')!.getAttribute("aria-invalid")).toBe("true");
  });
  it("CT-edit's Delete aisle opens CT-delete", () => {
    render(
      <AisleForm words={groceryWords} name="Fruit & veg" icon="nutrition" icons={["nutrition"]} subs={[]} showInBar={false} products={[]} cancelHref="/b" deleteHref="/b/g1?delete=1" maxName={40} action={vi.fn(async () => ({}))} />,
    );
    expect(screen.getByRole("link", { name: /Delete aisle/ }).getAttribute("href")).toBe("/b/g1?delete=1");
  });
});
