// Kgosi — editorial square button with voltage variants.
// Ported from designs/components/commerce.jsx. Client component (hover state).
"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { SMIcon } from "./SMIcon";

export type SMButtonVariant = "solid" | "voltage" | "outline" | "ghost";
export type SMButtonSize = "sm" | "md" | "lg";

export interface SMButtonProps {
  children?: ReactNode;
  variant?: SMButtonVariant;
  size?: SMButtonSize;
  icon?: string;
  iconAfter?: string;
  full?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  style?: CSSProperties;
  /** Renders the same button as a link to this address. */
  href?: string;
  /** Accessible name when the visible text isn't enough. */
  ariaLabel?: string;
}

export function SMButton({
  children,
  variant = "solid",
  size = "md",
  icon,
  iconAfter,
  full = false,
  disabled = false,
  onClick,
  type = "button",
  style = {},
  href,
  ariaLabel,
}: SMButtonProps) {
  const [hover, setHover] = useState(false);

  const base: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    fontFamily: "var(--font-sans)",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    border: "1px solid transparent",
    borderRadius: "var(--radius-md)",
    cursor: disabled ? "not-allowed" : "pointer",
    transition: "all 220ms cubic-bezier(0.4,0,0.2,1)",
    width: full ? "100%" : undefined,
    // min 44px tall (lg=52, md=44, sm=36 keeps prototype parity)
    height: size === "lg" ? 52 : size === "sm" ? 36 : 44,
    padding: size === "lg" ? "0 28px" : size === "sm" ? "0 14px" : "0 22px",
    fontSize: size === "lg" ? 13 : size === "sm" ? 11 : 12,
    opacity: disabled ? 0.4 : 1,
  };

  const variants: Record<SMButtonVariant, CSSProperties> = {
    solid: {
      background: "var(--fg-heading)",
      color: "var(--bg-page)",
      borderColor: "var(--fg-heading)",
    },
    voltage: {
      background: "var(--primary)",
      color: "var(--fg-on-primary)",
      borderColor: "var(--primary)",
    },
    outline: {
      background: "transparent",
      color: "var(--fg-heading)",
      borderColor: "var(--border-strong)",
    },
    ghost: { background: "transparent", color: "var(--fg-body)" },
  };

  const hoverStyles: Record<SMButtonVariant, CSSProperties> = {
    solid: { background: "transparent", color: "var(--fg-heading)" },
    voltage: { background: "var(--primary-hover)", borderColor: "var(--primary-hover)" },
    outline: { borderColor: "var(--fg-heading)", background: "var(--bg-raised)" },
    ghost: { color: "var(--fg-heading)" },
  };
  const hoverStyle = !disabled && hover ? hoverStyles[variant] : {};

  const inner = (
    <>
      {icon && <SMIcon name={icon} size={16} />}
      {children}
      {iconAfter && <SMIcon name={iconAfter} size={16} />}
    </>
  );

  if (href && !disabled) {
    const linkProps = {
      "aria-label": ariaLabel,
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      onClick,
      style: { ...base, textDecoration: "none", ...variants[variant], ...hoverStyle, ...style },
    };
    // Pages on this site go through Next's Link, so they are fetched ahead of
    // the tap; other addresses (mail, phone, other sites, in-page anchors) stay plain.
    return href.startsWith("/") && !href.startsWith("//") ? (
      <Link href={href} {...linkProps}>
        {inner}
      </Link>
    ) : (
      <a href={href} {...linkProps}>
        {inner}
      </a>
    );
  }

  return (
    <button
      type={type}
      aria-label={ariaLabel}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      style={{ ...base, ...variants[variant], ...hoverStyle, ...style }}
    >
      {inner}
    </button>
  );
}

export default SMButton;
