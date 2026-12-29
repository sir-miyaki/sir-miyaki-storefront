"use client";
// Sending a form to a server action without leaving the page stuck.
//
// Next.js 15.5 runs the app on a React 19.2 canary with a known fault: the
// answer to a server action can arrive in full and the page still never
// redraws (vercel/next.js#97990, discussion #88767). Nothing errors and the
// submit button stays on "Saving…". It happens now and then, more often on a
// fast machine, and it hit owners creating a store and the CRM in the browser
// tests.
//
// These helpers keep each form's look and its no-JavaScript fallback (the
// form still posts to the server action when scripts haven't loaded), but once
// React is running they send the form themselves:
// - an action that redirects, or answers with { target } (lib/dashboard/go-to.ts),
//   is followed with a full page load to that address on this site, so the
//   next page always appears. The address is read from the answer in the same
//   call that sent the form, never from React state, so a revalidated page
//   that remounts a keyed form while the answer arrives can't drop it;
// - an action that answers with a new form state updates the form straight
//   away, outside the transition that can get stuck;
// - any other failure is shown by the nearest error screen, as before;
// - after an answer the form is reset to its (new) default values, the same
//   way React resets a form after its action finishes.
import {
  createContext,
  useActionState,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type FormHTMLAttributes,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";

const PendingContext = createContext(false);

/**
 * The page a server action redirected to, or null when `err` isn't a redirect.
 * Only an address on this site counts, as the browser itself would read it.
 */
export function redirectTarget(err: unknown): string | null {
  if (typeof err !== "object" || err === null) return null;
  const digest = (err as { digest?: unknown }).digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT;")) return null;
  // NEXT_REDIRECT;<push|replace>;<url>;<status>;  (the url itself may hold ";")
  const parts = digest.split(";");
  if (parts.length < 5) return null;
  const url = parts.slice(2, -2).join(";");
  if (!url.startsWith("/")) return null;
  // Let the browser's own URL parser decide where the address leads, so tricks
  // such as "//host", "/\\host" or a tab or newline inside "/\t/host" can't
  // send the page to another site.
  let parsed: URL;
  try {
    parsed = new URL(url, window.location.origin);
  } catch {
    return null;
  }
  if (parsed.origin !== window.location.origin) return null;
  return parsed.pathname + parsed.search + parsed.hash;
}

/**
 * The page an action's answer names ({ target }, from lib/dashboard/go-to.ts),
 * or null. Held to the same rule as a redirect: only an address on this site.
 */
export function answerTarget(answer: unknown): string | null {
  if (typeof answer !== "object" || answer === null) return null;
  const target = (answer as { target?: unknown }).target;
  if (typeof target !== "string") return null;
  return redirectTarget({ digest: `NEXT_REDIRECT;push;${target};303;` });
}

/** Leave for `url` with a full page load. Kept apart so tests can watch it. */
export const pageLoad = {
  go(url: string): void {
    window.location.assign(url);
  },
};

function formDataOf(event: FormEvent<HTMLFormElement>): FormData {
  const form = event.currentTarget;
  const submitter = (event.nativeEvent as SubmitEvent).submitter;
  if (submitter && (submitter as HTMLButtonElement).form === form) {
    try {
      return new FormData(form, submitter);
    } catch {
      // A browser without the submitter argument: the button's own value is
      // then left out, as it would be for a plain FormData(form).
    }
  }
  return new FormData(form);
}

/**
 * A submit handler that sends the form with `send`, follows a redirect with a
 * full page load and ignores a second submit while the first is on its way.
 */
export function useServerSubmit(send: (form: FormData) => Promise<unknown>): {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  pending: boolean;
} {
  const [pending, setPending] = useState(false);
  const [, setCrash] = useState(0);
  const [done, setDone] = useState<{ form: HTMLFormElement } | null>(null);
  const busy = useRef(false);

  // Like React after a form action: once the answer is on screen, put every
  // field back to its default value, which the answer may just have changed.
  useLayoutEffect(() => {
    done?.form.reset();
  }, [done]);

  const onSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy.current) return;
      const element = event.currentTarget;
      const form = formDataOf(event);
      busy.current = true;
      setPending(true);
      void (async () => {
        let answer: unknown;
        try {
          answer = await send(form);
        } catch (err) {
          const to = redirectTarget(err);
          if (to !== null) {
            // Stays pending: the page is leaving.
            pageLoad.go(to);
            return;
          }
          busy.current = false;
          setPending(false);
          setCrash(() => {
            throw err;
          });
          return;
        }
        const target = answerTarget(answer);
        if (target !== null) {
          // Stays pending: the page is leaving.
          pageLoad.go(target);
          return;
        }
        busy.current = false;
        setPending(false);
        setDone({ form: element });
      })();
    },
    [send],
  );

  return { onSubmit, pending };
}

/**
 * useActionState for a form, sent with useServerSubmit once React is running.
 * Spread `formProps` onto the <form>; `state` is the action's latest answer.
 */
export function useServerForm<S>(
  action: (prev: S, form: FormData) => Promise<S | { target: string }>,
  initial: S,
): {
  state: S;
  pending: boolean;
  formProps: { action: (form: FormData) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void };
} {
  // Only used before scripts load, when the browser posts the form itself. A
  // native post never gets { target } (it gets the 303), so its state is an S.
  const [nativeState, nativeAction, nativePending] = useActionState(action as (prev: Awaited<S>, form: FormData) => Promise<Awaited<S>>, initial as Awaited<S>);
  const [answer, setAnswer] = useState<{ state: S } | null>(null);
  const state: S = answer ? answer.state : (nativeState as S);

  const send = useCallback(
    async (form: FormData) => {
      const next = await action(state, form);
      // An answer that names the next page isn't shown: the page is leaving.
      if (answerTarget(next) === null) setAnswer({ state: next as S });
      return next;
    },
    [action, state],
  );
  const { onSubmit, pending } = useServerSubmit(send);

  return { state, pending: pending || nativePending, formProps: { action: nativeAction, onSubmit } };
}

/** True while the form around this component is being sent. */
export function useFormPending(): boolean {
  const { pending } = useFormStatus();
  const sending = useContext(PendingContext);
  return pending || sending;
}

/** Lets buttons inside a form sent with these helpers show that it's sending. */
export function FormPending({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>;
}

type PlainFormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & {
  /** Answers with a redirect, { target } or nothing. */
  action: (form: FormData) => Promise<unknown>;
  children: ReactNode;
};

/**
 * A <form> for a server action that answers with a redirect (or nothing).
 * Same element and attributes as before; only how it is sent changes.
 */
export function ActionForm({ action, children, ...rest }: PlainFormProps) {
  const { onSubmit, pending } = useServerSubmit(action);
  return (
    <FormPending pending={pending}>
      <form {...rest} action={action as (form: FormData) => Promise<void>} onSubmit={onSubmit}>
        {children}
      </form>
    </FormPending>
  );
}
