import { EmptyState } from '@/components/content/States';

export default function NotFound() {
  return (
    <div className="shell py-16 sm:py-24">
      <EmptyState
        title="This reel isn’t in the archive."
        description="The page or title you were looking for doesn’t exist, or it may have moved. Head back to the lobby and start again."
        actionHref="/"
        actionLabel="Back to home"
      />
    </div>
  );
}
