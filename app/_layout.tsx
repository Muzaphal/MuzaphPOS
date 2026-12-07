import "expo-sqlite/localStorage/install";

// @ts-expect-error CSS is loaded by the bundler and has no TypeScript declarations.
import "../global.css";

import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "../lib/supabase";

import {
    AuthContext,
    type BusinessInfo,
    type BusinessRole,
} from "../lib/AuthContext";

import {
    prepareBusinessStorage,
    setActiveBusinessStorageKey,
} from "../lib/businessStorage";

import {
    useCartStore,
    resetCartStoreForBusiness,
} from "../store/useCartStore";

type AuthStatus =
    | "loading"
    | "signed-out"
    | "checking-membership"
    | "authorized"
    | "denied"
    | "error";

const VALID_ROLES: BusinessRole[] = [
    "owner",
    "manager",
    "cashier",
];

type BusinessMembership = {
    business_id: string;
    role: string;
};

type BusinessRecord = {
    id: string;
    name: string;
    slug: string;
    status: string;
};

export default function RootLayout() {
    const router = useRouter();
    const segments = useSegments();
    const currentRoute = segments[0];

    const [session, setSession] = useState<Session | null>(null);
    const [sessionRestored, setSessionRestored] = useState(false);

    const sessionRestoredRef = useRef(false);

    const [authStatus, setAuthStatus] =
        useState<AuthStatus>("loading");

    const [role, setRole] =
        useState<BusinessRole | null>(null);

    const [business, setBusiness] =
        useState<BusinessInfo | null>(null);

    const [businesses, setBusinesses] =
        useState<BusinessInfo[]>([]);

    // Keep each business's role separate.
    const [businessRoles, setBusinessRoles] =
        useState<Record<string, BusinessRole>>({});

    const [isPlatformAdmin, setIsPlatformAdmin] =
        useState(false);

    // --------------------------------------------------
    // CLEAR BUSINESS ACCESS AND IN-MEMORY DATA
    // --------------------------------------------------

    const clearAccess = useCallback(() => {
        setActiveBusinessStorageKey(null);

        resetCartStoreForBusiness();

        setRole(null);
        setBusiness(null);
        setBusinesses([]);
        setBusinessRoles({});
        setIsPlatformAdmin(false);
    }, []);

    // --------------------------------------------------
    // ACTIVATE A VALIDATED BUSINESS WORKSPACE
    // --------------------------------------------------

    const activateBusiness = useCallback(
        async (
            selectedBusiness: BusinessInfo,
            selectedRole: BusinessRole
        ) => {
            // Stop writes to the previous business first.
            setActiveBusinessStorageKey(null);

            // Clear previous business data from memory.
            resetCartStoreForBusiness();

            // Prepare the selected business's own storage.
            const storageKey =
                await prepareBusinessStorage(
                    selectedBusiness.id
                );

            setActiveBusinessStorageKey(storageKey);

            // Load only this business's saved data.
            await useCartStore.persist.rehydrate();

            setBusiness(selectedBusiness);
            setRole(selectedRole);
            setIsPlatformAdmin(false);
        },
        []
    );

    // --------------------------------------------------
    // SWITCH BETWEEN ASSIGNED BUSINESSES
    // --------------------------------------------------

    const switchBusiness = useCallback(
        async (businessId: string) => {
            const selectedBusiness =
                businesses.find(
                    (item) => item.id === businessId
                );

            if (!selectedBusiness) {
                throw new Error(
                    "You do not have access to this business."
                );
            }

            const selectedRole =
                businessRoles[businessId];

            if (
                !selectedRole ||
                !VALID_ROLES.includes(selectedRole)
            ) {
                throw new Error(
                    "Your role for this business is invalid."
                );
            }

            // --------------------------------------------------
            // IMPORTANT:
            // Re-check the business directly from the database.
            //
            // This prevents an already-loaded business from
            // being opened after a Platform Admin deactivates it.
            // --------------------------------------------------

            const {
                data: latestBusiness,
                error: latestBusinessError,
            } = await supabase
                .from("businesses")
                .select("id, name, slug, status")
                .eq("id", businessId)
                .maybeSingle();

            if (latestBusinessError) {
                throw latestBusinessError;
            }

            if (
                !latestBusiness ||
                latestBusiness.status !== "active"
            ) {
                // Clear the currently selected tenant because
                // this business is no longer available.
                clearAccess();

                setAuthStatus("denied");

                throw new Error(
                    "This business has been deactivated. Contact the platform administrator."
                );
            }

            // Rebuild the business object from the latest
            // database record.
            const validatedBusiness: BusinessInfo = {
                id: latestBusiness.id,
                name: latestBusiness.name,
                slug: latestBusiness.slug,
            };

            await activateBusiness(
                validatedBusiness,
                selectedRole
            );

            router.replace("/");
        },
        [
            businesses,
            businessRoles,
            activateBusiness,
            clearAccess,
            router,
        ]
    );

    // --------------------------------------------------
    // VERIFY USER AND LOAD THEIR BUSINESS WORKSPACES
    // --------------------------------------------------

    const refreshRole = useCallback(async () => {
        clearAccess();

        try {
            // 1. Verify authenticated user.
            const {
                data: userResult,
                error: userError,
            } = await supabase.auth.getUser();

            if (
                userError ||
                !userResult.user
            ) {
                throw new Error(
                    "Please sign in again."
                );
            }

            const userId =
                userResult.user.id;

            // 2. Check platform administrator FIRST.
            const {
                data: platformAdminResult,
                error: platformAdminError,
            } = await supabase.rpc(
                "is_platform_admin"
            );

            if (platformAdminError) {
                throw platformAdminError;
            }

            // Platform administrators do not need
            // business membership.
            if (
                platformAdminResult === true
            ) {
                setIsPlatformAdmin(true);
                return;
            }

            // 3. Fetch ALL active business memberships.
            //
            // Membership must be active.
            // Business status is checked separately below.
            const {
                data: memberships,
                error: membershipError,
            } = await supabase
                .from("business_users")
                .select(
                    "business_id, role"
                )
                .eq("user_id", userId)
                .eq("status", "active");

            if (membershipError) {
                throw membershipError;
            }

            if (
                !memberships ||
                memberships.length === 0
            ) {
                throw new Error(
                    "Your account does not have active business access. Contact support."
                );
            }

            // 4. Validate all assigned roles.
            const validMemberships =
                (memberships as BusinessMembership[]).filter(
                    (membership) => {
                        const membershipRole =
                            String(
                                membership.role ??
                                ""
                            ).toLowerCase();

                        return VALID_ROLES.includes(
                            membershipRole as BusinessRole
                        );
                    }
                );

            if (
                validMemberships.length === 0
            ) {
                throw new Error(
                    "Your account has no valid business roles. Contact support."
                );
            }

            // 5. Fetch the assigned business workspaces.
            const businessIds = [
                ...new Set(
                    validMemberships.map(
                        (membership) =>
                            membership.business_id
                    )
                ),
            ];

            const {
                data: businessRecords,
                error: businessError,
            } = await supabase
                .from("businesses")
                .select(
                    "id, name, slug, status"
                )
                .in(
                    "id",
                    businessIds
                );

            if (businessError) {
                throw businessError;
            }

            // 6. Keep ONLY businesses that are:
            //
            //    - assigned to this user
            //    - assigned membership is active
            //    - business exists
            //    - business itself is active
            //
            // An inactive business is deliberately excluded.
            const availableBusinesses: BusinessInfo[] =
                [];

            const availableRoles: Record<
                string,
                BusinessRole
            > = {};

            const typedBusinessRecords =
                (businessRecords ??
                    []) as BusinessRecord[];

            for (
                const membership of validMemberships
            ) {
                const businessRecord =
                    typedBusinessRecords.find(
                        (item) =>
                            item.id ===
                            membership.business_id
                    );

                // Business doesn't exist.
                if (!businessRecord) {
                    continue;
                }

                // IMPORTANT:
                // A valid membership alone is NOT enough.
                //
                // The business itself must also be active.
                if (
                    businessRecord.status !==
                    "active"
                ) {
                    continue;
                }

                const membershipRole =
                    String(
                        membership.role
                    ).toLowerCase() as BusinessRole;

                // Avoid duplicate business entries.
                if (
                    availableBusinesses.some(
                        (item) =>
                            item.id ===
                            businessRecord.id
                    )
                ) {
                    continue;
                }

                availableBusinesses.push({
                    id: businessRecord.id,
                    name: businessRecord.name,
                    slug: businessRecord.slug,
                });

                availableRoles[
                    businessRecord.id
                ] = membershipRole;
            }

            // 7. If the user has memberships but ALL
            // their businesses are inactive, deny access.
            if (
                availableBusinesses.length === 0
            ) {
                throw new Error(
                    "None of your assigned business workspaces are currently active. Contact support."
                );
            }

            setBusinesses(
                availableBusinesses
            );

            setBusinessRoles(
                availableRoles
            );

            // 8. Automatically open the workspace
            // only when the account has exactly
            // one ACTIVE business.
            if (
                availableBusinesses.length === 1
            ) {
                const onlyBusiness =
                    availableBusinesses[0];

                await activateBusiness(
                    onlyBusiness,
                    availableRoles[
                    onlyBusiness.id
                    ]
                );
            }

            // If there are multiple ACTIVE businesses,
            // the user must select one.
        } catch (error) {
            clearAccess();
            throw error;
        }
    }, [
        clearAccess,
        activateBusiness,
    ]);

    // --------------------------------------------------
    // RESTORE AUTHENTICATION SESSION
    // --------------------------------------------------

    useEffect(() => {
        let active = true;

        const {
            data: {
                subscription,
            },
        } =
            supabase.auth.onAuthStateChange(
                (
                    event,
                    nextSession
                ) => {
                    if (!active) {
                        return;
                    }

                    if (
                        event ===
                        "INITIAL_SESSION"
                    ) {
                        sessionRestoredRef.current =
                            true;

                        setSession(
                            nextSession
                        );

                        setSessionRestored(
                            true
                        );

                        setAuthStatus(
                            nextSession
                                ? "checking-membership"
                                : "signed-out"
                        );

                        return;
                    }

                    if (
                        !sessionRestoredRef.current
                    ) {
                        return;
                    }

                    // Token refresh does not change
                    // the user's business membership
                    // or selected workspace.
                    if (
                        event ===
                        "TOKEN_REFRESHED"
                    ) {
                        return;
                    }

                    clearAccess();

                    setSession(
                        nextSession
                    );

                    setAuthStatus(
                        nextSession
                            ? "checking-membership"
                            : "signed-out"
                    );
                }
            );

        return () => {
            active = false;
            subscription.unsubscribe();
        };
    }, [clearAccess]);

    // --------------------------------------------------
    // VERIFY BUSINESS ACCESS AFTER SESSION RESTORATION
    // --------------------------------------------------

    useEffect(() => {
        let active = true;

        async function verifyMembership() {
            if (!sessionRestored) {
                return;
            }

            if (!session?.user) {
                clearAccess();

                setAuthStatus(
                    "signed-out"
                );

                return;
            }

            setAuthStatus(
                "checking-membership"
            );

            try {
                await refreshRole();

                if (active) {
                    setAuthStatus(
                        "authorized"
                    );
                }
            } catch (error) {
                console.error(
                    "ACCOUNT VERIFICATION ERROR:",
                    error
                );

                if (active) {
                    clearAccess();

                    setAuthStatus(
                        "denied"
                    );
                }
            }
        }

        void verifyMembership();

        return () => {
            active = false;
        };
    }, [
        sessionRestored,
        session,
        refreshRole,
        clearAccess,
    ]);

    // --------------------------------------------------
    // ROUTE PROTECTION
    // --------------------------------------------------

    useEffect(() => {
        if (
            authStatus === "loading" ||
            authStatus ===
            "checking-membership"
        ) {
            return;
        }

        const onLogin =
            currentRoute === "login";

        const onAccessDenied =
            currentRoute ===
            "access-denied";

        const onAuthCallback =
            currentRoute === "auth";

        const onPlatformAdmin =
            currentRoute ===
            "platform-admin";

        const onBusinessDetails =
            currentRoute ===
            "business-details";

        const onBusinessSelector =
            currentRoute ===
            "business-selector";

        // 1. Signed-out users must authenticate.
        if (
            authStatus ===
            "signed-out"
        ) {
            if (
                !onLogin &&
                !onAuthCallback
            ) {
                router.replace(
                    "/login"
                );
            }

            return;
        }

        // 2. Users without access go to access denied.
        if (
            authStatus === "denied" ||
            authStatus === "error"
        ) {
            if (
                !onAccessDenied
            ) {
                router.replace(
                    "/access-denied"
                );
            }

            return;
        }

        if (
            authStatus !==
            "authorized"
        ) {
            return;
        }

        // 3. Platform administrators go to
        // Platform Administration.
        if (
            isPlatformAdmin
        ) {
            if (
                !onAuthCallback &&
                !onPlatformAdmin &&
                !onBusinessDetails
            ) {
                router.replace(
                    "/platform-admin"
                );
            }

            return;
        }

        // 4. Multiple-business users must select
        // an ACTIVE workspace before entering the POS.
        if (
            businesses.length > 1 &&
            !business
        ) {
            if (
                !onBusinessSelector
            ) {
                router.replace(
                    "/business-selector"
                );
            }

            return;
        }

        // 5. Users who already selected a workspace
        // should not remain on the selector screen.
        if (
            business &&
            onBusinessSelector
        ) {
            router.replace("/");
            return;
        }

        // 6. Normal business users cannot access
        // Platform Administration.
        if (
            onLogin ||
            onAccessDenied ||
            onPlatformAdmin
        ) {
            router.replace("/");
        }
    }, [
        authStatus,
        currentRoute,
        isPlatformAdmin,
        businesses.length,
        business,
        router,
    ]);

    // --------------------------------------------------
    // WAIT FOR PLATFORM ADMIN ROUTING
    // --------------------------------------------------

    const waitingForAdminRoute =
        authStatus ===
        "authorized" &&
        isPlatformAdmin &&
        currentRoute !==
        "platform-admin" &&
        currentRoute !==
        "business-details" &&
        currentRoute !== "auth";

    // --------------------------------------------------
    // LOADING SCREEN
    // --------------------------------------------------

    if (
        (
            authStatus ===
            "loading" ||
            authStatus ===
            "checking-membership"
        ) &&
        currentRoute !==
        "auth" ||
        waitingForAdminRoute
    ) {
        return (
            <View className="flex-1 items-center justify-center bg-gray-50">
                <ActivityIndicator
                    size="large"
                    color="#1D4ED8"
                />

                <Text className="mt-4 text-sm text-gray-600">
                    {authStatus ===
                        "loading"
                        ? "Restoring your session..."
                        : "Checking your account..."}
                </Text>
            </View>
        );
    }

    // --------------------------------------------------
    // APPLICATION
    // --------------------------------------------------

    return (
        <AuthContext.Provider
            value={{
                role,
                business,
                businesses,
                isPlatformAdmin,
                switchBusiness,
                refreshRole,
            }}
        >
            <StatusBar style="dark" />

            <Stack
                screenOptions={{
                    headerShown: false,

                    contentStyle: {
                        backgroundColor:
                            "#F8FAFC",
                    },

                    animation:
                        "slide_from_right",
                }}
            >
                <Stack.Screen
                    name="(tabs)"
                />

                <Stack.Screen
                    name="login"
                />

                <Stack.Screen
                    name="access-denied"
                />

                <Stack.Screen
                    name="business-selector"
                />

                <Stack.Screen
                    name="cart"
                />

                <Stack.Screen
                    name="checkout"
                />

                <Stack.Screen
                    name="receipt"
                />

                <Stack.Screen
                    name="add-product"
                />

                <Stack.Screen
                    name="auth/callback"
                />

                <Stack.Screen
                    name="platform-admin"
                />

                <Stack.Screen
                    name="business-details"
                    options={{
                        headerShown: false,
                    }}
                />
            </Stack>
        </AuthContext.Provider>
    );
}