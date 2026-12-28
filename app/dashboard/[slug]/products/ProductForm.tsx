"use client";
// Add product and Edit product as drawn (FD-form, FD-uploading, FD-missing,
// FD-edit, phone and computer). Photos go up one by one as soon as they are
// chosen or dropped, each tile showing its bar until it is kept (FD-uploading);
// the form sends the kept photos' addresses, the first one the cover. A failed
// save keeps what was typed and marks the fields (FD-missing).
import { useRef, useState, type DragEvent } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import type { FormState } from "@/lib/dashboard/forms";
import { MAX_PHOTOS, PHOTO_ACCEPT, PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/dashboard/photo-check";
import { fixCount, fromSizes, photoRefused, PRODUCT_WORDS as W, SIZE_CHOICES, sizeStockLabel, wasPrice } from "@/lib/dashboard/product-words";
import styles from "./Products.module.css";

export interface ProductFormValues {
  name: string;
  description: string;
  price: string;
  stock: string;
  /** "S: 6" per line, one line per ticked size. */
  sizes: string;
  active: boolean;
  photos: string[];
}

export const EMPTY_PRODUCT: ProductFormValues = { name: "", description: "", price: "", stock: "", sizes: "", active: true, photos: [] };

type SizeRow = { label: string; on: boolean; stock: string };

/** "S: 6" lines -> the drawn rows: S to XXL, then any other size the product already has. */
export function sizeRows(lines: string): SizeRow[] {
  const had = new Map<string, string>();
  for (const line of lines.split(/\r?\n/)) {
    const m = /^(.+?)\s*:\s*(.*)$/.exec(line.trim());
    if (m) had.set(m[1].trim(), m[2].trim());
  }
  const labels = [...SIZE_CHOICES, ...[...had.keys()].filter((l) => !(SIZE_CHOICES as readonly string[]).includes(l))];
  return labels.map((label) => ({ label, on: had.has(label), stock: had.get(label) ?? "" }));
}

/** The ticked rows as the form sends them. A blank stock box is 0. */
export function sizeLines(rows: SizeRow[]): string {
  return rows
    .filter((r) => r.on)
    .map((r) => `${r.label}: ${r.stock.trim() || "0"}`)
    .join("\n");
}

/** The Stock box's total while sizes are ticked (boxes that aren't whole numbers count 0). */
export function sizeTotal(rows: SizeRow[]): number {
  return rows.filter((r) => r.on).reduce((s, r) => s + (/^\d{1,6}$/.test(r.stock.trim()) ? Number(r.stock.trim()) : 0), 0);
}

/** Moves one item in a list by one place; out of range leaves it as it was. */
export function moveItem<T>(list: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

type Tile = { key: number; url: string | null; progress: number };

/** Sends one photo to the store's photo route; resolves with its address, or null. */
export function uploadPhoto(slug: string, file: File, onProgress: (share: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    if (file.size === 0 || file.size >= PHOTO_MAX_BYTES) return resolve(null);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/dashboard/${slug}/products/photos`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as { url?: unknown };
        resolve(xhr.status === 200 && typeof body.url === "string" ? body.url : null);
      } catch {
        resolve(null);
      }
    };
    xhr.onerror = () => resolve(null);
    xhr.send(file);
  });
}

export function ProductForm({
  slug,
  action,
  initial,
  savedPriceText,
  submitLabel,
  cancelHref,
  deleteHref,
}: {
  slug: string;
  action: (prev: FormState, form: FormData) => Promise<FormState | { target: string }>;
  initial: ProductFormValues;
  /** Edit product: the saved price ("R380"), shown as "Was R380." once the box differs. */
  savedPriceText?: string;
  submitLabel: string;
  cancelHref: string;
  /** Edit product: FD-delete's dialog. */
  deleteHref?: string;
}) {
  const { state, pending, formProps } = useServerForm(action, {} as FormState);
  const v = state.values;
  const [tiles, setTiles] = useState<Tile[]>(() => initial.photos.map((url, i) => ({ key: i, url, progress: 1 })));
  const nextKey = useRef(initial.photos.length);
  const [over, setOver] = useState(false);
  const [price, setPrice] = useState(initial.price);
  const [sizes, setSizes] = useState<SizeRow[]>(() => sizeRows(initial.sizes));
  const [sizesOpen, setSizesOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;

  function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    const room = MAX_PHOTOS - tiles.length;
    setRefused(null);
    for (const file of Array.from(files).slice(0, Math.max(0, room))) {
      if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) {
        setRefused(file.name);
        continue;
      }
      const key = nextKey.current++;
      setTiles((t) => [...t, { key, url: null, progress: 0 }]);
      void uploadPhoto(slug, file, (p) => setTiles((t) => t.map((x) => (x.key === key ? { ...x, progress: p } : x)))).then((url) => {
        // A file that can't be used leaves no tile, and its name in the red line (FD-photos-error).
        if (!url) setRefused(file.name);
        setTiles((t) => (url ? t.map((x) => (x.key === key ? { ...x, url, progress: 1 } : x)) : t.filter((x) => x.key !== key)));
      });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    addFiles(e.dataTransfer.files);
  }

  const uploading = tiles.some((t) => t.url === null);
  const kept = tiles.filter((t) => t.url !== null).map((t) => t.url as string);
  const err = (name: string) =>
    errors[name] ? (
      <span role="alert" className={styles.error} id={`${name}-error`}>
        <SMIcon name="error" size={16} />
        {errors[name]}
      </span>
    ) : null;
  const bad = (name: string) => (errors[name] ? ` ${styles.bad}` : "");
  const val = (name: keyof ProductFormValues, fallback: string) => (v ? (v[name] ?? "") : fallback);
  const active = v ? v.active === "on" : initial.active;
  const ticked = sizes.filter((r) => r.on);
  const missingLine =
    errors.name === W.nameMissing && errors.price === W.priceMissing
      ? W.bothMissing
      : errors.name === W.nameMissing
        ? W.nameOnlyMissing
        : errors.price === W.priceMissing
          ? W.priceOnlyMissing
          : null;
  const showWas = savedPriceText !== undefined && price.trim() !== "" && price.trim() !== savedPriceText;

  return (
    <form
      action={formProps.action}
      className={styles.form}
      noValidate
      onSubmit={(e) => {
        // Photos still going up would be left off: wait for their bars.
        if (uploading) {
          e.preventDefault();
          return;
        }
        formProps.onSubmit(e);
      }}
    >
      {errorCount > 0 || state.message ? (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <div className={styles.bannerText}>
            <span className={styles.bannerTitle}>{errorCount > 0 ? fixCount(errorCount) : state.message}</span>
            {errorCount > 0 && missingLine ? <span className={styles.bannerLine}>{missingLine}</span> : null}
          </div>
        </div>
      ) : null}
      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="photos-h">
          <div className={styles.panelHead}>
            <h2 id="photos-h" className={styles.h2}>
              {W.photos}
            </h2>
          </div>
          <input type="hidden" name="photos" value={kept.join("\n")} />
          {tiles.length === 0 ? (
            <div
              className={`${styles.drop}${over ? ` ${styles.dropOver}` : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={onDrop}
            >
              <SMIcon name="add_photo_alternate" size={36} style={{ color: "#A8874A" }} />
              <span className={styles.dropTitle}>{W.addPhotos}</span>
              <span className={styles.dropLine}>{W.dropLine}</span>
              <label className={`${ownerStyles.btn} ${ownerStyles.btnQuiet} ${styles.choose}`}>
                {W.choosePhotos}
                <input className={styles.file} type="file" accept={PHOTO_ACCEPT} multiple onChange={(e) => addFiles(e.currentTarget.files)} />
              </label>
            </div>
          ) : (
            <div className={styles.tiles} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              {tiles.map((t, i) => (
                <div
                  key={t.key}
                  role="img"
                  aria-label={t.url === null ? `Photo ${i + 1}, uploading` : `Photo ${i + 1}`}
                  className={styles.tile}
                >
                  {t.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.url} alt="" className={styles.tileImg} />
                  ) : null}
                  {i === 0 && t.url ? <span className={styles.cover}>{W.cover}</span> : null}
                  {t.url ? (
                    <span className={styles.tileTools}>
                      <button
                        type="button"
                        aria-label={W.moveLeft}
                        disabled={i === 0}
                        className={styles.tool}
                        onClick={() => setTiles((list) => moveItem(list, i, -1))}
                      >
                        <SMIcon name="arrow_back" size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label={W.moveRight}
                        disabled={i === tiles.length - 1}
                        className={styles.tool}
                        onClick={() => setTiles((list) => moveItem(list, i, 1))}
                      >
                        <SMIcon name="arrow_forward" size={18} />
                      </button>
                      <button type="button" aria-label={W.removePhoto} className={styles.tool} onClick={() => setTiles((list) => list.filter((x) => x.key !== t.key))}>
                        <SMIcon name="close" size={18} />
                      </button>
                    </span>
                  ) : null}
                  {t.url === null ? (
                    <div className={styles.bar}>
                      <div className={styles.barFill} style={{ width: `${Math.round(t.progress * 100)}%` }} />
                    </div>
                  ) : null}
                </div>
              ))}
              {tiles.length < MAX_PHOTOS ? (
                <label className={styles.more} aria-label={W.addMorePhotos}>
                  <SMIcon name="add" />
                  <input className={styles.file} type="file" accept={PHOTO_ACCEPT} multiple onChange={(e) => addFiles(e.currentTarget.files)} />
                </label>
              ) : null}
            </div>
          )}
          {refused ? (
            <span role="alert" className={styles.error}>
              <SMIcon name="error" size={16} />
              {photoRefused(refused.slice(0, 80))}
            </span>
          ) : null}
          {err("photos")}
        </section>

        <section className={styles.panel} aria-labelledby="details-h">
          <div className={styles.panelHead}>
            <h2 id="details-h" className={styles.h2}>
              {W.details}
            </h2>
          </div>
          <div className={styles.field}>
            <label htmlFor="pf-name">{W.name}</label>
            <input
              id="pf-name"
              name="name"
              type="text"
              maxLength={200}
              defaultValue={val("name", initial.name)}
              className={`${styles.input}${bad("name")}`}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "name-error" : undefined}
            />
            {err("name")}
          </div>
          <div className={styles.field}>
            <label htmlFor="pf-description">{W.description}</label>
            <textarea
              id="pf-description"
              name="description"
              rows={4}
              maxLength={5000}
              defaultValue={val("description", initial.description)}
              className={`${styles.input} ${styles.area}${bad("description")}`}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? "description-error" : undefined}
            />
            {err("description")}
          </div>
          <div className={styles.pair}>
            <div className={styles.field}>
              <label htmlFor="pf-price">{W.price}</label>
              <input
                id="pf-price"
              name="price"
                type="text"
                inputMode="decimal"
                maxLength={20}
                defaultValue={val("price", initial.price)}
                onChange={(e) => setPrice(e.currentTarget.value)}
                className={`${styles.input} ${styles.mono}${bad("price")}`}
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={errors.price ? "price-error" : undefined}
              />
              {showWas ? <span className={styles.hint}>{wasPrice(savedPriceText)}</span> : null}
              {err("price")}
            </div>
            <div className={styles.field}>
              <label htmlFor="pf-stock">{W.stock}</label>
              {ticked.length > 0 && sizesOpen ? (
                <span id="pf-stock" className={`${styles.input} ${styles.mono} ${styles.readout}`}>
                  {fromSizes(sizeTotal(sizes))}
                </span>
              ) : ticked.length > 0 ? (
                // Closed sizes (FD-edit-hidden): the box shows the sizes' total and can't be typed in.
                <input id="pf-stock" type="text" readOnly value={String(sizeTotal(sizes))} className={`${styles.input} ${styles.mono}`} />
              ) : (
                <input
                  id="pf-stock"
                  name="stock"
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  defaultValue={val("stock", initial.stock)}
                  className={`${styles.input} ${styles.mono}${bad("stock")}`}
                  aria-invalid={errors.stock ? true : undefined}
                  aria-describedby={errors.stock ? "stock-error" : undefined}
                />
              )}
              {err("stock")}
            </div>
          </div>
          <div className={styles.field}>
            <span id="pf-sizes-label">{W.sizes}</span>
            <input type="hidden" name="sizes" value={sizeLines(sizes)} />
            {/* Stock as it was when the form opened, so a save changes only what the owner changed. */}
            <input type="hidden" name="sizesBase" value={initial.sizes} />
            <input type="hidden" name="stockBase" value={initial.stock} />
            <div className={`${styles.sizes}${sizesOpen ? ` ${styles.sizesOpen}` : ""}${bad("sizes")}`}>
              <button
                type="button"
                aria-expanded={sizesOpen}
                aria-labelledby="pf-sizes-label pf-sizes-now"
                className={styles.sizesButton}
                onClick={() => setSizesOpen((o) => !o)}
              >
                <span id="pf-sizes-now">{ticked.map((r) => r.label).join(", ")}</span>
                <SMIcon name={sizesOpen ? "expand_less" : "expand_more"} />
              </button>
              {sizesOpen ? (
                <div className={styles.sizeList}>
                  {sizes.map((r, i) => (
                    <div key={r.label} className={styles.sizeRow}>
                      <label className={styles.sizeTick}>
                        <input
                          type="checkbox"
                          checked={r.on}
                          className={styles.checkInput}
                          onChange={(e) => {
                            const on = e.currentTarget.checked;
                            setSizes((list) => list.map((x, j) => (j === i ? { ...x, on } : x)));
                          }}
                        />
                        <span className={styles.checkOn}>
                          <SMIcon name="check_box" fill />
                        </span>
                        <span className={styles.checkOff}>
                          <SMIcon name="check_box_outline_blank" />
                        </span>
                        <span className={r.on ? styles.sizeName : `${styles.sizeName} ${styles.sizeNameOff}`}>{r.label}</span>
                      </label>
                      {r.on ? (
                        <label className={styles.sizeStock}>
                          {W.stock}
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={r.stock}
                            aria-label={sizeStockLabel(r.label)}
                            className={`${styles.input} ${styles.mono} ${styles.sizeStockInput}`}
                            onChange={(e) => {
                              const stock = e.currentTarget.value;
                              setSizes((list) => list.map((x, j) => (j === i ? { ...x, stock } : x)));
                            }}
                          />
                        </label>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            {sizesOpen ? <span className={styles.sizesHint}>{W.sizesHint}</span> : null}
            {err("sizes")}
          </div>
          <label className={styles.check}>
            <input type="checkbox" name="active" defaultChecked={active} className={styles.checkInput} />
            <span className={styles.checkOn}>
              <SMIcon name="check_box" fill />
            </span>
            <span className={styles.checkOff}>
              <SMIcon name="check_box_outline_blank" />
            </span>
            <span>{W.show}</span>
          </label>
        </section>
      </div>
      <div className={styles.row}>
        <button type="submit" disabled={pending} className={`${ownerStyles.btn} ${ownerStyles.btnMain}`}>
          {submitLabel}
        </button>
        <a href={cancelHref} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
          {W.cancel}
        </a>
        {deleteHref ? (
          <a href={deleteHref} className={`${ownerStyles.btn} ${styles.btnDanger}`}>
            <SMIcon name="delete" />
            {W.delete}
          </a>
        ) : null}
      </div>
    </form>
  );
}
