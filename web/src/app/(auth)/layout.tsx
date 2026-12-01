import Link from "next/link";
import { Wordmark } from "@/components/ui/misc";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <Link href="/" aria-label="Home">
        <Wordmark size={34} />
      </Link>
      <div className="w-full max-w-[420px] rounded-2xl border border-line bg-paper p-6 sm:p-8">{children}</div>
    </div>
  );
}
