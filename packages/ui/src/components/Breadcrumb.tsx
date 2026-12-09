import React from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";

export interface BreadcrumbItem {
  id?: string;
  label: string;
  href?: string;
  onClick?: () => void;
  /** Optional kind hint (e.g., 'space' | 'hub' | 'child-hub' | 'thread') */
  kind?: "space" | "hub" | "child-hub" | "thread";
}

export interface BreadcrumbProps {
  items: readonly BreadcrumbItem[];
  ariaLabel?: string;
  /** Optional custom link renderer (e.g. Next.js Link) */
  renderLink?: (
    item: BreadcrumbItem,
    props: { className: string; children: React.ReactNode },
  ) => React.ReactNode;
  className?: string;
}

export function Breadcrumb({
  items,
  ariaLabel = MESSAGES.nav.breadcrumbLabel,
  renderLink,
  className,
}: BreadcrumbProps) {
  if (items.length === 0) return null;

  return (
    <nav aria-label={ariaLabel} className={cx(className)}>
      <ol
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          listStyle: "none",
          margin: 0,
          padding: 0,
          fontFamily: "var(--font-sans)",
          fontSize: "13px",
          fontWeight: 600,
        }}
      >
        {items.map((item, idx) => {
          const isCurrent = idx === items.length - 1;
          const linkClass = "ct-focusable";

          let content: React.ReactNode;
          if (isCurrent) {
            content = (
              <span
                aria-current="page"
                style={{ color: "var(--ink)", fontWeight: 700 }}
              >
                {item.label}
              </span>
            );
          } else if (renderLink && item.href) {
            content = renderLink(item, {
              className: linkClass,
              children: item.label,
            });
          } else if (item.href) {
            content = (
              <a
                href={item.href}
                onClick={item.onClick}
                className={linkClass}
                style={{
                  color: "var(--ink-muted)",
                  textDecoration: "none",
                }}
              >
                {item.label}
              </a>
            );
          } else if (item.onClick) {
            content = (
              <button
                type="button"
                onClick={item.onClick}
                className={linkClass}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "var(--ink-muted)",
                  font: "inherit",
                }}
              >
                {item.label}
              </button>
            );
          } else {
            content = (
              <span style={{ color: "var(--ink-muted)" }}>{item.label}</span>
            );
          }

          return (
            <li
              key={item.id ?? `${idx}-${item.label}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {idx > 0 && (
                <span aria-hidden="true" style={{ color: "var(--ink-faint)" }}>
                  /
                </span>
              )}
              {content}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
