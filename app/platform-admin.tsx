import React, { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import { useBusinessAuth } from "../lib/AuthContext";
import { supabase } from "../lib/supabase";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type RegisterBusinessResponse = {
    success?: boolean;
    message?: string;
    error?: string;
    business?: {
        id: string;
        name: string;
        slug: string;
    };
    owner?: {
        id?: string;
        email: string;
        role?: string;
        status?: string;
    };
    ownerAccount?: {
        status?: "pending" | "active" | "inactive" | "terminated";
    };
};

type PlatformBusiness = {
    business_id: string;
    business_name: string;
    business_slug: string;
    business_created_at: string;
    business_status: string;
    owner_user_id: string | null;
    owner_email: string | null;
    owner_membership_status: string | null;
    owner_account_status?: string | null;
};

type BusinessOwnerAccount = {
    business_id: string;
    owner_email: string;
    status: string;
    auth_user_id: string | null;
};

type TransferBusinessOwnerResponse = {
    success?: boolean;
    message?: string;
    error?: string;
    businessId?: string;
    previousOwner?: {
        id: string;
        email: string;
    };
    newOwner?: {
        id: string;
        email: string;
        role: string;
    };
};

// --------------------------------------------------
// PLATFORM ADMIN SCREEN
// --------------------------------------------------

export default function PlatformAdminScreen() {
    const { isPlatformAdmin } = useBusinessAuth();
    const router = useRouter();

    const [signingOut, setSigningOut] = useState(false);

    const [businessName, setBusinessName] = useState("");
    const [ownerEmail, setOwnerEmail] = useState("");
    const [saving, setSaving] = useState(false);
    const [result, setResult] =
        useState<RegisterBusinessResponse | null>(null);

    const [businesses, setBusinesses] =
        useState<PlatformBusiness[]>([]);
    const [businessesLoading, setBusinessesLoading] =
        useState(false);
    const [businessesError, setBusinessesError] = useState("");

    const [transferBusinessId, setTransferBusinessId] = useState("");
    const [transferEmail, setTransferEmail] = useState("");
    const [transferring, setTransferring] = useState(false);
    const [transferResult, setTransferResult] =
        useState<TransferBusinessOwnerResponse | null>(null);

    const [transferSectionExpanded, setTransferSectionExpanded] =
        useState(false);

    const [updatingBusinessId, setUpdatingBusinessId] =
        useState<string | null>(null);

    const [deletingBusinessId, setDeletingBusinessId] =
        useState<string | null>(null);

    // --------------------------------------------------
    // MESSAGE HANDLER
    // --------------------------------------------------

    const showMessage = (title: string, message: string) => {
        if (Platform.OS === "web") {
            if (typeof window !== "undefined") {
                window.alert(`${title}\n\n${message}`);
            }
            return;
        }

        Alert.alert(title, message);
    };

    // --------------------------------------------------
    // SIGN OUT
    // --------------------------------------------------

    const handleSignOut = async () => {
        if (signingOut) return;

        setSigningOut(true);

        try {
            const { error } = await supabase.auth.signOut();

            if (error) throw error;

            router.replace("/login");
        } catch (error) {
            console.error("Platform admin sign-out failed:", error);

            showMessage(
                "Sign out failed",
                error instanceof Error ? error.message : "Please try again."
            );
        } finally {
            setSigningOut(false);
        }
    };

    // --------------------------------------------------
    // LOAD REGISTERED BUSINESSES
    // --------------------------------------------------

    const loadBusinesses = useCallback(async () => {
        if (!isPlatformAdmin) return;

        setBusinessesLoading(true);
        setBusinessesError("");

        try {
            const [
                businessesResponse,
                ownerAccountsResponse,
            ] = await Promise.all([
                supabase.rpc("get_platform_business_details"),
                supabase
                    .from("business_owner_accounts")
                    .select(
                        "business_id, owner_email, status, auth_user_id"
                    ),
            ]);

            if (businessesResponse.error) {
                throw businessesResponse.error;
            }

            if (ownerAccountsResponse.error) {
                throw ownerAccountsResponse.error;
            }

            const ownerAccounts =
                (ownerAccountsResponse.data ??
                    []) as BusinessOwnerAccount[];

            const ownerAccountByBusiness = new Map(
                ownerAccounts.map((account) => [
                    account.business_id,
                    account,
                ])
            );

            const rows = (businessesResponse.data ??
                []) as PlatformBusiness[];

            const merged = rows.map((business) => {
                const ownerAccount =
                    ownerAccountByBusiness.get(business.business_id);

                return {
                    ...business,
                    owner_email:
                        ownerAccount?.owner_email ??
                        business.owner_email ??
                        null,
                    owner_account_status:
                        ownerAccount?.status ??
                        null,
                };
            });

            setBusinesses(merged);
        } catch (error) {
            console.error("Loading platform businesses failed:", error);

            setBusinessesError(
                error instanceof Error
                    ? error.message
                    : "Could not load registered businesses."
            );
        } finally {
            setBusinessesLoading(false);
        }
    }, [isPlatformAdmin]);

    useEffect(() => {
        if (isPlatformAdmin) {
            void loadBusinesses();
        }
    }, [isPlatformAdmin, loadBusinesses]);

    // --------------------------------------------------
    // VIEW BUSINESS DETAILS
    // --------------------------------------------------

    const viewBusinessDetails = (business: PlatformBusiness) => {
        router.push({
            pathname: "/business-details",
            params: {
                businessId: business.business_id,
            },
        });
    };

    // --------------------------------------------------
    // UPDATE BUSINESS STATUS
    // --------------------------------------------------

    const performBusinessStatusUpdate = async (
        business: PlatformBusiness,
        nextStatus: "active" | "inactive"
    ) => {
        if (updatingBusinessId) return;

        setUpdatingBusinessId(business.business_id);

        try {
            const { error } = await supabase.rpc(
                "set_platform_business_status",
                {
                    p_business_id: business.business_id,
                    p_status: nextStatus,
                }
            );

            if (error) throw error;

            await loadBusinesses();

            showMessage(
                nextStatus === "inactive"
                    ? "Business deactivated"
                    : "Business activated",
                `${business.business_name} is now ${nextStatus}.`
            );
        } catch (error) {
            console.error("Updating business status failed:", error);

            showMessage(
                "Status update failed",
                error instanceof Error
                    ? error.message
                    : "Could not update the business status."
            );
        } finally {
            setUpdatingBusinessId(null);
        }
    };

    const updateBusinessStatus = (
        business: PlatformBusiness,
        nextStatus: "active" | "inactive"
    ) => {
        if (!isPlatformAdmin || updatingBusinessId) return;

        const action =
            nextStatus === "inactive" ? "deactivate" : "activate";

        const confirmationMessage =
            `Are you sure you want to ${action} ${business.business_name}?`;

        if (Platform.OS === "web") {
            const confirmed =
                typeof window !== "undefined" &&
                window.confirm(confirmationMessage);

            if (confirmed) {
                void performBusinessStatusUpdate(
                    business,
                    nextStatus
                );
            }

            return;
        }

        Alert.alert(
            `${action === "deactivate" ? "Deactivate" : "Activate"} business`,
            confirmationMessage,
            [
                {
                    text: "Cancel",
                    style: "cancel",
                },
                {
                    text:
                        action === "deactivate"
                            ? "Deactivate"
                            : "Activate",
                    style:
                        action === "deactivate"
                            ? "destructive"
                            : "default",
                    onPress: () =>
                        void performBusinessStatusUpdate(
                            business,
                            nextStatus
                        ),
                },
            ]
        );
    };

    // --------------------------------------------------
    // DELETE BUSINESS PERMANENTLY
    // --------------------------------------------------


    const performBusinessDelete = async (
        business: PlatformBusiness
    ) => {
        if (!isPlatformAdmin || deletingBusinessId || updatingBusinessId) {
            return;
        }

        setDeletingBusinessId(business.business_id);

        try {
            // Confirm that the platform administrator still has a valid session.
            const {
                data: sessionData,
                error: sessionError,
            } = await supabase.auth.getSession();

            if (sessionError || !sessionData.session) {
                throw new Error(
                    "Your admin session has expired. Please sign in again."
                );
            }

            // Invoke the server-side function. The service-role key must
            // remain inside the Edge Function and must never be used here.
            const { data, error } =
                await supabase.functions.invoke<{
                    success?: boolean;
                    database_deleted?: boolean;
                    auth_deleted?: boolean;
                    business_id?: string;
                    business_name?: string;
                    error?: string;
                    message?: string;
                    failed_auth_deletions?: Array<{
                        userId?: string;
                        error?: string;
                    }>;
                }>("delete-platform-business", {
                    body: {
                        businessId: business.business_id,
                    },
                });

            if (error) {
                // Supabase may return a FunctionsHttpError for non-2xx
                // responses. Its context contains the Edge Function's JSON
                // response, including partial-deletion information.
                let serverResult:
                    | {
                        database_deleted?: boolean;
                        auth_deleted?: boolean;
                        error?: string;
                        message?: string;
                    }
                    | null = null;

                const errorContext = (
                    error as unknown as { context?: unknown }
                ).context;

                if (
                    errorContext &&
                    typeof (
                        errorContext as { clone?: unknown }
                    ).clone === "function"
                ) {
                    try {
                        serverResult = await (
                            errorContext as Response
                        ).clone().json();
                    } catch {
                        serverResult = null;
                    }
                }

                // If the database deletion succeeded but Auth cleanup failed,
                // the business no longer exists in the database. Remove its
                // stale card so the admin cannot retry a deleted business ID.
                if (serverResult?.database_deleted === true) {
                    setBusinesses((current) =>
                        current.filter(
                            (item) =>
                                item.business_id !== business.business_id
                        )
                    );
                }

                throw new Error(
                    serverResult?.error ||
                    serverResult?.message ||
                    error.message ||
                    "The business could not be deleted."
                );
            }

            // Require explicit confirmation of BOTH database and Auth cleanup.
            if (
                data?.success !== true ||
                data.database_deleted !== true ||
                data.auth_deleted !== true ||
                data.business_id !== business.business_id
            ) {
                // Do not leave a stale card if the server confirms that
                // the database deletion already happened.
                if (data?.database_deleted === true) {
                    setBusinesses((current) =>
                        current.filter(
                            (item) =>
                                item.business_id !== business.business_id
                        )
                    );
                }

                throw new Error(
                    data?.error ||
                    "The server did not confirm complete deletion of both business data and its owner authentication account."
                );
            }

            // Remove the business only after complete server confirmation.
            setBusinesses((current) =>
                current.filter(
                    (item) =>
                        item.business_id !== business.business_id
                )
            );

            if (transferBusinessId === business.business_id) {
                setTransferBusinessId("");
                setTransferResult(null);
            }

            showMessage(
                "Business deleted",
                `${business.business_name}, its tenant records, and its associated hidden owner authentication account have been permanently deleted.`
            );
        } catch (error) {
            console.error(
                "Permanent business deletion failed:",
                error
            );

            showMessage(
                "Delete failed",
                error instanceof Error
                    ? error.message
                    : "Could not permanently delete the business. Check the Edge Function logs before trying again."
            );
        } finally {
            setDeletingBusinessId(null);
        }
    };

    const deleteBusinessPermanently = (
        business: PlatformBusiness
    ) => {
        if (
            !isPlatformAdmin ||
            updatingBusinessId ||
            deletingBusinessId
        ) {
            return;
        }

        const confirmationMessage =
            `PERMANENTLY DELETE ${business.business_name}?\n\n` +
            "This action cannot be undone. It will remove the business, owner records, staff memberships, products, sales and sale items, stock movements, stock adjustment requests, customers, customer credits, credit payments, expenses, registrations and the associated hidden owner authentication account.\n\n" +
            "Staff authentication accounts that may be shared with other businesses are not deleted; only their membership in this business is removed.\n\n" +
            "Only continue if you are certain you want to permanently remove this business.";

        if (Platform.OS === "web") {
            const confirmed =
                typeof window !== "undefined" &&
                window.confirm(confirmationMessage);

            if (confirmed) {
                void performBusinessDelete(business);
            }

            return;
        }

        Alert.alert(
            "Delete business permanently",
            confirmationMessage,
            [
                {
                    text: "Cancel",
                    style: "cancel",
                },
                {
                    text: "Delete Permanently",
                    style: "destructive",
                    onPress: () =>
                        void performBusinessDelete(business),
                },
            ]
        );
    };

    // --------------------------------------------------
    // REGISTER BUSINESS
    // --------------------------------------------------

    const registerBusiness = async () => {
        if (saving) return;

        const cleanName = businessName.trim();
        const cleanEmail = ownerEmail.trim().toLowerCase();

        if (!isPlatformAdmin) {
            showMessage(
                "Access denied",
                "Only the platform administrator can register businesses."
            );
            return;
        }

        if (!cleanName) {
            showMessage(
                "Missing business name",
                "Enter the name of the business."
            );
            return;
        }

        if (cleanName.length > 150) {
            showMessage(
                "Business name too long",
                "The business name cannot exceed 150 characters."
            );
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            showMessage(
                "Invalid email",
                "Enter a valid business owner's email address."
            );
            return;
        }

        setSaving(true);
        setResult(null);

        try {
            const { data, error } =
                await supabase.functions.invoke<RegisterBusinessResponse>(
                    "register-business",
                    {
                        body: {
                            name: cleanName,
                            email: cleanEmail,
                        },
                    }
                );

            if (error) {
                throw new Error(data?.error || error.message);
            }

            if (!data?.success || !data.business) {
                throw new Error(
                    data?.error ||
                    "The business registration response was incomplete."
                );
            }

            setResult(data);
            setBusinessName("");
            setOwnerEmail("");

            await loadBusinesses();

            showMessage(
                "Business registered",
                `${data.business.name} has been registered successfully.\n\n` +
                `Owner email: ${cleanEmail}\n\n` +
                "Owner status: Pending activation.\n\n" +
                "The owner must use this email when activating the business and create a password specifically for this business."
            );
        } catch (error) {
            console.error("Platform business registration error:", error);

            showMessage(
                "Registration failed",
                error instanceof Error
                    ? error.message
                    : "An unexpected error occurred."
            );
        } finally {
            setSaving(false);
        }
    };

    // --------------------------------------------------
    // TRANSFER BUSINESS OWNERSHIP
    // --------------------------------------------------

    const transferBusinessOwnership = async () => {
        if (transferring) return;

        if (!isPlatformAdmin) {
            showMessage(
                "Access denied",
                "Only the platform administrator can transfer ownership."
            );
            return;
        }

        const selectedBusiness = businesses.find(
            (business) =>
                business.business_id === transferBusinessId
        );

        if (!selectedBusiness) {
            showMessage(
                "Select a business",
                "Choose the business whose ownership you want to transfer."
            );
            return;
        }

        if (!selectedBusiness.owner_user_id) {
            showMessage(
                "Owner not found",
                "This business has no active owner ID. The transfer backend may need to be updated for the new business-specific owner-account model."
            );
            return;
        }

        const cleanEmail = transferEmail.trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            showMessage(
                "Invalid email",
                "Enter a valid new owner's email address."
            );
            return;
        }

        if (
            selectedBusiness.owner_email?.trim().toLowerCase() ===
            cleanEmail
        ) {
            showMessage(
                "Same owner",
                "This email already belongs to the current business owner."
            );
            return;
        }

        const executeTransfer = async () => {
            setTransferring(true);
            setTransferResult(null);

            try {
                const { data, error } =
                    await supabase.functions.invoke<TransferBusinessOwnerResponse>(
                        "transfer-business-owner",
                        {
                            body: {
                                businessId:
                                    selectedBusiness.business_id,
                                currentOwnerUserId:
                                    selectedBusiness.owner_user_id,
                                email: cleanEmail,
                            },
                        }
                    );

                if (error) {
                    throw new Error(data?.error || error.message);
                }

                if (!data?.success) {
                    throw new Error(
                        data?.error ||
                        "Business ownership transfer failed."
                    );
                }

                setTransferResult(data);
                setTransferEmail("");
                setTransferBusinessId("");

                await loadBusinesses();

                showMessage(
                    "Ownership transferred",
                    `${selectedBusiness.business_name} now belongs to ${cleanEmail}.`
                );
            } catch (error) {
                console.error("Ownership transfer failed:", error);

                showMessage(
                    "Transfer failed",
                    error instanceof Error
                        ? error.message
                        : "Could not transfer business ownership."
                );
            } finally {
                setTransferring(false);
            }
        };

        const confirmationMessage =
            `You are about to transfer ownership of ${selectedBusiness.business_name} to ${cleanEmail}.\n\n` +
            "The current owner's membership will be terminated. The business and its records will remain intact.\n\n" +
            "Continue only if you have verified the new owner's email.";

        if (Platform.OS === "web") {
            const confirmed =
                typeof window !== "undefined" &&
                window.confirm(confirmationMessage);

            if (confirmed) {
                await executeTransfer();
            }

            return;
        }

        Alert.alert(
            "Confirm ownership transfer",
            confirmationMessage,
            [
                {
                    text: "Cancel",
                    style: "cancel",
                },
                {
                    text: "Transfer ownership",
                    style: "destructive",
                    onPress: () => void executeTransfer(),
                },
            ]
        );
    };

    // --------------------------------------------------
    // ACCESS CONTROL
    // --------------------------------------------------

    if (!isPlatformAdmin) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.deniedContainer}>
                    <Ionicons
                        name="lock-closed-outline"
                        size={55}
                        color="#DC2626"
                    />
                    <Text style={styles.deniedTitle}>
                        Access denied
                    </Text>
                    <Text style={styles.deniedDescription}>
                        This section is restricted to the platform
                        administrator.
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    // --------------------------------------------------
    // MAIN SCREEN
    // --------------------------------------------------

    return (
        <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={
                    Platform.OS === "ios" ? "padding" : undefined
                }
            >
                {/* HEADER */}

                <View style={styles.header}>
                    <View style={styles.headerIcon}>
                        <Ionicons
                            name="shield-checkmark-outline"
                            size={27}
                            color="#7C3AED"
                        />
                    </View>

                    <View style={styles.headerText}>
                        <Text style={styles.title}>
                            Platform Administration
                        </Text>
                        <Text style={styles.subtitle}>
                            Manage MUZAPH business registration
                        </Text>
                    </View>

                    <TouchableOpacity
                        onPress={() => void handleSignOut()}
                        disabled={signingOut}
                        activeOpacity={0.7}
                        style={styles.signOutButton}
                    >
                        {signingOut ? (
                            <ActivityIndicator
                                size="small"
                                color="#DC2626"
                            />
                        ) : (
                            <>
                                <Ionicons
                                    name="log-out-outline"
                                    size={19}
                                    color="#DC2626"
                                />
                                <Text style={styles.signOutText}>
                                    Sign Out
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    {/* ADMIN INFORMATION */}

                    <View style={styles.infoCard}>
                        <Ionicons
                            name="shield-checkmark-outline"
                            size={27}
                            color="#7C3AED"
                        />

                        <View style={styles.infoText}>
                            <Text style={styles.infoTitle}>
                                Platform administrator
                            </Text>

                            <Text style={styles.infoDescription}>
                                Every MUZAPH business must be registered
                                by a platform administrator. The owner's
                                real email can be reused for multiple
                                businesses, but every business receives
                                its own separate owner account and
                                password.
                            </Text>
                        </View>
                    </View>

                    {/* REGISTER BUSINESS */}

                    <Text style={styles.sectionTitle}>
                        Register a new business
                    </Text>

                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Business name
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={businessName}
                            onChangeText={setBusinessName}
                            placeholder="e.g. Example Paints Ltd"
                            placeholderTextColor="#94A3B8"
                            autoCapitalize="words"
                            editable={!saving}
                        />
                    </View>

                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Business owner's email
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={ownerEmail}
                            onChangeText={setOwnerEmail}
                            placeholder="owner@example.com"
                            placeholderTextColor="#94A3B8"
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!saving}
                        />

                        <Text style={styles.helperText}>
                            This is the owner's real email address.
                            It may be used for more than one MUZAPH
                            business.
                        </Text>
                    </View>

                    <TouchableOpacity
                        style={[
                            styles.primaryButton,
                            saving && styles.disabledButton,
                        ]}
                        onPress={() => void registerBusiness()}
                        disabled={saving}
                    >
                        {saving ? (
                            <ActivityIndicator color="#FFFFFF" />
                        ) : (
                            <Ionicons
                                name="business-outline"
                                size={21}
                                color="#FFFFFF"
                            />
                        )}

                        <Text style={styles.primaryButtonText}>
                            {saving
                                ? "Registering business..."
                                : "Register Business"}
                        </Text>
                    </TouchableOpacity>

                    {/* REGISTRATION RESULT */}

                    {result?.business && (
                        <View style={styles.resultCard}>
                            <View style={styles.resultHeading}>
                                <Ionicons
                                    name="checkmark-circle"
                                    size={25}
                                    color="#16A34A"
                                />

                                <Text style={styles.resultTitle}>
                                    Business created successfully
                                </Text>
                            </View>

                            <Text style={styles.detailLabel}>
                                Business name
                            </Text>
                            <Text style={styles.detailValue}>
                                {result.business.name}
                            </Text>

                            <Text style={styles.detailLabel}>
                                Business URL identifier
                            </Text>
                            <Text style={styles.detailValue}>
                                {result.business.slug}
                            </Text>

                            <Text style={styles.detailLabel}>
                                Owner email
                            </Text>
                            <Text style={styles.detailValue}>
                                {result.owner?.email ||
                                    "Not returned"}
                            </Text>

                            <Text style={styles.detailLabel}>
                                Owner status
                            </Text>

                            <View style={styles.pendingBadge}>
                                <Ionicons
                                    name="time-outline"
                                    size={17}
                                    color="#B45309"
                                />
                                <Text style={styles.pendingBadgeText}>
                                    Pending activation
                                </Text>
                            </View>

                            <View style={styles.activationInfo}>
                                <Ionicons
                                    name="information-circle-outline"
                                    size={21}
                                    color="#2563EB"
                                />

                                <Text
                                    style={
                                        styles.activationInfoText
                                    }
                                >
                                    The platform administrator does not
                                    create or know the owner's password.
                                    The owner will activate this business
                                    separately and create a password
                                    specifically for this business.
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* REGISTERED BUSINESSES */}

                    <View style={styles.businessesSection}>
                        <View style={styles.businessesHeader}>
                            <View
                                style={
                                    styles.businessesHeadingText
                                }
                            >
                                <Text style={styles.sectionTitle}>
                                    Registered Businesses
                                </Text>

                                <Text
                                    style={styles.businessesSubtitle}
                                >
                                    {businesses.length} registered
                                    business
                                    {businesses.length === 1
                                        ? ""
                                        : "es"}
                                </Text>
                            </View>

                            <TouchableOpacity
                                style={[
                                    styles.refreshButton,
                                    businessesLoading &&
                                    styles.disabledButton,
                                ]}
                                onPress={() =>
                                    void loadBusinesses()
                                }
                                disabled={businessesLoading}
                            >
                                {businessesLoading ? (
                                    <ActivityIndicator
                                        color="#7C3AED"
                                        size="small"
                                    />
                                ) : (
                                    <Ionicons
                                        name="refresh-outline"
                                        size={19}
                                        color="#7C3AED"
                                    />
                                )}

                                <Text
                                    style={
                                        styles.refreshButtonText
                                    }
                                >
                                    Refresh
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {businessesLoading &&
                            businesses.length === 0 ? (
                            <View
                                style={styles.businessMessage}
                            >
                                <ActivityIndicator
                                    color="#7C3AED"
                                />

                                <Text
                                    style={
                                        styles.businessesSubtitle
                                    }
                                >
                                    Loading registered
                                    businesses...
                                </Text>
                            </View>
                        ) : businessesError ? (
                            <View
                                style={styles.businessMessage}
                            >
                                <Ionicons
                                    name="alert-circle-outline"
                                    size={22}
                                    color="#DC2626"
                                />

                                <Text
                                    style={
                                        styles.businessErrorText
                                    }
                                >
                                    {businessesError}
                                </Text>
                            </View>
                        ) : businesses.length === 0 ? (
                            <View
                                style={styles.businessMessage}
                            >
                                <Ionicons
                                    name="business-outline"
                                    size={25}
                                    color="#64748B"
                                />

                                <Text
                                    style={
                                        styles.businessesSubtitle
                                    }
                                >
                                    No registered businesses
                                    found.
                                </Text>
                            </View>
                        ) : (
                            businesses.map((business) => {
                                const isUpdating =
                                    updatingBusinessId ===
                                    business.business_id;

                                const isDeleting =
                                    deletingBusinessId ===
                                    business.business_id;

                                const isBusinessBusy =
                                    isUpdating || isDeleting;

                                const isActive =
                                    business.business_status ===
                                    "active";

                                const ownerStatus =
                                    business.owner_account_status ||
                                    (business.owner_user_id
                                        ? business.owner_membership_status ||
                                        "active"
                                        : "pending");

                                const ownerIsPending =
                                    ownerStatus === "pending";

                                return (
                                    <View
                                        key={
                                            business.business_id
                                        }
                                        style={
                                            styles.businessCard
                                        }
                                    >
                                        {/* BUSINESS HEADER */}

                                        <View
                                            style={
                                                styles.businessCardHeading
                                            }
                                        >
                                            <View
                                                style={
                                                    styles.businessIcon
                                                }
                                            >
                                                <Ionicons
                                                    name="business-outline"
                                                    size={22}
                                                    color="#7C3AED"
                                                />
                                            </View>

                                            <View
                                                style={
                                                    styles.businessNameContainer
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.businessName
                                                    }
                                                >
                                                    {
                                                        business.business_name
                                                    }
                                                </Text>

                                                <Text
                                                    style={
                                                        styles.businessSlug
                                                    }
                                                >
                                                    {
                                                        business.business_slug
                                                    }
                                                </Text>
                                            </View>
                                        </View>

                                        <View
                                            style={
                                                styles.businessDivider
                                            }
                                        />

                                        <Text
                                            style={
                                                styles.businessDetailLabel
                                            }
                                        >
                                            Business ID
                                        </Text>

                                        <Text
                                            selectable
                                            style={
                                                styles.businessId
                                            }
                                        >
                                            {
                                                business.business_id
                                            }
                                        </Text>

                                        <Text
                                            style={
                                                styles.businessDetailLabel
                                            }
                                        >
                                            Registration date
                                        </Text>

                                        <Text
                                            style={
                                                styles.businessDetailValue
                                            }
                                        >
                                            {business.business_created_at
                                                ? new Date(
                                                    business.business_created_at
                                                ).toLocaleString()
                                                : "Not available"}
                                        </Text>

                                        <Text
                                            style={
                                                styles.businessDetailLabel
                                            }
                                        >
                                            Business owner
                                        </Text>

                                        <Text
                                            style={
                                                styles.businessDetailValue
                                            }
                                        >
                                            {business.owner_email ||
                                                "No owner email"}
                                        </Text>

                                        <Text
                                            style={
                                                styles.businessDetailLabel
                                            }
                                        >
                                            Owner activation
                                        </Text>

                                        <View
                                            style={[
                                                styles.statusBadge,
                                                ownerIsPending
                                                    ? styles.pendingStatusBadge
                                                    : styles.activeStatusBadge,
                                            ]}
                                        >
                                            <Ionicons
                                                name={
                                                    ownerIsPending
                                                        ? "time-outline"
                                                        : "checkmark-circle-outline"
                                                }
                                                size={16}
                                                color={
                                                    ownerIsPending
                                                        ? "#B45309"
                                                        : "#166534"
                                                }
                                            />

                                            <Text
                                                style={[
                                                    styles.statusBadgeText,
                                                    ownerIsPending
                                                        ? styles.pendingStatusText
                                                        : styles.activeStatusText,
                                                ]}
                                            >
                                                {ownerIsPending
                                                    ? "PENDING ACTIVATION"
                                                    : String(
                                                        ownerStatus
                                                    ).toUpperCase()}
                                            </Text>
                                        </View>

                                        <Text
                                            style={
                                                styles.businessDetailLabel
                                            }
                                        >
                                            Business status
                                        </Text>

                                        <View
                                            style={[
                                                styles.statusBadge,
                                                isActive
                                                    ? styles.activeStatusBadge
                                                    : styles.inactiveStatusBadge,
                                            ]}
                                        >
                                            <Ionicons
                                                name={
                                                    isActive
                                                        ? "checkmark-circle-outline"
                                                        : "pause-circle-outline"
                                                }
                                                size={16}
                                                color={isActive ? "#166534" : "#B91C1C"}
                                            />

                                            <Text
                                                style={[
                                                    styles.statusBadgeText,
                                                    isActive
                                                        ? styles.activeStatusText
                                                        : styles.inactiveStatusText,
                                                ]}
                                            >
                                                {isActive ? "ACTIVE" : "DEACTIVATED"}
                                            </Text>
                                        </View>

                                        {/* VIEW BUSINESS DETAILS */}

                                        <TouchableOpacity
                                            style={
                                                styles.detailsButton
                                            }
                                            onPress={() =>
                                                viewBusinessDetails(
                                                    business
                                                )
                                            }
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons
                                                name="eye-outline"
                                                size={19}
                                                color="#7C3AED"
                                            />

                                            <Text
                                                style={
                                                    styles.detailsButtonText
                                                }
                                            >
                                                View Business Details
                                            </Text>
                                        </TouchableOpacity>

                                        {/* BUSINESS STATUS */}

                                        <TouchableOpacity
                                            style={[
                                                styles.businessStatusButton,
                                                isActive
                                                    ? styles.deactivateButton
                                                    : styles.activateButton,
                                                isUpdating &&
                                                styles.disabledButton,
                                            ]}
                                            onPress={() =>
                                                updateBusinessStatus(
                                                    business,
                                                    isActive
                                                        ? "inactive"
                                                        : "active"
                                                )
                                            }
                                            disabled={
                                                isUpdating ||
                                                updatingBusinessId !==
                                                null
                                            }
                                        >
                                            {isUpdating ? (
                                                <ActivityIndicator
                                                    color="#FFFFFF"
                                                    size="small"
                                                />
                                            ) : (
                                                <Ionicons
                                                    name={
                                                        isActive
                                                            ? "power-outline"
                                                            : "checkmark-circle-outline"
                                                    }
                                                    size={19}
                                                    color="#FFFFFF"
                                                />
                                            )}

                                            <Text
                                                style={
                                                    styles.businessStatusButtonText
                                                }
                                            >
                                                {isUpdating
                                                    ? "Updating..."
                                                    : isActive
                                                        ? "Deactivate Business"
                                                        : "Activate Business"}
                                            </Text>
                                        </TouchableOpacity>

                                        {/* DELETE BUSINESS PERMANENTLY */}

                                        <TouchableOpacity
                                            style={[
                                                styles.deleteBusinessButton,
                                                isBusinessBusy &&
                                                styles.disabledButton,
                                            ]}
                                            onPress={() =>
                                                deleteBusinessPermanently(
                                                    business
                                                )
                                            }
                                            disabled={
                                                isBusinessBusy ||
                                                updatingBusinessId !==
                                                null ||
                                                deletingBusinessId !==
                                                null
                                            }
                                            activeOpacity={0.8}
                                        >
                                            {isDeleting ? (
                                                <ActivityIndicator
                                                    color="#FFFFFF"
                                                    size="small"
                                                />
                                            ) : (
                                                <Ionicons
                                                    name="trash-outline"
                                                    size={19}
                                                    color="#FFFFFF"
                                                />
                                            )}

                                            <Text
                                                style={
                                                    styles.deleteBusinessButtonText
                                                }
                                            >
                                                {isDeleting
                                                    ? "Deleting Business..."
                                                    : "Delete Permanently"}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                );
                            })
                        )}
                    </View>

                    {/* TRANSFER BUSINESS OWNERSHIP */}

                    <View style={styles.transferCard}>
                        <TouchableOpacity
                            style={
                                styles.transferDropdownHeader
                            }
                            onPress={() =>
                                setTransferSectionExpanded(
                                    (previous) => !previous
                                )
                            }
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Transfer Business Ownership"
                            accessibilityState={{
                                expanded:
                                    transferSectionExpanded,
                            }}
                        >
                            <View
                                style={styles.transferHeading}
                            >
                                <Ionicons
                                    name="swap-horizontal-outline"
                                    size={25}
                                    color="#C2410C"
                                />

                                <Text
                                    style={styles.transferTitle}
                                >
                                    Transfer Business Ownership
                                </Text>
                            </View>

                            <Ionicons
                                name={
                                    transferSectionExpanded
                                        ? "chevron-up-outline"
                                        : "chevron-down-outline"
                                }
                                size={23}
                                color="#C2410C"
                            />
                        </TouchableOpacity>

                        {transferSectionExpanded && (
                            <View>
                                <Text
                                    style={
                                        styles.transferDescription
                                    }
                                >
                                    Transfer an existing business to
                                    another owner without creating a
                                    new business or deleting its
                                    records.
                                </Text>

                                <Text
                                    style={styles.label}
                                >
                                    Select existing business
                                </Text>

                                {businesses.map((business) => {
                                    const selected =
                                        transferBusinessId ===
                                        business.business_id;

                                    return (
                                        <TouchableOpacity
                                            key={
                                                business.business_id
                                            }
                                            onPress={() => {
                                                setTransferBusinessId(
                                                    business.business_id
                                                );
                                                setTransferResult(
                                                    null
                                                );
                                            }}
                                            disabled={
                                                transferring
                                            }
                                            style={[
                                                styles.transferBusinessOption,
                                                selected &&
                                                styles.transferBusinessOptionSelected,
                                            ]}
                                        >
                                            <Ionicons
                                                name={
                                                    selected
                                                        ? "radio-button-on"
                                                        : "radio-button-off"
                                                }
                                                size={20}
                                                color="#C2410C"
                                            />

                                            <View
                                                style={
                                                    styles.transferBusinessText
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.transferBusinessName
                                                    }
                                                >
                                                    {
                                                        business.business_name
                                                    }
                                                </Text>

                                                <Text
                                                    style={
                                                        styles.transferCurrentOwner
                                                    }
                                                >
                                                    Current owner:{" "}
                                                    {business.owner_email ||
                                                        "Unknown"}
                                                </Text>
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}

                                <View
                                    style={
                                        styles.transferInputContainer
                                    }
                                >
                                    <Text
                                        style={styles.label}
                                    >
                                        New owner's email address
                                    </Text>

                                    <TextInput
                                        style={styles.input}
                                        value={transferEmail}
                                        onChangeText={
                                            setTransferEmail
                                        }
                                        placeholder="newowner@example.com"
                                        placeholderTextColor="#94A3B8"
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        editable={
                                            !transferring
                                        }
                                    />
                                </View>

                                <TouchableOpacity
                                    onPress={() =>
                                        void transferBusinessOwnership()
                                    }
                                    disabled={
                                        transferring ||
                                        businessesLoading
                                    }
                                    style={[
                                        styles.transferButton,
                                        (transferring ||
                                            businessesLoading) &&
                                        styles.disabledButton,
                                    ]}
                                >
                                    {transferring ? (
                                        <ActivityIndicator
                                            color="#FFFFFF"
                                        />
                                    ) : (
                                        <Ionicons
                                            name="swap-horizontal-outline"
                                            size={20}
                                            color="#FFFFFF"
                                        />
                                    )}

                                    <Text
                                        style={
                                            styles.transferButtonText
                                        }
                                    >
                                        {transferring
                                            ? "Transferring ownership..."
                                            : "Transfer Ownership"}
                                    </Text>
                                </TouchableOpacity>

                                {transferResult && (
                                    <View
                                        style={
                                            styles.transferResult
                                        }
                                    >
                                        <Text
                                            style={
                                                styles.transferResultTitle
                                            }
                                        >
                                            Ownership transferred
                                            successfully
                                        </Text>

                                        <Text
                                            style={
                                                styles.detailLabel
                                            }
                                        >
                                            New owner
                                        </Text>

                                        <Text
                                            style={
                                                styles.detailValue
                                            }
                                        >
                                            {transferResult
                                                .newOwner?.email ||
                                                "Not returned"}
                                        </Text>

                                        <Text
                                            style={
                                                styles.transferExistingText
                                            }
                                        >
                                            The new owner must complete
                                            the appropriate MUZAPH
                                            owner activation process
                                            for this business. No
                                            password is created or
                                            displayed by the platform
                                            administrator.
                                        </Text>
                                    </View>
                                )}
                            </View>
                        )}
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

const styles = StyleSheet.create({
    flex: {
        flex: 1,
    },

    safeArea: {
        flex: 1,
        backgroundColor: "#F8FAFC",
    },

    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 18,
        paddingVertical: 14,
        backgroundColor: "#FFFFFF",
        borderBottomWidth: 1,
        borderBottomColor: "#E2E8F0",
    },

    headerIcon: {
        width: 46,
        height: 46,
        borderRadius: 13,
        backgroundColor: "#F3E8FF",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },

    headerText: {
        flex: 1,
    },

    title: {
        fontSize: 20,
        fontWeight: "800",
        color: "#0F172A",
    },

    subtitle: {
        fontSize: 13,
        color: "#64748B",
        marginTop: 3,
    },

    signOutButton: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: "#FEF2F2",
    },

    signOutText: {
        fontSize: 13,
        fontWeight: "600",
        color: "#DC2626",
    },

    content: {
        padding: 18,
        paddingBottom: 50,
    },

    infoCard: {
        flexDirection: "row",
        padding: 16,
        borderRadius: 16,
        backgroundColor: "#F3E8FF",
        marginBottom: 25,
        gap: 12,
    },

    infoText: {
        flex: 1,
    },

    infoTitle: {
        fontSize: 15,
        fontWeight: "700",
        color: "#581C87",
    },

    infoDescription: {
        fontSize: 13,
        lineHeight: 20,
        color: "#475569",
        marginTop: 5,
    },

    sectionTitle: {
        fontSize: 18,
        fontWeight: "800",
        color: "#0F172A",
        marginBottom: 18,
    },

    field: {
        marginBottom: 17,
    },

    label: {
        fontSize: 13,
        fontWeight: "700",
        color: "#334155",
        marginBottom: 8,
    },

    input: {
        minHeight: 51,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 12,
        backgroundColor: "#FFFFFF",
        paddingHorizontal: 14,
        fontSize: 15,
        color: "#0F172A",
    },

    helperText: {
        fontSize: 12,
        lineHeight: 18,
        color: "#64748B",
        marginTop: 7,
    },

    primaryButton: {
        minHeight: 54,
        backgroundColor: "#7C3AED",
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 10,
        paddingHorizontal: 14,
        marginTop: 7,
    },

    primaryButtonText: {
        fontSize: 15,
        color: "#FFFFFF",
        fontWeight: "800",
        flexShrink: 1,
        textAlign: "center",
    },

    disabledButton: {
        opacity: 0.6,
    },

    resultCard: {
        padding: 17,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#E2E8F0",
        borderRadius: 16,
        marginTop: 25,
    },

    resultHeading: {
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        marginBottom: 17,
    },

    resultTitle: {
        fontSize: 16,
        fontWeight: "800",
        color: "#166534",
        flex: 1,
    },

    detailLabel: {
        fontSize: 12,
        fontWeight: "700",
        color: "#64748B",
        marginTop: 12,
    },

    detailValue: {
        fontSize: 15,
        fontWeight: "600",
        color: "#0F172A",
        marginTop: 4,
    },

    pendingBadge: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 7,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: "#FEF3C7",
    },

    pendingBadgeText: {
        fontSize: 12,
        fontWeight: "800",
        color: "#B45309",
    },

    activationInfo: {
        flexDirection: "row",
        gap: 9,
        marginTop: 18,
        padding: 13,
        borderRadius: 12,
        backgroundColor: "#EFF6FF",
        borderWidth: 1,
        borderColor: "#BFDBFE",
    },

    activationInfoText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 19,
        color: "#334155",
    },

    businessesSection: {
        marginTop: 30,
    },

    businessesHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 16,
        gap: 10,
    },

    businessesHeadingText: {
        flex: 1,
    },

    businessesSubtitle: {
        fontSize: 13,
        color: "#64748B",
        marginTop: 5,
    },

    refreshButton: {
        minHeight: 40,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: "#F3E8FF",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
    },

    refreshButtonText: {
        fontSize: 13,
        fontWeight: "700",
        color: "#7C3AED",
    },

    businessMessage: {
        minHeight: 85,
        padding: 16,
        borderRadius: 13,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#E2E8F0",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
    },

    businessErrorText: {
        flex: 1,
        color: "#DC2626",
        fontSize: 13,
    },

    businessCard: {
        padding: 16,
        borderRadius: 15,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#E2E8F0",
        marginBottom: 13,
    },

    businessCardHeading: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
    },

    businessIcon: {
        width: 43,
        height: 43,
        borderRadius: 12,
        backgroundColor: "#F3E8FF",
        alignItems: "center",
        justifyContent: "center",
    },

    businessNameContainer: {
        flex: 1,
    },

    businessName: {
        fontSize: 16,
        fontWeight: "800",
        color: "#0F172A",
    },

    businessSlug: {
        fontSize: 12,
        color: "#64748B",
        marginTop: 3,
    },

    businessDivider: {
        height: 1,
        backgroundColor: "#E2E8F0",
        marginVertical: 14,
    },

    businessDetailLabel: {
        fontSize: 11,
        fontWeight: "800",
        color: "#64748B",
        marginTop: 10,
        textTransform: "uppercase",
    },

    businessDetailValue: {
        fontSize: 14,
        fontWeight: "600",
        color: "#0F172A",
        marginTop: 4,
    },

    businessId: {
        fontSize: 11,
        color: "#64748B",
        marginTop: 4,
        lineHeight: 17,
    },

    activeBusiness: {
        color: "#166534",
    },

    inactiveBusiness: {
        color: "#B45309",
    },

    inactiveStatusBadge: {
        backgroundColor: "#FEE2E2",
    },

    inactiveStatusText: {
        color: "#B91C1C",
    },

    statusBadge: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 7,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 999,
    },

    pendingStatusBadge: {
        backgroundColor: "#FEF3C7",
    },

    activeStatusBadge: {
        backgroundColor: "#DCFCE7",
    },

    statusBadgeText: {
        fontSize: 11,
        fontWeight: "800",
    },

    pendingStatusText: {
        color: "#B45309",
    },

    activeStatusText: {
        color: "#166534",
    },

    detailsButton: {
        minHeight: 47,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: "#DDD6FE",
        backgroundColor: "#FAF5FF",
        marginTop: 17,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 12,
    },

    detailsButtonText: {
        color: "#7C3AED",
        fontSize: 14,
        fontWeight: "800",
    },

    businessStatusButton: {
        minHeight: 49,
        borderRadius: 11,
        marginTop: 10,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 12,
    },

    deactivateButton: {
        backgroundColor: "#DC2626",
    },

    activateButton: {
        backgroundColor: "#16A34A",
    },

    businessStatusButtonText: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "800",
    },

    deleteBusinessButton: {
        minHeight: 49,
        borderRadius: 11,
        marginTop: 10,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 12,
        backgroundColor: "#991B1B",
    },

    deleteBusinessButtonText: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "800",
    },

    // --------------------------------------------------
    // TRANSFER OWNERSHIP
    // --------------------------------------------------

    transferCard: {
        marginTop: 30,
        marginBottom: 28,
        padding: 18,
        borderRadius: 16,
        backgroundColor: "#FFF7ED",
        borderWidth: 1,
        borderColor: "#FED7AA",
    },

    transferDropdownHeader: {
        minHeight: 42,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },

    transferHeading: {
        flexDirection: "row",
        alignItems: "center",
        flex: 1,
    },

    transferTitle: {
        marginLeft: 9,
        fontSize: 17,
        fontWeight: "700",
        color: "#9A3412",
        flex: 1,
    },

    transferDescription: {
        fontSize: 13,
        lineHeight: 20,
        color: "#7C2D12",
        marginTop: 12,
        marginBottom: 18,
    },

    transferBusinessOption: {
        flexDirection: "row",
        alignItems: "center",
        padding: 12,
        marginTop: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        backgroundColor: "#FFFFFF",
    },

    transferBusinessOptionSelected: {
        borderColor: "#C2410C",
        backgroundColor: "#FFEDD5",
    },

    transferBusinessText: {
        marginLeft: 10,
        flex: 1,
    },

    transferBusinessName: {
        fontWeight: "700",
        color: "#1E293B",
    },

    transferCurrentOwner: {
        fontSize: 12,
        color: "#64748B",
        marginTop: 3,
    },

    transferInputContainer: {
        marginTop: 18,
    },

    transferButton: {
        marginTop: 18,
        minHeight: 49,
        borderRadius: 10,
        backgroundColor: "#C2410C",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
    },

    transferButtonText: {
        color: "#FFFFFF",
        fontWeight: "700",
        marginLeft: 9,
    },

    transferResult: {
        marginTop: 18,
        padding: 13,
        borderRadius: 10,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#BBF7D0",
    },

    transferResultTitle: {
        fontSize: 15,
        fontWeight: "700",
        color: "#166534",
        marginBottom: 8,
    },

    transferExistingText: {
        color: "#166534",
        marginTop: 10,
        fontSize: 13,
        lineHeight: 19,
    },

    // --------------------------------------------------
    // ACCESS DENIED
    // --------------------------------------------------

    deniedContainer: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 30,
    },

    deniedTitle: {
        marginTop: 15,
        fontSize: 21,
        fontWeight: "800",
        color: "#0F172A",
    },

    deniedDescription: {
        marginTop: 8,
        fontSize: 14,
        lineHeight: 21,
        color: "#64748B",
        textAlign: "center",
    },
});
