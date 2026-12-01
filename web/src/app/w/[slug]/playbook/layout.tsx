import { PlaybookNav } from "./playbook-nav";

export const instant = false; // depends on the signed-in user

export default async function PlaybookLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <>
      <PlaybookNav slug={slug} />
      {children}
    </>
  );
}
