import { getT } from "@/lib/i18n/server";
export default async function Loading() {
  const label = (await getT()).t.list.loading;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8" aria-busy="true" aria-label={label}>
      <div className="skeleton h-6 w-40 rounded" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,560px)_1fr] lg:gap-12">
        <div className="skeleton aspect-square w-full rounded-3xl" />
        <div className="space-y-4">
          <div className="skeleton h-4 w-40 rounded" />
          <div className="skeleton h-10 w-4/5 rounded" />
          <div className="skeleton h-24 w-full rounded" />
          <div className="skeleton h-12 w-48 rounded-full" />
        </div>
      </div>
    </div>
  );
}
