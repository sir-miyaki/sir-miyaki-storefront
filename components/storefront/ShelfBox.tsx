// A note box with an icon on a Categories store (step 16, PT-shop's "Tell
// us about your pet once", PT-buyagain's reorder reminder): the icon, a
// title and a line. No hooks, so a server page can draw it.
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import shelf from "./Shelf.module.css";

export function ShelfBox({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className={shelf.box}>
      <SMIcon name={icon} size={20} />
      <span className={shelf.boxText}>
        <span className={shelf.boxTitle}>{title}</span>
        <span className={shelf.boxLine}>{children}</span>
      </span>
    </div>
  );
}
