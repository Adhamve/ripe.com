"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SECTIONS } from "@/lib/playbook/registry";

export function PlaybookNav({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/w/${slug}/playbook`;
  const links = [
    { href: base, label: "Overview" },
    { href: `${base}/sources`, label: "Sources" },
    { href: `${base}/interview`, label: "Interview" },
    ...SECTIONS.map((s) => ({ href: `${base}/${s.key}`, label: s.title })),
  ];
  return (
    <nav aria-label="Playbook" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 px-1 pb-1">
        {links.map((l, i) => {
          const active = pathname === l.href;
          return (
            <li key={l.href} className={i === 3 ? "ml-3 border-l border-line pl-3" : ""}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-9 items-center rounded-lg px-3 text-sm ${
                  active ? "bg-ink font-semibold text-white" : "font-medium text-ink-soft hover:bg-paper hover:text-ink"
                }`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
