import {
  ClerkProvider,
  useAuth as useClerkAuth,
  useClerk,
  useUser
} from "@clerk/chrome-extension";
import { LearnTubeApiClient } from "@learntube/api-client";
import type { UserProfileDto } from "@learntube/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const CLERK_SYNC_HOST =
  (import.meta.env.VITE_CLERK_SYNC_HOST as string | undefined) ?? "http://localhost:5173";
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:4000";

export interface AuthSessionValue {
  configured: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  syncHostUrl: string;
  userDisplayName: string | null;
  userEmail: string | null;
  profile: UserProfileDto | null;
  apiError: string | null;
  apiClient: LearnTubeApiClient | null;
  openSignInPortal: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const DEFAULT_AUTH_VALUE: AuthSessionValue = {
  configured: false,
  isLoaded: true,
  isSignedIn: false,
  syncHostUrl: CLERK_SYNC_HOST,
  userDisplayName: null,
  userEmail: null,
  profile: null,
  apiError: null,
  apiClient: null,
  openSignInPortal: () => {
    if (typeof chrome !== "undefined" && chrome.tabs?.create) {
      void chrome.tabs.create({ url: CLERK_SYNC_HOST });
    } else {
      window.open(CLERK_SYNC_HOST, "_blank", "noopener,noreferrer");
    }
  },
  signOut: async () => {},
  refreshProfile: async () => {}
};

const AuthContext = createContext<AuthSessionValue>(DEFAULT_AUTH_VALUE);

function ClerkSessionBridge({ children }: { children: ReactNode }): React.JSX.Element {
  const { isLoaded, isSignedIn, getToken } = useClerkAuth();
  const { user } = useUser();
  const { signOut: clerkSignOut } = useClerk();

  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const apiClient = useMemo(
    () =>
      new LearnTubeApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => getToken()
      }),
    [getToken]
  );

  const refreshProfile = useCallback(async () => {
    if (!isSignedIn) {
      setProfile(null);
      setApiError(null);
      return;
    }

    try {
      const me = await apiClient.getMe();
      setProfile(me);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Failed to connect to LearnTube API");
    }
  }, [apiClient, isSignedIn]);

  useEffect(() => {
    if (isLoaded) {
      void refreshProfile();
    }
  }, [isLoaded, refreshProfile]);

  const openSignInPortal = useCallback(() => {
    if (typeof chrome !== "undefined" && chrome.tabs?.create) {
      void chrome.tabs.create({ url: CLERK_SYNC_HOST });
    } else {
      window.open(CLERK_SYNC_HOST, "_blank", "noopener,noreferrer");
    }
  }, []);

  const signOut = useCallback(async () => {
    await clerkSignOut();
    setProfile(null);
    setApiError(null);
  }, [clerkSignOut]);

  const value = useMemo<AuthSessionValue>(
    () => ({
      configured: true,
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      syncHostUrl: CLERK_SYNC_HOST,
      userDisplayName: user?.fullName ?? user?.firstName ?? null,
      userEmail: user?.primaryEmailAddress?.emailAddress ?? null,
      profile,
      apiError,
      apiClient: isSignedIn ? apiClient : null,
      openSignInPortal,
      signOut,
      refreshProfile
    }),
    [
      apiClient,
      apiError,
      isLoaded,
      isSignedIn,
      openSignInPortal,
      profile,
      refreshProfile,
      signOut,
      user
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function ExtensionAuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  if (!CLERK_PUBLISHABLE_KEY || CLERK_PUBLISHABLE_KEY === "pk_test_replace_me") {
    return (
      <AuthContext.Provider value={DEFAULT_AUTH_VALUE}>{children}</AuthContext.Provider>
    );
  }

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} syncHost={CLERK_SYNC_HOST}>
      <ClerkSessionBridge>{children}</ClerkSessionBridge>
    </ClerkProvider>
  );
}

export function useAuthSession(): AuthSessionValue {
  return useContext(AuthContext);
}
