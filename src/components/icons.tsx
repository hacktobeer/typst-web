type IconProps = { size?: number };

const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function FileIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M5 2.8h6l4 4v10.4H5z" />
      <path d="M11 2.8v4h4" />
    </svg>
  );
}

export function SearchIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <circle cx="8.6" cy="8.6" r="5.1" />
      <path d="m12.4 12.4 4.1 4.1" />
    </svg>
  );
}

export function OutlineIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M3 5h1M3 10h1M3 15h1M7 5h10M7 10h10M7 15h10" />
    </svg>
  );
}

export function IssuesIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <circle cx="10" cy="10" r="7.4" />
      <path d="M10 6.2v4.6" />
      <circle cx="10" cy="13.8" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SettingsIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <circle cx="10" cy="10" r="2.8" />
      <path d="M10 2.4v2M10 15.6v2M2.4 10h2M15.6 10h2M4.6 4.6l1.4 1.4M14 14l1.4 1.4M15.4 4.6 14 6M6 14l-1.4 1.4" />
    </svg>
  );
}

export function LinkIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M8.2 11.8 11.8 8.2" />
      <path d="M7.1 13.7 5.6 15.2a2.8 2.8 0 0 1-4-4l2.8-2.8a2.8 2.8 0 0 1 4 0" />
      <path d="m12.9 6.3 1.5-1.5a2.8 2.8 0 0 1 4 4l-2.8 2.8a2.8 2.8 0 0 1-4 0" />
    </svg>
  );
}

export function HelpIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <circle cx="10" cy="10" r="7.4" />
      <path d="M7.9 7.4a2.2 2.2 0 1 1 3.2 2c-.7.4-1.1.8-1.1 1.7" />
      <circle cx="10" cy="14" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PencilIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="m12.6 3.5 3.9 3.9M4 16l1-4.2L13.4 3a1.6 1.6 0 0 1 2.3 0l1.3 1.3a1.6 1.6 0 0 1 0 2.3L8.2 15z" />
    </svg>
  );
}

export function ShareIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M10 2.8v9.4" />
      <path d="m6.6 5.8 3.4-3 3.4 3" />
      <path d="M4 10.4v5.2h12v-5.2" />
    </svg>
  );
}

export function DownloadIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M10 2.8v9" />
      <path d="m6.6 8.4 3.4 3.4 3.4-3.4" />
      <path d="M4 14.4v2.8h12v-2.8" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 14 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 14 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="m7.5 5 5 5-5 5" />
    </svg>
  );
}

export function CheckIcon({ size = 14 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="m4 10.5 3.5 3.5L16 5" />
    </svg>
  );
}

export function SyncIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M4 7.5A6.3 6.3 0 0 1 15.7 9M16 4.8v4.4h-4.4" />
      <path d="M16 12.5A6.3 6.3 0 0 1 4.3 11M4 15.2v-4.4h4.4" />
    </svg>
  );
}

export function PopupIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M11.8 3.6h4.6v4.6M16.4 3.6l-5.2 5.2" />
      <path d="M8.2 4.4H3.6v12h12v-4.6" />
    </svg>
  );
}

export function CommentIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M3.2 4.2h13.6v9.2H8.4l-3.6 2.8v-2.8H3.2z" />
    </svg>
  );
}

export function ListIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M4 5h.1M4 10h.1M4 15h.1M7 5h9M7 10h9M7 15h9" />
    </svg>
  );
}

export function EnumIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M3.2 4.2h1v3M3 7.2h1.6M6.4 6.4h10M6.4 10.4h10M6.4 14.4h10M3 13.6c0-1 .8-1.4 1.4-.9.6.5.2 1.2-.3 1.7-.4.4-.8.7-1.1 1h2" />
    </svg>
  );
}

export function FitIcon({ size = 18 }: IconProps) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M3.2 7V3.2H7M13 3.2h3.8V7M16.8 13v3.8H13M7 16.8H3.2V13" />
    </svg>
  );
}
