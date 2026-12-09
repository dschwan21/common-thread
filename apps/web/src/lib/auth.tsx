"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Space, SpaceRole, User } from "@common-thread/schema";
import { ApiError, apiFetch } from "./api";

export interface AuthSpaceMembership {
  space: Space;
  role: SpaceRole;
}

export interface MagicLinkResponse {
  ok: boolean;
  email: string;
  dev_token?: string;
  callback_url?: string;
}

export interface AuthContextValue {
  user: User | null;
  spaces: AuthSpaceMembership[];
  loading: boolean;
  refresh: () => Promise<void>;
  devLogin: (handle: string) => Promise<void>;
  requestMagicLink: (email: string) => Promise<MagicLinkResponse>;
  verifyMagicLink: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  authModalOpen: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthMeResponse {
  user: User;
  spaces: AuthSpaceMembership[];
  token?: string;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [spaces, setSpaces] = useState<AuthSpaceMembership[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<AuthMeResponse>("/v1/me");
      setUser(data.user);
      setSpaces(data.spaces);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setSpaces([]);
      } else {
        setUser(null);
        setSpaces([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const devLogin = useCallback(async (handle: string) => {
    setLoading(true);
    try {
      const data = await apiFetch<AuthMeResponse>("/v1/auth/dev-login", {
        method: "POST",
        body: JSON.stringify({ handle }),
      });
      setUser(data.user);
      setSpaces(data.spaces);
      setAuthModalOpen(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const requestMagicLink = useCallback(
    async (email: string): Promise<MagicLinkResponse> => {
      return apiFetch<MagicLinkResponse>("/v1/auth/magic-link", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
    },
    [],
  );

  const verifyMagicLink = useCallback(async (token: string) => {
    setLoading(true);
    try {
      const data = await apiFetch<AuthMeResponse>("/v1/auth/callback", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      setUser(data.user);
      setSpaces(data.spaces);
      setAuthModalOpen(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setLoading(true);
    try {
      await apiFetch("/v1/auth/logout", { method: "POST" });
    } catch {
      // Clear local state regardless of transient network error
    } finally {
      setUser(null);
      setSpaces([]);
      setLoading(false);
    }
  }, []);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      spaces,
      loading,
      refresh,
      devLogin,
      requestMagicLink,
      verifyMagicLink,
      logout,
      openAuthModal,
      closeAuthModal,
      authModalOpen,
    }),
    [
      user,
      spaces,
      loading,
      refresh,
      devLogin,
      requestMagicLink,
      verifyMagicLink,
      logout,
      openAuthModal,
      closeAuthModal,
      authModalOpen,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const FALLBACK_AUTH: AuthContextValue = {
  user: null,
  spaces: [],
  loading: false,
  refresh: async () => {},
  devLogin: async () => {},
  requestMagicLink: async (email) => ({ ok: false, email }),
  verifyMagicLink: async () => {},
  logout: async () => {},
  openAuthModal: () => {},
  closeAuthModal: () => {},
  authModalOpen: false,
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? FALLBACK_AUTH;
}
