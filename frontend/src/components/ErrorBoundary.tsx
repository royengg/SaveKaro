import { Component, type ErrorInfo, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/layout/page-kit";
import { captureAppException } from "@/lib/analytics/events";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
    captureAppException(error, {
      component_stack: errorInfo.componentStack || undefined,
      error_boundary: "root",
    });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="page-shell" data-centered="">
          <EmptyState
            as="h1"
            role="alert"
            icon={TriangleAlert}
            accent="today"
            title="Something went wrong"
            body="Refresh the page to try again."
            action={
              <>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="deal-action"
                >
                  Refresh page
                </button>
                <button
                  type="button"
                  onClick={() => (window.location.href = "/")}
                  className="min-h-11 rounded-xl px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  Go home
                </button>
              </>
            }
          />
          {import.meta.env.DEV && this.state.error && (
            <pre className="mt-8 p-4 bg-destructive/10 text-destructive text-sm rounded-lg max-w-2xl overflow-auto">
              {this.state.error.message}
              {"\n"}
              {this.state.error.stack}
            </pre>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
