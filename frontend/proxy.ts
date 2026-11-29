import { NextRequest, NextResponse } from "next/server";

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:5000").replace(
  /\/+$/,
  "",
);
const adminEmail = "vivek.pandit316@gmail.com";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isShowcasePage =
    pathname === "/codeSetu" || pathname.startsWith("/codeSetu/");
  const isAuthPage =
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname.startsWith("/signup/");
  const isInterviewPage =
    pathname === "/interviews" || pathname.startsWith("/interviews/");
  const cookie = request.headers.get("cookie");

  if (!cookie) {
    if (isShowcasePage || isAuthPage) {
      return NextResponse.next();
    }
    return redirectToLogin(request);
  }

  try {
    const response = await fetch(`${backendUrl}/api/auth/session`, {
      headers: { cookie },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (response.status === 401) {
      if (isShowcasePage || isAuthPage) {
        return NextResponse.next();
      }
      return redirectToLogin(request);
    }

    if (!response.ok) {
      return NextResponse.json(
        { message: "Authentication service is unavailable" },
        { status: 503 },
      );
    }

    const session = (await response.json()) as {
      user?: { email?: unknown };
    };
    const isAdmin =
      typeof session.user?.email === "string" &&
      session.user.email.trim().toLowerCase() === adminEmail;

    if (isAdmin) {
      return NextResponse.next();
    }

    if (
      isAuthPage ||
      (!isShowcasePage &&
        !isInterviewPage &&
        pathname !== "/dashboard" &&
        pathname !== "/editor")
    ) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    return NextResponse.next();
  } catch (error) {
    console.error("Could not verify the codeSetu session:", error);
    return NextResponse.json(
      { message: "Authentication service is unavailable" },
      { status: 503 },
    );
  }
}

function redirectToLogin(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set(
    "next",
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!codeSetu(?:/|$)|_next/static|_next/image|favicon.ico).*)",
  ],
};
