import React from "react";
import { cx } from "../utils.js";

export type CardPadding = "none" | "sm" | "md" | "lg";

const PADDING_MAP: Record<CardPadding, string> = {
  none: "0px",
  sm: "12px",
  md: "18px",
  lg: "24px",
};

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  as?: "div" | "article" | "section" | "aside";
}

export function Card({
  padding = "md",
  as: Component = "div",
  className,
  style,
  children,
  ...rest
}: CardProps) {
  return (
    <Component
      className={cx("ct-card", className)}
      style={{ padding: PADDING_MAP[padding], ...style }}
      {...rest}
    >
      {children}
    </Component>
  );
}
