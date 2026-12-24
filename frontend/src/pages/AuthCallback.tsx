import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { CircleX } from "lucide-react";
import SaveKaroMark from "@/components/brand/SaveKaroMark";
import { EmptyState } from "@/components/layout/page-kit";

export function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuthStore();

  useEffect(() => {
    // Read the one-time auth code from URL (not a JWT!)
    const code = searchParams.get("code");

    if (code) {
      login(code)
        .then(() => {
          navigate("/", { replace: true });
        })
        .catch(() => {
          navigate("/auth/error?message=Login failed. Please try again.", {
            replace: true,
          });
        });
    } else {
      navigate("/auth/error?message=No auth code received", { replace: true });
    }
  }, [searchParams, login, navigate]);

  return (
    <div className="page-shell" data-centered="">
      <div className="flex flex-col items-center gap-4" role="status">
        <SaveKaroMark className="h-14 w-14 motion-safe:animate-pulse" />
        <h1 className="text-lg font-semibold tracking-[-0.02em]">Signing you in…</h1>
      </div>
    </div>
  );
}

export function AuthError() {
  const [searchParams] = useSearchParams();
  const message =
    searchParams.get("message") || "An error occurred during authentication";

  return (
    <div className="page-shell" data-centered="">
      <EmptyState
        as="h1"
        role="alert"
        icon={CircleX}
        accent="liked"
        title="We couldn't sign you in"
        body={message}
        action={
          <Link to="/" className="deal-action">
            Back to home
          </Link>
        }
      />
    </div>
  );
}

export default AuthCallback;
