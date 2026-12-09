"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { StudioTab } from "@common-thread/ui";

export interface StudioScope {
  hubId?: string;
  threadId?: string;
  spaceId?: string;
  label?: string;
}

export interface OpenStudioOptions {
  tab?: StudioTab;
  initialQuery?: string;
  hubId?: string;
  threadId?: string;
  spaceId?: string;
  scopeLabel?: string;
}

export interface StudioContextValue {
  isOpen: boolean;
  activeTab: StudioTab;
  scope: StudioScope;
  initialQuery: string;
  openStudio: (opts?: OpenStudioOptions) => void;
  closeStudio: () => void;
  setActiveTab: (tab: StudioTab) => void;
  setScope: (scope: StudioScope) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("ask");
  const [scope, setScope] = useState<StudioScope>({});
  const [initialQuery, setInitialQuery] = useState("");

  const openStudio = useCallback((opts?: OpenStudioOptions) => {
    if (opts?.tab) setActiveTab(opts.tab);
    if (opts?.initialQuery !== undefined) setInitialQuery(opts.initialQuery);
    if (
      opts?.hubId !== undefined ||
      opts?.threadId !== undefined ||
      opts?.spaceId !== undefined ||
      opts?.scopeLabel !== undefined
    ) {
      setScope({
        hubId: opts.hubId,
        threadId: opts.threadId,
        spaceId: opts.spaceId,
        label: opts.scopeLabel,
      });
    }
    setIsOpen(true);
  }, []);

  const closeStudio = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo<StudioContextValue>(
    () => ({
      isOpen,
      activeTab,
      scope,
      initialQuery,
      openStudio,
      closeStudio,
      setActiveTab,
      setScope,
    }),
    [isOpen, activeTab, scope, initialQuery, openStudio, closeStudio],
  );

  return (
    <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
  );
}

const FALLBACK_STUDIO: StudioContextValue = {
  isOpen: false,
  activeTab: "ask",
  scope: {},
  initialQuery: "",
  openStudio: () => {},
  closeStudio: () => {},
  setActiveTab: () => {},
  setScope: () => {},
};

export function useStudio(): StudioContextValue {
  return useContext(StudioContext) ?? FALLBACK_STUDIO;
}
