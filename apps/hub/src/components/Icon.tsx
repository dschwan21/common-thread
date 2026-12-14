import type { SourceType } from "@/lib/types";

const P: Record<string, string> = {
  article: '<path d="M3.5 2.5h9v11h-9z"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>',
  book: '<path d="M2.5 3h4a1.5 1.5 0 0 1 1.5 1.5V13a1.5 1.5 0 0 0-1.5-1.5h-4z"/><path d="M13.5 3h-4A1.5 1.5 0 0 0 8 4.5V13a1.5 1.5 0 0 1 1.5-1.5h4z"/>',
  speech: '<rect x="6" y="2" width="4" height="7" rx="2"/><path d="M4 7.5a4 4 0 0 0 8 0M8 11.5V14M6 14h4"/>',
  video: '<rect x="2" y="3.5" width="12" height="9" rx="1.2"/><path d="M7 6.2v3.6l3-1.8z"/>',
  audio: '<path d="M3 7v2M5.5 5v6M8 2.8v10.4M10.5 4.5v7M13 6.5v3"/>',
  record: '<path d="M4 2h5.5L12 4.5V14H4z"/><path d="M9.5 2v2.5H12M6 8h4M6 10.5h4"/>',
  letter: '<rect x="2" y="3.5" width="12" height="9" rx="1"/><path d="M2.5 4.5L8 9l5.5-4.5"/>',
  post: '<path d="M2.5 3h11v7.5H8.5L5.5 13.5v-3h-3z"/>',
  image: '<rect x="2" y="3" width="12" height="10" rx="1.2"/><path d="M2.5 11.5l3.2-3.2 2.6 2.6 2-2 3.2 3.2"/><circle cx="10.8" cy="6.2" r="1"/>',
  other: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5.5v3M8 10.5v.01"/>',
  arrowLeft: '<path d="M13 8H3M7 4L3 8l4 4"/>',
  arrowRight: '<path d="M3 8h10M9 4l4 4-4 4"/>',
  external: '<path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  pencil: '<path d="M3 13l.7-2.9L10.6 3.2l2.2 2.2-6.9 6.9z"/>',
  up: '<path d="M8 13V3M4 7l4-4 4 4"/>',
  down: '<path d="M8 3v10M4 9l4 4 4-4"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
  door: '<path d="M4 14V2.5h8V14M2.5 14h11"/><circle cx="9.8" cy="8.5" r=".6" fill="currentColor"/>',
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
  thread: '<path d="M3 13C3 3 13 3 13 13"/><circle cx="3" cy="13" r="1.6" fill="currentColor"/><circle cx="13" cy="13" r="1.6" fill="currentColor"/>',
};

export function Icon({ name, size = 16 }: { name: SourceType | keyof typeof P; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: P[name] ?? P.other! }}
    />
  );
}
