"use client";

// Fills the server settings for common providers, so a person only types their address and app password.
const PRESETS = {
  gmail: { smtpHost: "smtp.gmail.com", smtpPort: "465", smtpSecure: true, imapHost: "imap.gmail.com", imapPort: "993", imapSecure: true },
} as const;

export function MailboxPresets() {
  function apply(key: keyof typeof PRESETS) {
    const p = PRESETS[key];
    const set = (id: string, value: string | boolean) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) return;
      if (typeof value === "boolean") el.checked = value;
      else el.value = value;
    };
    set("smtpHost", p.smtpHost);
    set("smtpPort", p.smtpPort);
    set("smtpSecureBox", p.smtpSecure);
    set("imapHost", p.imapHost);
    set("imapPort", p.imapPort);
    set("imapSecureBox", p.imapSecure);
    // Gmail logs in with the full address.
    const from = document.getElementById("fromEmail") as HTMLInputElement | null;
    const user = document.getElementById("smtpUser") as HTMLInputElement | null;
    if (from?.value && user && !user.value) user.value = from.value;
    document.getElementById("smtpUser")?.focus();
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-hl-yellow-soft p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Using Gmail?</span>
        <button type="button" onClick={() => apply("gmail")} className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-sm font-semibold hover:border-ink">
          Fill in Gmail settings
        </button>
      </div>
      <ol className="list-decimal pl-5 text-[13px] text-ink-soft">
        <li>In your Google account, turn on 2-Step Verification.</li>
        <li>
          Create an app password at{" "}
          <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="font-semibold text-ballpoint underline">
            myaccount.google.com/apppasswords
          </a>{" "}
          and paste it as the password below. Your normal password won&apos;t work.
        </li>
        <li>Use your full Gmail address as the username. A free Gmail account can send up to about 500 emails a day; keep the limit at 20 to 30 for outreach.</li>
      </ol>
    </div>
  );
}
