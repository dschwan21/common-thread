import React from "react";
import { cx } from "../utils.js";

export type GlassPadding = "none" | "sm" | "md" | "lg";

const PADDING_MAP: Record<GlassPadding, string> = {
  none: "0px",
  sm: "12px",
  md: "18px",
  lg: "24px",
};

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: GlassPadding;
  as?: "div" | "aside" | "section" | "header";
}

/**
 * Luminous glass panel surface (`rgba(18, 26, 43, 0.68)`, `backdrop-filter: blur(14px)`,
 * `1px solid rgba(255, 255, 255, 0.12)` in dark / immersive graph surfaces; crisp elevated
 * paper surface in light theme).
 */
export function GlassPanel({
  padding = "md",
  as: Component = "div",
  className,
  style,
  children,
  ...rest
}: GlassPanelProps) {
  return (
    <Component
      className={cx("ct-glass-panel", className)}
      style={{ padding: PADDING_MAP[padding], ...style }}
      {...rest}
    >
      {children}
    </Component>
  );
}
