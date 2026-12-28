import { type ReactNode, useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { PageLoading } from "@/components/layout/page-kit";

interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const {
    isAuthenticated,
    isLoading,
    hasAttemptedSessionRestore,
    checkAuth,
  } = useAuthStore();

  useEffect(() => {
    if (!isAuthenticated && !isLoading && !hasAttemptedSessionRestore) {
      void checkAuth({ force: true });
    }
  }, [checkAuth, hasAttemptedSessionRestore, isAuthenticated, isLoading]);

  if (isLoading || (!isAuthenticated && !hasAttemptedSessionRestore)) {
    return <PageLoading />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export default ProtectedRoute;
