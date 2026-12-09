// Design tokens, typography scale, subject color + dash-pattern resolver, WCAG contrast helpers
export {
  LIGHT_TOKENS,
  DARK_TOKENS,
  THEME_TOKENS,
  TYPOGRAPHY_TOKENS,
  VOICE_TYPOGRAPHY,
  ENTRY_KIND_SHAPES,
  SUBJECT_LABELS,
  SUBJECT_DASH_PATTERNS,
  SURFACE_TOKENS,
  resolveSubjectVisual,
  getSubjectColor,
  parseColor,
  compositeOver,
  relativeLuminance,
  contrastRatio,
  meetsWcagAA,
  meetsWcagAAA,
  type ResolvedTheme,
  type ThemeMode,
  type SurfaceMode,
  type ThemeTokenMap,
  type SubjectDashPattern,
  type ResolvedSubjectVisual,
  type RgbaColor,
} from "./tokens.js";

// Centralized message catalog
export {
  MESSAGES,
  formatMessage,
  type MessageCatalog,
} from "./messages.js";

// Utilities
export { cx } from "./utils.js";

// Components
export {
  ThemeProvider,
  useTheme,
  type ThemeContextValue,
  type ThemeProviderProps,
} from "./components/ThemeProvider.js";

export {
  Button,
  type ButtonProps,
  type ButtonVariant,
  type ButtonSize,
} from "./components/Button.js";

export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedOption,
} from "./components/SegmentedControl.js";

export {
  Badge,
  type BadgeProps,
  type BadgeVariant,
} from "./components/Badge.js";

export {
  Card,
  type CardProps,
  type CardPadding,
} from "./components/Card.js";

export {
  GlassPanel,
  type GlassPanelProps,
  type GlassPadding,
} from "./components/GlassPanel.js";

export {
  Breadcrumb,
  type BreadcrumbProps,
  type BreadcrumbItem,
} from "./components/Breadcrumb.js";

export {
  VoiceBlock,
  type VoiceBlockProps,
  type VoiceKind,
  type SourceQuoteScale,
} from "./components/VoiceBlock.js";

export {
  EntryKindIcon,
  type EntryKindIconProps,
} from "./components/EntryKindIcon.js";

export {
  SymbolKey,
  type SymbolKeyProps,
  type SymbolKeyVariant,
} from "./components/SymbolKey.js";

export {
  RailStop,
  type RailStopProps,
  type RailStopKind,
} from "./components/RailStop.js";

export {
  SearchBar,
  type SearchBarProps,
  type SearchBarMode,
} from "./components/SearchBar.js";

export {
  StudioDrawer,
  type StudioDrawerProps,
  type StudioTab,
} from "./components/StudioDrawer.js";

export {
  EmptyState,
  LoadingState,
  ErrorState,
  OfflineBanner,
  type EmptyStateProps,
  type LoadingStateProps,
  type ErrorStateProps,
  type OfflineBannerProps,
} from "./components/FeedbackStates.js";

export {
  Modal,
  type ModalProps,
} from "./components/Modal.js";
