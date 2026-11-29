export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
};

type SessionResponse = {
  user: AuthUser;
  expiresAt: string;
};

export async function getCurrentSession(): Promise<SessionResponse> {
  const response = await fetch(`${API_BASE_URL}/api/auth/session`, {
    credentials: "include",
    cache: "no-store",
  });
  const data = (await response.json()) as
    | SessionResponse
    | { message?: string };

  if (!response.ok || !("user" in data)) {
    throw new Error(
      "message" in data && data.message
        ? data.message
        : "Could not verify your session",
    );
  }

  return data;
}

export async function logout() {
  const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Could not sign out");
  }
}
