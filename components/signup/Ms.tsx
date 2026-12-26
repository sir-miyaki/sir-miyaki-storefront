// A Material Symbols icon as the sign-up designs (FA-*) draw it, their .ms
// class: 20px, line height 1, outline unless `fill`. No server code here, so
// the sign-up's client forms can use it too.
import styles from "./Signup.module.css";

export function Ms({ name, size = 20, color, fill = false, className }: { name: string; size?: number; color?: string; fill?: boolean; className?: string }) {
  return (
    <span
      className={`material-symbols-outlined ${className ?? ""}`.trim()}
      aria-hidden="true"
      style={{ fontSize: size, lineHeight: 1, color, verticalAlign: "baseline", fontVariationSettings: `'FILL' ${fill ? 1 : 0}` }}
    >
      {name}
    </span>
  );
}

export { styles as signupStyles };
