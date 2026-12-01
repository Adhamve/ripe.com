export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="h-9 w-48 animate-pulse rounded-md bg-line" />
      <div className="h-14 animate-pulse rounded-xl bg-paper" />
      <div className="h-64 animate-pulse rounded-xl bg-paper" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
