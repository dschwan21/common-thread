"use client";

import React, { useState } from "react";
import { Badge, Button, Modal } from "@common-thread/ui";
import { useAuth } from "@/lib/auth";

const DEV_ACCOUNTS = [
  {
    handle: "maya",
    name: "Maya Chen",
    role: "Owner · civic-record (sees drafts & Housing policy)",
  },
  {
    handle: "contributor",
    name: "Jordan Patel",
    role: "Editor · civic-record",
  },
  {
    handle: "elena",
    name: "Elena Vance",
    role: "Owner · policy-desk (responder with Reply Flag)",
  },
  {
    handle: "sam",
    name: "Sam Rivera",
    role: "Owner · sam-notes (reader & responder)",
  },
] as const;

export function AuthModal() {
  const {
    user,
    authModalOpen,
    closeAuthModal,
    devLogin,
    requestMagicLink,
    verifyMagicLink,
    logout,
    loading,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!email.trim()) return;
    try {
      const res = await requestMagicLink(email.trim());
      setStatusMsg(`Magic link sent to ${res.email}.`);
      setDevToken(res.dev_token ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not send magic link.");
    }
  };

  return (
    <Modal
      open={authModalOpen}
      onClose={closeAuthModal}
      title={user ? `Signed in as ${user.display_name}` : "Sign in to Common Thread"}
      description="Switch seeded accounts for local verification or sign in via email magic link."
      footer={
        user ? (
          <Button variant="secondary" onClick={() => void logout()}>
            Sign out
          </Button>
        ) : undefined
      }
    >
      <div style={{ display: "grid", gap: 18 }}>
        {/* One-click Dev Account Switcher */}
        <section>
          <div className="ct-section-label" style={{ marginBottom: 8 }}>
            Quick Dev Account Switcher
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {DEV_ACCOUNTS.map((acct) => {
              const isActive =
                user?.handle === acct.handle ||
                (acct.handle === "maya" && user?.handle === "mayachen") ||
                (acct.handle === "elena" && user?.handle === "elenavance") ||
                (acct.handle === "sam" && user?.handle === "samrivera") ||
                (acct.handle === "contributor" && user?.handle === "jordanpatel");
              return (
                <button
                  key={acct.handle}
                  type="button"
                  disabled={loading}
                  onClick={() => void devLogin(acct.handle)}
                  className="ct-card ct-focusable"
                  style={{
                    padding: "10px 14px",
                    textAlign: "left",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    borderColor: isActive ? "var(--ink)" : undefined,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "14px" }}>
                      {acct.name}
                    </div>
                    <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                      {acct.role}
                    </div>
                  </div>
                  {isActive ? (
                    <Badge variant="ink">Active</Badge>
                  ) : (
                    <Badge variant="neutral">Switch</Badge>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Email Magic Link */}
        <section
          style={{
            paddingTop: 14,
            borderTop: "1px solid var(--line)",
          }}
        >
          <div className="ct-section-label" style={{ marginBottom: 8 }}>
            Email Magic Link
          </div>
          <form onSubmit={handleMagicLink} style={{ display: "flex", gap: 8 }}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maya@civicrecord.org"
              aria-label="Email address"
              className="ct-focusable"
              style={{
                flex: 1,
                padding: "8px 12px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--surface-1-border)",
                background: "var(--surface-1)",
                color: "var(--ink)",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
              }}
            />
            <Button type="submit" variant="primary" size="md" loading={loading}>
              Send link
            </Button>
          </form>

          {statusMsg && (
            <div
              style={{
                marginTop: 10,
                fontSize: "13px",
                color: "var(--diff-added-fg)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span>{statusMsg}</span>
              {devToken && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void verifyMagicLink(devToken)}
                >
                  Complete sign-in
                </Button>
              )}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              style={{
                marginTop: 8,
                fontSize: "13px",
                color: "var(--diff-removed-fg)",
              }}
            >
              {errorMsg}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
