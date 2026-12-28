import { SearchX } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";

export function NotFound() {
  return (
    <PageShell>
      <EmptyState
        as="h1"
        className="min-h-[56vh] justify-center"
        icon={SearchX}
        accent="trending"
        title="Page not found"
        body="This page doesn't exist or has moved."
        action={
          <Link to="/" className="deal-action">
            Browse deals
          </Link>
        }
      />
    </PageShell>
  );
}

export default NotFound;
