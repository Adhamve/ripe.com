"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, Wordmark } from "@/components/ui/misc";
import { authClient } from "@/lib/auth-client";
import { ROLE_INFO, isRoleName } from "@/lib/permissions";

type Props = {
  slug: string;
  workspaceName: string;
  orgName: string;
  plan: "individual" | "team";
  role: string;
  userName: string;
  workspaces: { id: string; name: string; slug: string }[];
};

const WORK = [
  { href: "today", label: "Today" },
  { href: "board", label: "Call board" },
  { href: "people", label: "People" },
  { href: "pipeline", label: "Pipeline" },
  { href: "inbox", label: "Inbox" },
  { href: "campaigns", label: "Campaigns" },
  { href: "playbook", label: "Playbook" },
  { href: "reports", label: "Reports" },
];

export function Sidebar({ slug, workspaceName, orgName, plan, role, userName, workspaces }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const base = `/w/${slug}`;
  const firstRole = role.split(",")[0];
  const roleLabel = isRoleName(firstRole) ? ROLE_INFO[firstRole].label : firstRole;
  const isTeam = plan === "team";

  const settings = [
    ...(isTeam ? [{ href: "settings/members", label: "Members" }] : []),
    { href: "settings/mailboxes", label: "Mailboxes" },
    { href: "settings/workspaces", label: isTeam ? "Clients" : "Workspace" },
  ];

  function NavLink({ href, label }: { href: string; label: string }) {
    const full = `${base}/${href}`;
    const active = pathname === full || pathname.startsWith(`${full}/`);
    return (
      <Link
        href={full}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-10 items-center rounded-lg px-2.5 text-[15px] ${
          active ? "bg-hl-yellow/55 font-bold" : "font-medium text-ink hover:bg-desk"
        }`}
      >
        {label}
      </Link>
    );
  }

  async function signOut() {
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <nav
      aria-label="Main"
      className="flex flex-[1_1_220px] flex-col gap-5 border-line bg-paper px-3.5 py-6 sm:max-w-[260px] sm:border-r"
    >
      <Link href="/app" className="px-2.5" aria-label="Home">
        <Wordmark />
      </Link>

      <details className="group relative">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-[10px] border border-line px-3 py-1.5 hover:bg-desk [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 flex-col">
            <span className="text-[11px] font-medium text-muted">{isTeam ? `${orgName} · client` : orgName}</span>
            <span className="truncate font-bold">{workspaceName}</span>
          </span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 transition-transform group-open:rotate-180">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="absolute inset-x-0 top-full z-10 mt-1 flex flex-col gap-0.5 rounded-[10px] border border-line bg-paper p-1.5 shadow-lg">
          {workspaces.map((w) => (
            <Link
              key={w.id}
              href={`/w/${w.slug}/board`}
              className={`rounded-md px-2.5 py-2 text-sm hover:bg-desk ${w.slug === slug ? "font-bold" : ""}`}
            >
              {w.name}
            </Link>
          ))}
          {isTeam ? (
            <Link
              href={`${base}/settings/workspaces`}
              className="rounded-md px-2.5 py-2 text-sm font-semibold text-ballpoint hover:bg-desk"
            >
              + Add a client
            </Link>
          ) : null}
        </div>
      </details>

      <div className="flex flex-col gap-0.5">
        {WORK.map((item) => (
          <NavLink key={item.href} {...item} />
        ))}
      </div>

      <div className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-1 text-xs font-bold tracking-[0.1em] text-muted uppercase">Settings</span>
        {settings.map((item) => (
          <NavLink key={item.href} {...item} />
        ))}
      </div>

      <div className="mt-auto flex items-center gap-2.5 rounded-[10px] border border-line px-2.5 py-2">
        <Avatar name={userName} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{userName}</span>
          <span className="text-xs text-muted">{roleLabel}</span>
        </span>
        <button
          type="button"
          onClick={signOut}
          className="min-h-9 cursor-pointer rounded-md px-2 text-sm font-medium text-muted hover:bg-desk hover:text-ink"
        >
          Sign out
        </button>
      </div>
    </nav>
  );
}
