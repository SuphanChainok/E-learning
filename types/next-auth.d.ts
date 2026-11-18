declare module "next-auth/react" {
  export interface Session {
    user?: {
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }

  export function useSession(): {
    data: Session | null;
    status: "authenticated" | "loading" | "unauthenticated";
  };

  export function signOut(options?: { callbackUrl?: string; redirect?: boolean }): Promise<void>;
  export function signIn(provider?: string, options?: Record<string, unknown>): Promise<void>;
}
