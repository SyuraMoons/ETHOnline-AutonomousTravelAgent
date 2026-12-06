import { SkeletonBlock, SkeletonHeader, SkeletonRows } from "~~/components/autovoyage/ui/Skeleton";

export default function BooksLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 px-6 py-6">
      <SkeletonHeader />
      <SkeletonBlock className="h-11 w-full" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="rounded border border-av-border bg-av-card px-5 py-4">
            <SkeletonBlock className="h-6 w-20" />
            <SkeletonBlock className="mt-2 h-3 w-24" />
            <SkeletonBlock className="mt-1.5 h-2.5 w-28" />
          </div>
        ))}
      </div>
      <SkeletonRows count={5} />
    </div>
  );
}
