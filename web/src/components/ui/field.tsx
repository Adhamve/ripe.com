import type { ComponentProps, ReactNode } from "react";

const control =
  "w-full rounded-[10px] border border-line-strong bg-paper px-3 text-[15px] text-ink placeholder:text-muted/80 focus:border-ballpoint focus:outline-none focus:ring-2 focus:ring-ballpoint/20";

export function Label({ className = "", ...props }: ComponentProps<"label">) {
  return <label className={`text-sm font-semibold text-ink ${className}`} {...props} />;
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${control} min-h-11 ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea className={`${control} py-2.5 ${className}`} {...props} />;
}

export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return <select className={`${control} min-h-11 cursor-pointer ${className}`} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-[13px] text-muted">{hint}</p> : null}
      {error ? (
        <p className="text-[13px] font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger">
      {message}
    </p>
  );
}
