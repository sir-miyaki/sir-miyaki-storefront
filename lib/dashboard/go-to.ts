// Where an owner form goes after a server action, for both ways it can be sent.
//
// A press made with scripts is fetched by the browser with Next's next-action
// header. Next's client router doesn't always apply a server action's redirect
// when the same answer revalidates the page and a keyed form remounts (the
// Look, Store details and Delivery e2e failures, docs/playbook/lessons.md), so
// such a call gets the address back in its answer and the form loads it as a
// whole page (components/platform/serverForm.tsx). A native form post, made
// before scripts load, still gets the 303.
import { headers } from "next/headers";
import { redirect } from "next/navigation";

/** The answer a fetched action gives instead of redirecting. */
export type ActionTarget = { target: string };

/** S is the form's own state type: a fetched call answers with only { target },
 *  which the form follows before it reads anything else (useServerSubmit). */
export async function goTo<S extends object = ActionTarget>(target: string): Promise<S & ActionTarget> {
  let fetched: string | null = null;
  try {
    fetched = (await headers()).get("next-action");
  } catch {
    // Outside a request (a direct call in a script or test): a plain redirect.
    fetched = null;
  }
  if (fetched) return { target } as S & ActionTarget;
  redirect(target);
}
