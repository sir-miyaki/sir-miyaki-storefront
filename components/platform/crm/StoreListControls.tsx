// Search, filters and sorting for the CRM store list. A plain GET form, so
// every view has its own address that can be bookmarked or shared in the team.
import Link from "next/link";
import { ui } from "@/components/platform/AppShell";
import { STORE_KINDS } from "@/lib/dashboard/stores";
import {
  DEMO_FILTERS,
  PLAN_FILTERS,
  SORTS,
  STATUS_FILTERS,
  TRIAL_WINDOWS,
  isFiltered,
  type StoreListParams,
} from "@/lib/crm/list";

type Option = { id: string; label: string };

function Select({ id, name, label, value, anyLabel, options }: {
  id: string;
  name: string;
  label: string;
  value: string;
  anyLabel: string | null;
  options: readonly Option[];
}) {
  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.label}>
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className={ui.select}>
        {anyLabel !== null ? <option value="">{anyLabel}</option> : null}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function StoreListControls({ params }: { params: StoreListParams }) {
  return (
    <form method="get" action="/crm" className={`${ui.stack} ${ui.section}`} role="search" aria-label="Find stores">
      <div className={ui.row}>
        <label htmlFor="crm-q" className={ui.label}>
          Search stores
        </label>
        <input
          id="crm-q"
          name="q"
          type="search"
          defaultValue={params.q}
          maxLength={100}
          placeholder="Name, address or owner email"
          className={ui.input}
          style={{ flex: "1 1 240px" }}
        />
      </div>
      <div className={ui.row}>
        <Select id="crm-status" name="status" label="Status" value={params.status} anyLabel="Any status" options={STATUS_FILTERS} />
        <Select id="crm-plan" name="plan" label="Plan" value={params.plan} anyLabel="Any plan" options={PLAN_FILTERS} />
        <Select
          id="crm-kind"
          name="kind"
          label="What it sells"
          value={params.kind}
          anyLabel="Anything"
          options={STORE_KINDS.map((k) => ({ id: k, label: k }))}
        />
        <Select
          id="crm-trial"
          name="trial"
          label="Trial ends"
          value={params.trial ? String(params.trial) : ""}
          anyLabel="Any time"
          options={TRIAL_WINDOWS.map((d) => ({ id: String(d), label: `Within ${d} days` }))}
        />
        <Select id="crm-demo" name="demo" label="Demo stores" value={params.demo} anyLabel="Show demo stores" options={DEMO_FILTERS} />
        <Select id="crm-sort" name="sort" label="Sort by" value={params.sort} anyLabel={null} options={SORTS} />
      </div>
      <div className={ui.row}>
        <button type="submit" className={ui.btn}>
          Search
        </button>
        {isFiltered(params) || params.sort !== "newest" ? (
          <Link href="/crm" className={ui.small}>
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
