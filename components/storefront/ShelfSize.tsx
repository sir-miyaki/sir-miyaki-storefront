// HD-product's Size and weight row (step 16, approved): the drawing with an
// R5 coin for scale, when the product has one, beside the rows. No hooks, so
// the server draws it and passes it into the product page.
import { specValue, vaseLabel, type SpecRow } from "@/lib/shop/shelf-product";
import styles from "./GroceryProduct.module.css";

function Vase({ height, width }: { height: string; width: string }) {
  return (
    <svg role="img" aria-label={vaseLabel(height, width)} viewBox="0 0 250 230" width={250} height={230} className={styles.sizeSvg}>
      <path d="M86 30 h48 v14 c0 8 26 20 26 52 v96 c0 8 -6 14 -14 14 h-72 c-8 0 -14 -6 -14 -14 v-96 c0 -32 26 -44 26 -52 z" fill="none" stroke="#1E2A24" strokeWidth={1.5} />
      <line x1={186} y1={30} x2={186} y2={206} stroke="#6E746C" strokeWidth={1} />
      <line x1={180} y1={30} x2={192} y2={30} stroke="#6E746C" />
      <line x1={180} y1={206} x2={192} y2={206} stroke="#6E746C" />
      <text x={196} y={122} fontSize={11} fill="#3A4740">
        {height}
      </text>
      <line x1={60} y1={220} x2={160} y2={220} stroke="#6E746C" />
      <line x1={60} y1={214} x2={60} y2={226} stroke="#6E746C" />
      <line x1={160} y1={214} x2={160} y2={226} stroke="#6E746C" />
      <text x={92} y={214} fontSize={11} fill="#3A4740">
        {width}
      </text>
      <circle cx={38} cy={196} r={10} fill="none" stroke="#B8954F" strokeWidth={1.2} />
      <text x={18} y={180} fontSize={9} fill="#6E746C">
        R5 coin
      </text>
    </svg>
  );
}

export function ShelfSize({ rows, drawing }: { rows: SpecRow[]; drawing: string }) {
  const height = specValue(rows, "Height");
  const width = specValue(rows, "Width");
  return (
    <div className={styles.sizeWrap}>
      {drawing === "vase" && height && width ? <Vase height={height} width={width} /> : null}
      <div className={styles.sizeTable}>
        <table>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
