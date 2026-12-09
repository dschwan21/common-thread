import React from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { Button } from "./Button.js";

export interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title = MESSAGES.states.emptyTitle,
  description = MESSAGES.states.emptyDescription,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cx("ct-card", className)}
      style={{
        padding: "32px 24px",
        textAlign: "center",
        display: "grid",
        justifyItems: "center",
        gap: 10,
      }}
    >
      {icon && (
        <div style={{ color: "var(--ink-muted)" }} aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="ct-card-title" style={{ margin: 0 }}>
        {title}
      </h3>
      <p
        style={{
          margin: 0,
          maxWidth: 420,
          fontSize: "14px",
          color: "var(--ink-muted)",
        }}
      >
        {description}
      </p>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

export interface LoadingStateProps {
  label?: string;
  description?: string;
  lines?: number;
  className?: string;
}

export function LoadingState({
  label = MESSAGES.states.loadingLabel,
  description = MESSAGES.states.loadingDescription,
  lines = 3,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cx("ct-card", className)}
      style={{ padding: 20, display: "grid", gap: 10 }}
    >
      <div
        className="ct-meta-line"
        style={{ display: "flex", alignItems: "center", gap: 8 }}
      >
        <span>{label}</span>
        {description && (
          <span
            style={{
              textTransform: "none",
              letterSpacing: "normal",
              fontWeight: 500,
            }}
          >
            — {description}
          </span>
        )}
      </div>
      {Array.from({ length: Math.max(1, lines) }).map((_, idx) => (
        <div
          key={idx}
          className="ct-skeleton"
          style={{
            height: idx === 0 ? 18 : 13,
            width: idx === lines - 1 ? "64%" : "100%",
          }}
        />
      ))}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  description?: string;
  /** Alias for `description` for caller convenience */
  message?: string;
  details?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = MESSAGES.states.errorTitle,
  description,
  message,
  details,
  onRetry,
  retryLabel = MESSAGES.states.retry,
  className,
}: ErrorStateProps) {
  const resolvedDescription =
    description ?? message ?? MESSAGES.states.errorDescription;
  return (
    <div
      role="alert"
      className={cx("ct-card", className)}
      style={{
        padding: 20,
        borderLeft: "3px solid var(--diff-removed-fg)",
        display: "grid",
        gap: 8,
      }}
    >
      <h3
        className="ct-card-title"
        style={{ margin: 0, color: "var(--diff-removed-fg)" }}
      >
        {title}
      </h3>
      <p style={{ margin: 0, fontSize: "14px", color: "var(--ink)" }}>
        {resolvedDescription}
      </p>
      {details && (
        <pre
          style={{
            margin: 0,
            padding: "8px 10px",
            borderRadius: "var(--radius-sm)",
            background: "var(--diff-removed-bg)",
            color: "var(--diff-removed-fg)",
            fontFamily: "var(--font-mono)",
            fontSize: "12px",
            overflowX: "auto",
          }}
        >
          {details}
        </pre>
      )}
      {onRetry && (
        <div style={{ marginTop: 4 }}>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export interface OfflineBannerProps {
  offline?: boolean;
  title?: string;
  description?: string;
  onReconnect?: () => void;
  className?: string;
}

export function OfflineBanner({
  offline = true,
  title = MESSAGES.states.offlineTitle,
  description = MESSAGES.states.offlineDescription,
  onReconnect,
  className,
}: OfflineBannerProps) {
  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(className)}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 16px",
        background: "var(--diff-removed-bg)",
        color: "var(--diff-removed-fg)",
        borderBottom: "1px solid var(--line)",
        fontFamily: "var(--font-sans)",
        fontSize: "13.5px",
      }}
    >
      <div>
        <strong style={{ fontWeight: 700 }}>{title}. </strong>
        <span>{description}</span>
      </div>
      {onReconnect && (
        <Button variant="secondary" size="sm" onClick={onReconnect}>
          {MESSAGES.states.offlineReconnect}
        </Button>
      )}
    </div>
  );
}
