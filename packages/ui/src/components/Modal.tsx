"use client";

import React, { useEffect, useId, useRef } from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { Button } from "./Button.js";
import { GlassPanel } from "./GlassPanel.js";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnBackdrop?: boolean;
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeOnBackdrop = true,
  className,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ct-modal-backdrop"
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <GlassPanel
        padding="none"
        className={cx("ct-modal-dialog", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        style={{ outline: "none" }}
      >
        <div ref={dialogRef} tabIndex={-1} style={{ outline: "none" }}>
          <header
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 id={titleId} className="ct-card-title" style={{ margin: 0, fontSize: "19px" }}>
                {title}
              </h2>
              {description && (
                <p
                  id={descriptionId}
                  style={{
                    margin: "4px 0 0",
                    fontSize: "13.5px",
                    color: "var(--ink-muted)",
                  }}
                >
                  {description}
                </p>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label={MESSAGES.modal.close}
            >
              ×
            </Button>
          </header>

          <div>{children}</div>

          {footer && (
            <footer
              style={{
                marginTop: 18,
                paddingTop: 14,
                borderTop: "1px solid var(--line)",
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
              }}
            >
              {footer}
            </footer>
          )}
        </div>
      </GlassPanel>
    </div>
  );
}
