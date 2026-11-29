"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Info,
  LoaderCircle,
  X,
} from "lucide-react";

type ToastVariant = "success" | "error" | "info";
type ToastMessage = {
  id: number;
  message: string;
  variant: ToastVariant;
};

type NavigationFeedbackContextValue = {
  showLoading: (message?: string) => void;
  hideLoading: () => void;
  showToast: (message: string, variant?: ToastVariant) => void;
};

const NavigationFeedbackContext =
  createContext<NavigationFeedbackContextValue | null>(null);

export function useNavigationFeedback() {
  const context = useContext(NavigationFeedbackContext);
  if (!context) {
    throw new Error(
      "useNavigationFeedback must be used within NavigationFeedbackProvider",
    );
  }
  return context;
}

export function useToast() {
  const { showToast } = useNavigationFeedback();
  return showToast;
}

export function NavigationFeedbackProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pendingPathname = useRef(pathname);
  const toastSequence = useRef(0);

  const showLoading = useCallback((message = "Opening your workspace...") => {
    pendingPathname.current = pathname;
    setLoadingMessage(message);
  }, [pathname]);

  const hideLoading = useCallback(() => {
    setLoadingMessage(null);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      const id = ++toastSequence.current;
      setToasts((current) => [...current, { id, message, variant }].slice(-4));
      setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast],
  );

  useEffect(() => {
    if (!loadingMessage || pathname === pendingPathname.current) return;

    const timer = setTimeout(hideLoading, 350);
    return () => clearTimeout(timer);
  }, [pathname, loadingMessage, hideLoading]);

  return (
    <NavigationFeedbackContext.Provider
      value={{ showLoading, hideLoading, showToast }}
    >
      {children}
      <div
        className="pointer-events-none fixed right-4 top-4 z-[110] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
        aria-live="polite"
        aria-relevant="additions removals"
      >
        {toasts.map((toast) => {
          const Icon =
            toast.variant === "success"
              ? CheckCircle2
              : toast.variant === "error"
                ? AlertCircle
                : Info;
          const color =
            toast.variant === "success"
              ? "text-emerald-300"
              : toast.variant === "error"
                ? "text-red-300"
                : "text-blue-300";

          return (
            <div
              key={toast.id}
              role={toast.variant === "error" ? "alert" : "status"}
              className="pointer-events-auto flex items-start gap-3 rounded-xl border border-white/10 bg-[#151a27]/[0.97] p-4 text-sm text-slate-100 shadow-xl shadow-black/30 backdrop-blur-md"
            >
              <Icon size={18} className={`mt-0.5 shrink-0 ${color}`} />
              <p className="min-w-0 flex-1 leading-5">{toast.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="rounded p-0.5 text-slate-500 transition hover:bg-white/10 hover:text-white"
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
      {loadingMessage && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#080b12]/90 px-5 backdrop-blur-md"
          role="status"
          aria-live="polite"
          aria-label={loadingMessage}
        >
          <div className="flex w-full max-w-xs flex-col items-center rounded-2xl border border-white/10 bg-[#0f131d] px-8 py-9 text-center shadow-2xl shadow-black/40">
            <div className="relative flex h-16 w-16 items-center justify-center">
              <span className="absolute inset-0 rounded-2xl bg-blue-500/15 blur-xl" />
              <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-400 to-violet-600 text-white shadow-lg shadow-blue-950/40">
                <Code2 size={26} strokeWidth={2.5} />
              </span>
              <LoaderCircle
                size={70}
                className="absolute animate-spin text-blue-200/70"
                strokeWidth={1}
              />
            </div>
            <p className="mt-6 text-base font-semibold text-white">
              {loadingMessage}
            </p>
            <p className="mt-2 text-sm text-slate-400">
              Getting everything ready for you
            </p>
            <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-2/5 animate-pulse rounded-full bg-gradient-to-r from-blue-400 to-violet-400" />
            </div>
          </div>
        </div>
      )}
    </NavigationFeedbackContext.Provider>
  );
}

type NavigationLinkProps = ComponentProps<typeof Link> & {
  loadingMessage?: string;
};

export function NavigationLink({
  href,
  onClick,
  loadingMessage,
  children,
  ...props
}: NavigationLinkProps) {
  const { showLoading } = useNavigationFeedback();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      props.target === "_blank"
    ) {
      return;
    }

    const destination =
      typeof href === "string" ? href : href.pathname ?? "";
    if (destination.startsWith("#")) return;

    try {
      const targetUrl = new URL(destination, window.location.origin);
      if (
        targetUrl.origin === window.location.origin &&
        targetUrl.pathname === window.location.pathname
      ) {
        return;
      }
    } catch {
      return;
    }

    const message =
      loadingMessage ??
      (destination.startsWith("/editor")
        ? "Opening the code editor..."
        : destination.startsWith("/login")
          ? "Opening sign in..."
          : destination.startsWith("/signup")
            ? "Opening sign up..."
            : "Opening your workspace...");
    showLoading(message);
  }

  return (
    <Link href={href} onClick={handleClick} {...props}>
      {children}
    </Link>
  );
}
