/**
 * The helpers that send forms to server actions without leaving the page stuck
 * (components/platform/serverForm.tsx): redirects become full page loads to
 * this site only, answers update the form, other failures reach the error
 * screen, a second click while sending is ignored, and the plain <form action>
 * stays in place for browsers without scripts.
 */
import { Component, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  ActionForm,
  FormPending,
  pageLoad,
  redirectTarget,
  useFormPending,
  useServerForm,
} from "@/components/platform/serverForm";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function redirectError(url: string, type = "replace", status = 303) {
  return Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;${type};${url};${status};` });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class Catch extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    return this.state.error ? <p role="alert">caught: {String((this.state.error as Error).message)}</p> : this.props.children;
  }
}

function PendingLabel() {
  return <span data-testid="pending">{useFormPending() ? "sending" : "idle"}</span>;
}

describe("redirectTarget", () => {
  it("reads the path from a redirect", () => {
    expect(redirectTarget(redirectError("/dashboard/shop/billing"))).toBe("/dashboard/shop/billing");
    expect(redirectTarget(redirectError("/crm/stores/1?done=plan", "push", 307))).toBe("/crm/stores/1?done=plan");
  });

  it("keeps a path that holds a semicolon", () => {
    expect(redirectTarget(redirectError("/a;b?c=1;2"))).toBe("/a;b?c=1;2");
  });

  it("refuses anything that isn't a path on this site", () => {
    expect(redirectTarget(redirectError("https://evil.example/x"))).toBeNull();
    expect(redirectTarget(redirectError("//evil.example/x"))).toBeNull();
    expect(redirectTarget(redirectError("/\\evil.example"))).toBeNull();
    expect(redirectTarget(redirectError("javascript:alert(1)"))).toBeNull();
    expect(redirectTarget(redirectError("/\t/evil.example/x"))).toBeNull();
    expect(redirectTarget(redirectError("/\n/evil.example/x"))).toBeNull();
    expect(redirectTarget(redirectError("/\r\n/evil.example"))).toBeNull();
    expect(redirectTarget(redirectError("/%2F/evil.example"))).toBe("/%2F/evil.example");
    expect(redirectTarget(redirectError("//[not-a-host"))).toBeNull();
    expect(redirectTarget(redirectError(""))).toBeNull();
  });

  it("ignores errors that aren't redirects", () => {
    expect(redirectTarget(new Error("boom"))).toBeNull();
    expect(redirectTarget({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })).toBeNull();
    expect(redirectTarget({ digest: 42 })).toBeNull();
    expect(redirectTarget({ digest: "NEXT_REDIRECT;replace" })).toBeNull();
    expect(redirectTarget(null)).toBeNull();
    expect(redirectTarget("NEXT_REDIRECT;replace;/x;303;")).toBeNull();
  });
});

describe("ActionForm", () => {
  it("keeps the plain form action and its attributes", () => {
    const action = vi.fn(async () => {});
    const { container } = render(
      <ActionForm action={action} className="c" aria-label="Plan">
        <button type="submit">Go</button>
      </ActionForm>,
    );
    const form = container.querySelector("form")!;
    expect(form.className).toBe("c");
    expect(form.getAttribute("aria-label")).toBe("Plan");
    expect(form.hasAttribute("action")).toBe(true);
  });

  it("sends the form's fields", async () => {
    const action = vi.fn(async (_f: FormData) => {});
    render(
      <ActionForm action={action}>
        <input name="note" defaultValue="hi" />
        <button type="submit" name="choice" value="b">
          Go
        </button>
      </ActionForm>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const fd = action.mock.calls[0][0];
    expect(fd.get("note")).toBe("hi");
    expect(fd.get("choice")).toBe("b");
  });

  it("follows a redirect with a full page load and stays pending", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const action = vi.fn(async () => {
      throw redirectError("/crm/stores/7?done=plan");
    });
    render(
      <ActionForm action={action}>
        <PendingLabel />
        <button type="submit">Go</button>
      </ActionForm>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("/crm/stores/7?done=plan"));
    expect(screen.getByTestId("pending").textContent).toBe("sending");
  });

  it("never leaves for a redirect to another site; the error screen shows instead", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const action = vi.fn(async () => {
      throw redirectError("https://evil.example/");
    });
    render(
      <Catch>
        <ActionForm action={action}>
          <button type="submit">Go</button>
        </ActionForm>
      </Catch>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findByRole("alert")).textContent).toBe("caught: NEXT_REDIRECT");
    expect(go).not.toHaveBeenCalled();
  });

  it("shows other failures on the error screen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const action = vi.fn(async () => {
      throw new Error("db down");
    });
    render(
      <Catch>
        <ActionForm action={action}>
          <button type="submit">Go</button>
        </ActionForm>
      </Catch>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findByRole("alert")).textContent).toBe("caught: db down");
  });

  it("ignores a second click while the first is sending, then allows another", async () => {
    const d = deferred<void>();
    const action = vi.fn(() => d.promise);
    render(
      <ActionForm action={action}>
        <PendingLabel />
        <button type="submit">Go</button>
      </ActionForm>,
    );
    const btn = screen.getByRole("button", { name: "Go" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByTestId("pending").textContent).toBe("sending"));
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve());
    await waitFor(() => expect(screen.getByTestId("pending").textContent).toBe("idle"));
    fireEvent.click(btn);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  });
});

type S = { count: number; msg?: string };

function Counter({ action }: { action: (prev: S, f: FormData) => Promise<S> }) {
  const { state, pending, formProps } = useServerForm<S>(action, { count: 0 });
  return (
    <FormPending pending={pending}>
      <form {...formProps}>
        <p data-testid="count">{state.count}</p>
        <p data-testid="msg">{state.msg ?? ""}</p>
        <PendingLabel />
        <button type="submit">Add</button>
      </form>
    </FormPending>
  );
}

describe("useServerForm", () => {
  it("passes the last answer back in and shows the new one", async () => {
    const action = vi.fn(async (prev: S, _form: FormData) => ({ count: prev.count + 1, msg: `was ${prev.count}` }));
    render(<Counter action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("1"));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("2"));
    expect(screen.getByTestId("msg").textContent).toBe("was 1");
    expect(action.mock.calls[1][0]).toEqual({ count: 1, msg: "was 0" });
    expect(action.mock.calls[1][1]).toBeInstanceOf(FormData);
  });

  it("shows sending while the action runs", async () => {
    const d = deferred<S>();
    render(<Counter action={() => d.promise} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByTestId("pending").textContent).toBe("sending"));
    await act(async () => d.resolve({ count: 5 }));
    await waitFor(() => expect(screen.getByTestId("pending").textContent).toBe("idle"));
    expect(screen.getByTestId("count").textContent).toBe("5");
  });

  it("puts the fields back to the answer's values, as React does after an action", async () => {
    function Reset({ action }: { action: (prev: S, f: FormData) => Promise<S> }) {
      const { state, formProps } = useServerForm<S>(action, { count: 0 });
      return (
        <form {...formProps}>
          <label>
            Count
            <input name="count" defaultValue={String(state.count)} />
          </label>
          <button type="submit">Save</button>
        </form>
      );
    }
    const action = vi.fn(async (_p: S, f: FormData) => ({ count: Number(f.get("count")) * 2 }));
    render(<Reset action={action} />);
    fireEvent.change(screen.getByLabelText("Count"), { target: { value: "21" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect((screen.getByLabelText("Count") as HTMLInputElement).value).toBe("42"));
    expect(action.mock.calls[0][1].get("count")).toBe("21");
  });

  it("follows a redirect from an action that answers with state", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    render(
      <Counter
        action={async () => {
          throw redirectError("/dashboard/shop/billing");
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("/dashboard/shop/billing"));
  });
});

describe("pageLoad", () => {
  it("loads the page with location.assign", () => {
    const assign = vi.fn();
    const orig = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...orig, assign } });
    try {
      pageLoad.go("/crm");
      expect(assign).toHaveBeenCalledWith("/crm");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: orig });
    }
  });
});
