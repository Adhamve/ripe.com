import type { ReactNode } from "react";

export type MarkColor = "yellow" | "orange" | "blue" | "green" | "pink" | "gray";

const colors: Record<MarkColor, string> = {
  yellow: "bg-hl-yellow",
  orange: "bg-hl-orange",
  blue: "bg-hl-blue",
  green: "bg-hl-green",
  pink: "bg-hl-pink",
  gray: "bg-hl-gray",
};

/** A highlighter-marker stroke behind text. The signature element of the Highlighter look. */
export function Mark({
  color = "yellow",
  tilt = -1,
  className = "",
  children,
}: {
  color?: MarkColor;
  tilt?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-block rounded-mark px-2 py-px ${colors[color]} ${className}`}
      style={{ transform: tilt ? `rotate(${tilt}deg)` : undefined }}
    >
      {children}
    </span>
  );
}

export function markColorClass(color: MarkColor) {
  return colors[color];
}

/** The AI's annotations: serif italic in ballpoint blue. */
export function MarginNote({ className = "", children }: { className?: string; children: ReactNode }) {
  return <span className={`font-note text-[17px] leading-snug text-ballpoint italic ${className}`}>{children}</span>;
}
