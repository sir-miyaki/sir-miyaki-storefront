"use client";
// Add product and Edit product as drawn (FD-form, FD-uploading, FD-missing,
// FD-edit, phone and computer). Photos go up one by one as soon as they are
// chosen or dropped, each tile showing its bar until it is kept (FD-uploading);
// the form sends the kept photos' addresses, the first one the cover. A failed
// save keeps what was typed and marks the fields (FD-missing).
import { useActionState, useRef, useState, type DragEvent } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import type { FormState } from "@/lib/dashboard/forms";
import { MAX_PHOTOS, PHOTO_ACCEPT, PHOTO_MAX_BYTES } from "@/lib/dashboard/photo-check";
import { fixCount, PRODUCT_WORDS as W, wasPrice } from "@/lib/dashboard/product-words";
import styles from "./Products.module.css";

export interface ProductFormValues {
  name: string;
  description: string;
  price: string;
  stock: string;
  sizes: string;
  active: boolean;
  photos: string[];
}

export const EMPTY_PRODUCT: ProductFormValues = { name: "", description: "", price: "", stock: "", sizes: "", active: true, photos: [] };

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
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: ProductFormValues;
  /** Edit product: the saved price ("R380"), shown as "Was R380." once the box differs. */
  savedPriceText?: string;
  submitLabel: string;
  cancelHref: string;
  /** Edit product: FD-delete's dialog. */
  deleteHref?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {} as FormState);
  const v = state.values;
  const [tiles, setTiles] = useState<Tile[]>(() => initial.photos.map((url, i) => ({ key: i, url, progress: 1 })));
  const nextKey = useRef(initial.photos.length);
  const [over, setOver] = useState(false);
  const [price, setPrice] = useState(initial.price);
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;

  function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    const room = MAX_PHOTOS - tiles.length;
    for (const file of Array.from(files).slice(0, Math.max(0, room))) {
      const key = nextKey.current++;
      setTiles((t) => [...t, { key, url: null, progress: 0 }]);
      void uploadPhoto(slug, file, (p) => setTiles((t) => t.map((x) => (x.key === key ? { ...x, progress: p } : x)))).then((url) =>
        // A file that can't be used leaves no tile.
        setTiles((t) => (url ? t.map((x) => (x.key === key ? { ...x, url, progress: 1 } : x)) : t.filter((x) => x.key !== key))),
      );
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
  const showWas = savedPriceText !== undefined && price.trim() !== "" && price.trim() !== savedPriceText;

  return (
    <form
      action={formAction}
      className={styles.form}
      noValidate
      onSubmit={(e) => {
        // Photos still going up would be left off: wait for their bars.
        if (uploading) e.preventDefault();
      }}
    >
      {errorCount > 0 || state.message ? (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <div className={styles.bannerText}>
            <span className={styles.bannerTitle}>{errorCount > 0 ? fixCount(errorCount) : state.message}</span>
            {errors.name === W.nameMissing && errors.price === W.priceMissing ? <span className={styles.bannerLine}>{W.bothMissing}</span> : null}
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
              {err("stock")}
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor="pf-sizes">{W.sizes}</label>
            <span className={styles.selectWrap}>
              <input
                id="pf-sizes"
              name="sizes"
                type="text"
                maxLength={300}
                defaultValue={val("sizes", initial.sizes)}
                className={`${styles.input} ${styles.selectInput}${bad("sizes")}`}
                aria-invalid={errors.sizes ? true : undefined}
                aria-describedby={errors.sizes ? "sizes-error" : undefined}
              />
              <span className={styles.selectIcon}>
                <SMIcon name="expand_more" />
              </span>
            </span>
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
