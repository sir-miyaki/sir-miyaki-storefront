// Sir Miyaki — Material Symbols icon. Ported from designs/components/commerce.jsx.
import type { CSSProperties } from "react";

export interface SMIconProps {
  name: string;
  size?: number;
  color?: string;
  fill?: boolean;
  style?: CSSProperties;
}

export function SMIcon({
  name,
  size = 20,
  color = "currentColor",
  fill = false,
  style = {},
}: SMIconProps) {
  return (
    <span
      className="material-symbols-outlined"
      aria-hidden="true"
      style={{
        fontSize: size,
        color,
        lineHeight: 1,
        verticalAlign: "middle",
        fontVariationSettings: fill ? "'FILL' 1" : "'FILL' 0",
        ...style,
      }}
    >
      {name}
    </span>
  );
}

export default SMIcon;
