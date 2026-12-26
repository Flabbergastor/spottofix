import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const baseProps: SVGProps<SVGSVGElement> = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.85,
  strokeLinecap: "square",
  strokeLinejoin: "miter",
  "aria-hidden": true,
};

export function CivicRouteMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={36}
      height={36}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      {...props}
    >
      <rect x="2" y="2" width="44" height="44" rx="10" className="fill-[var(--mark-bg)]" />
      <rect
        x="5.5"
        y="5.5"
        width="37"
        height="37"
        rx="7"
        stroke="#F7F5F0"
        strokeOpacity="0.32"
        strokeWidth="1.5"
      />
      <path d="M24 38V23" stroke="#F7F5F0" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M24 23V12.5" stroke="#F7F5F0" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M20.2 15.8L24 11.8L27.8 15.8"
        stroke="#F7F5F0"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 26.5C24 22.5 19.5 21 14.5 19.5"
        stroke="#F7F5F0"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M16.5 16.5L13.2 19.1L15.4 22.7"
        stroke="#F7F5F0"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 26.5C24 22.5 28.5 21 33.5 19.5"
        stroke="#F7F5F0"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M31.5 16.5L34.8 19.1L32.6 22.7"
        stroke="#F7F5F0"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="24"
        cy="25.5"
        r="3.4"
        className="fill-[var(--accent)]"
        stroke="#F7F5F0"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export function IconReport(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 5h16v12H9l-5 4V5z" />
      <path d="M12 8v5" />
      <path d="M9.5 10.5h5" />
    </svg>
  );
}

export function IconMap(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z" />
      <path d="M9 4v14" />
      <path d="M15 6v14" />
    </svg>
  );
}

export function IconInbox(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 5h18v14H3V5z" />
      <path d="M3 13h5l2 2h4l2-2h5" />
    </svg>
  );
}

export function IconCamera(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 7h4l2-2h6l2 2h4v12H3V7z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function IconMic(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="9" y="3" width="6" height="10" rx="3" />
      <path d="M5 11a7 7 0 0014 0" />
      <path d="M12 18v3" />
      <path d="M8 21h8" />
    </svg>
  );
}

export function IconPin(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 21s-6-5.6-6-10a6 6 0 1112 0c0 4.4-6 10-6 10z" />
      <circle cx="12" cy="11" r="2" />
    </svg>
  );
}

export function IconAlert(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3l10 18H2L12 3z" />
      <path d="M12 9v5" />
      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}

export function IconSun(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
    </svg>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M20 14.5A8.5 8.5 0 019.5 4a7 7 0 1010.5 10.5z" />
    </svg>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="8" y="8" width="12" height="12" />
      <path d="M16 8V4H4v12h4" />
    </svg>
  );
}

export function IconUpvote(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 5l7 8h-4.5v6h-5v-6H5l7-8z" />
    </svg>
  );
}

export function IconClose(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}

export function IconLayers(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 13l9 5 9-5" />
    </svg>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4.2-4.2" />
    </svg>
  );
}

export function IconRoute(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 20V8" />
      <path d="M9 11l3-3 3 3" />
      <path d="M12 15c0-3-3.5-4-7-4.5" />
      <path d="M12 15c0-3 3.5-4 7-4.5" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...baseProps} strokeWidth={2.2} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconInstall(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 4v11" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4 19h16" />
    </svg>
  );
}

export function IconDirections(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 2l10 10-10 10L2 12 12 2z" />
      <path d="M9 14v-3h5" />
      <path d="M12 8.5l2.5 2.5-2.5 2.5" />
    </svg>
  );
}

export function IconAdmin(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}
