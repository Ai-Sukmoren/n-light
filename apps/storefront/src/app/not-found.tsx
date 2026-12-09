import { ButtonLink } from "@/components/ButtonLink";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const n = (await getT()).t.notFound;
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-8">
      <p className="font-display text-5xl font-bold text-forest">{n.title}</p>
      <p className="mt-4 text-ink/75">{n.body}</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <ButtonLink href="/products">{n.products}</ButtonLink>
        <ButtonLink href="/" variant="secondary">{n.home}</ButtonLink>
      </div>
    </div>
  );
}
