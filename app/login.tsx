import React, { useState } from "react";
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
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";

function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

type OwnerLoginResponse = {
    success: boolean;
    code?: string;
    error?: string;
    message?: string;
    details?: string;
    businessId?: string;
    businessName?: string;
    businessSlug?: string;
    ownerEmail?: string;
    session?: {
        access_token: string;
        refresh_token: string;
        expires_in?: number;
        expires_at?: number;
        token_type?: string;
    };
};

type ActivateOwnerResponse = {
    success: boolean;
    error?: string;
    message?: string;
    details?: string;
    businessId?: string;
    businessName?: string;
    ownerEmail?: string;
    status?: string;
    autoLogin?: boolean;
    session?: {
        access_token: string;
        refresh_token: string;
        expires_in?: number;
        expires_at?: number;
        token_type?: string;
    };
};

export default function LoginScreen() {
    const [loginEmail, setLoginEmail] = useState("");
    const [loginPassword, setLoginPassword] = useState("");
    const [loginLoading, setLoginLoading] = useState(false);
    const [loginPasswordVisible, setLoginPasswordVisible] =
        useState(false);

    const [activationMode, setActivationMode] = useState(false);
    const [businessName, setBusinessName] = useState("");
    const [ownerEmail, setOwnerEmail] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [activationLoading, setActivationLoading] =
        useState(false);
    const [activationPasswordVisible, setActivationPasswordVisible] =
        useState(false);

    function showMessage(title: string, message: string) {
        if (Platform.OS === "web") {
            if (typeof window !== "undefined") {
                window.alert(`${title} \n\n${message} `);
            }

            return;
        }

        Alert.alert(title, message);
    }

    /**
     * Extract the actual error returned by a Supabase Edge Function.
     *
     * Supabase FunctionsHttpError often contains the original
     * Response object in error.context.
     */
    async function getEdgeFunctionErrorMessage(
        error: unknown,
        fallback = "Unable to contact the MUZAPH server.",
    ): Promise<string> {
        try {
            const functionError = error as {
                message?: string;
                context?: unknown;
            };

            const context = functionError?.context;

            if (
                context &&
                typeof context === "object" &&
                "text" in context &&
                typeof (context as Response).text === "function"
            ) {
                const response = context as Response;

                let responseBody = "";

                try {
                    responseBody = await response.text();
                } catch (readError) {
                    console.error(
                        "Could not read Edge Function response:",
                        readError,
                    );
                }

                if (responseBody.trim()) {
                    try {
                        const parsed = JSON.parse(
                            responseBody,
                        ) as {
                            code?: string;
                            error?: string;
                            message?: string;
                            details?: string;
                        };

                        const serverMessage =
                            parsed.error ||
                            parsed.message ||
                            parsed.details;

                        if (serverMessage) {
                            return serverMessage;
                        }
                    } catch {
                        return responseBody.trim();
                    }
                }
            }

            if (
                functionError?.message &&
                functionError.message !==
                "Edge Function returned a non-2xx status code"
            ) {
                return functionError.message;
            }
        } catch (readError) {
            console.error(
                "Error while extracting Edge Function error:",
                readError,
            );
        }

        return fallback;
    }

    async function handleSignIn() {
        const email = loginEmail.trim().toLowerCase();

        if (!email || !loginPassword) {
            showMessage(
                "Missing details",
                "Enter your email and password.",
            );
            return;
        }

        if (!isValidEmail(email)) {
            showMessage(
                "Invalid email",
                "Enter a valid email address.",
            );
            return;
        }

        setLoginLoading(true);

        try {
            /*
             * ----------------------------------------------------------
             * 1. Try normal Supabase Auth first.
             * ----------------------------------------------------------
             *
             * This handles:
             * - Platform administrators
             * - Existing normal Auth users
             * - Existing staff accounts
             */

            const directResult =
                await supabase.auth.signInWithPassword({
                    email,
                    password: loginPassword,
                });

            if (
                !directResult.error &&
                directResult.data.session
            ) {
                return;
            }

            /*
             * ----------------------------------------------------------
             * 2. Try MUZAPH business-owner login.
             * ----------------------------------------------------------
             *
             * The Edge Function resolves the real owner email to
             * the correct hidden business-specific Auth account.
             */

            const { data, error } =
                await supabase.functions.invoke<OwnerLoginResponse>(
                    "business-owner-login",
                    {
                        body: {
                            email,
                            password: loginPassword,
                        },
                    },
                );

            /*
             * ----------------------------------------------------------
             * SUCCESSFUL BUSINESS OWNER LOGIN
             * ----------------------------------------------------------
             */

            if (
                !error &&
                data?.success &&
                data.session
            ) {
                const { error: sessionError } =
                    await supabase.auth.setSession({
                        access_token:
                            data.session.access_token,
                        refresh_token:
                            data.session.refresh_token,
                    });

                if (!sessionError) {
                    return;
                }

                console.error(
                    "Owner session error:",
                    sessionError,
                );

                showMessage(
                    "Sign-in failed",
                    "The business login was successful, but the session could not be installed. Please try again.",
                );

                return;
            }

            /*
             * ----------------------------------------------------------
             * EDGE FUNCTION ERROR
             * ----------------------------------------------------------
             *
             * IMPORTANT:
             *
             * The Edge Function intentionally returns HTTP 403 for
             * an inactive business.
             *
             * Example:
             *
             * {
             *   success: false,
             *   code: "BUSINESS_INACTIVE",
             *   error: "This business has been deactivated..."
             * }
             *
             * Supabase places the HTTP response inside error.context,
             * so read the response body before displaying the message.
             */

            if (error) {
                const actualErrorMessage =
                    await getEdgeFunctionErrorMessage(
                        error,
                        "We couldn't sign you in. Check your email and password, then try again.",
                    );

                /*
                 * If the backend says the business is inactive,
                 * give the user the specific deactivation message.
                 */
                if (
                    actualErrorMessage.toLowerCase().includes(
                        "deactivated",
                    )
                ) {
                    showMessage(
                        "Business deactivated",
                        actualErrorMessage,
                    );

                    return;
                }

                showMessage(
                    "Sign-in failed",
                    actualErrorMessage,
                );

                return;
            }

            /*
             * ----------------------------------------------------------
             * EDGE FUNCTION RETURNED HTTP 2XX BUT success=false
             * ----------------------------------------------------------
             */

            if (!data?.success) {
                if (
                    data?.code === "BUSINESS_INACTIVE"
                ) {
                    showMessage(
                        "Business deactivated",
                        data.error ||
                        "This business has been deactivated. Please contact the MUZAPH platform administrator.",
                    );

                    return;
                }

                showMessage(
                    "Sign-in failed",
                    data?.error ||
                    data?.message ||
                    "We couldn't sign you in. Check your email and password, then try again.",
                );

                return;
            }

            /*
             * ----------------------------------------------------------
             * SUCCESS WITHOUT SESSION
             * ----------------------------------------------------------
             */

            if (!data.session) {
                showMessage(
                    "Sign-in failed",
                    "The server did not return a valid login session.",
                );

                return;
            }

            showMessage(
                "Sign-in failed",
                "We couldn't complete your sign-in. Please try again.",
            );
        } catch (error) {
            console.error("Login error:", error);

            showMessage(
                "Connection error",
                "Unable to contact MUZAPH. Check your internet connection and try again.",
            );
        } finally {
            setLoginLoading(false);
        }
    }

    async function handleActivateBusiness() {
        const cleanBusinessName = businessName
            .trim()
            .replace(/\s+/g, " ");

        const cleanOwnerEmail =
            ownerEmail.trim().toLowerCase();

        if (!cleanBusinessName) {
            showMessage(
                "Missing business name",
                "Enter the business name registered by the MUZAPH platform administrator.",
            );
            return;
        }

        if (!isValidEmail(cleanOwnerEmail)) {
            showMessage(
                "Invalid email",
                "Enter the same owner email that was registered by the platform administrator.",
            );
            return;
        }

        if (newPassword.length < 8) {
            showMessage(
                "Password too short",
                "Your business password must contain at least 8 characters.",
            );
            return;
        }

        if (newPassword !== confirmPassword) {
            showMessage(
                "Passwords do not match",
                "Enter the same password in both password fields.",
            );
            return;
        }

        setActivationLoading(true);

        try {
            const { data, error } =
                await supabase.functions.invoke<ActivateOwnerResponse>(
                    "activate-business-owner",
                    {
                        body: {
                            businessName: cleanBusinessName,
                            ownerEmail: cleanOwnerEmail,
                            password: newPassword,
                        },
                    },
                );

            console.log(
                "ACTIVATE BUSINESS RESPONSE:",
                data,
            );

            console.log(
                "ACTIVATE BUSINESS ERROR:",
                error,
            );

            if (error) {
                const actualErrorMessage =
                    await getEdgeFunctionErrorMessage(
                        error,
                        "Business activation failed.",
                    );

                console.error(
                    "ACTIVATE BUSINESS ACTUAL ERROR:",
                    actualErrorMessage,
                );

                throw new Error(actualErrorMessage);
            }

            if (!data?.success) {
                throw new Error(
                    data?.error ||
                    data?.message ||
                    data?.details ||
                    "Business activation could not be completed.",
                );
            }

            /*
             * ----------------------------------------------------------
             * AUTOMATIC LOGIN
             * ----------------------------------------------------------
             */

            if (
                data.session &&
                data.autoLogin
            ) {
                const {
                    error: sessionError,
                } = await supabase.auth.setSession({
                    access_token:
                        data.session.access_token,
                    refresh_token:
                        data.session.refresh_token,
                });

                if (sessionError) {
                    throw sessionError;
                }

                return;
            }

            /*
             * ----------------------------------------------------------
             * ACTIVATION SUCCESS WITHOUT AUTO LOGIN
             * ----------------------------------------------------------
             */

            setActivationMode(false);

            setLoginEmail(cleanOwnerEmail);
            setLoginPassword("");

            setBusinessName("");
            setOwnerEmail("");
            setNewPassword("");
            setConfirmPassword("");

            showMessage(
                "Business activated",
                `${data.businessName ||
                cleanBusinessName
                } has been activated.Sign in using the email and password you just created.`,
            );
        } catch (error) {
            console.error(
                "Business activation error:",
                error,
            );

            const message =
                error instanceof Error
                    ? error.message
                    : "Unable to activate this business.";

            showMessage(
                "Activation failed",
                message,
            );
        } finally {
            setActivationLoading(false);
        }
    }

    /*
     * ============================================================
     * BUSINESS ACTIVATION SCREEN
     * ============================================================
     */

    if (activationMode) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <KeyboardAvoidingView
                    style={styles.flex}
                    behavior={
                        Platform.OS === "ios"
                            ? "padding"
                            : undefined
                    }
                >
                    <ScrollView
                        contentContainerStyle={
                            styles.scrollContent
                        }
                        keyboardShouldPersistTaps="handled"
                    >
                        <View style={styles.card}>
                            <View style={styles.logo}>
                                <Ionicons
                                    name="business-outline"
                                    size={34}
                                    color="#FFFFFF"
                                />
                            </View>

                            <Text style={styles.title}>
                                Activate your business
                            </Text>

                            <Text style={styles.subtitle}>
                                Enter the business details that the
                                MUZAPH platform administrator registered
                                for you, then create a password for this
                                business.
                            </Text>

                            <Text style={styles.label}>
                                Business name
                            </Text>

                            <TextInput
                                value={businessName}
                                onChangeText={setBusinessName}
                                placeholder="e.g. Dar Paint SMC Ltd"
                                placeholderTextColor="#94A3B8"
                                autoCapitalize="words"
                                autoCorrect={false}
                                editable={!activationLoading}
                                style={styles.input}
                            />

                            <Text style={styles.label}>
                                Owner email
                            </Text>

                            <TextInput
                                value={ownerEmail}
                                onChangeText={setOwnerEmail}
                                placeholder="owner@example.com"
                                placeholderTextColor="#94A3B8"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                editable={!activationLoading}
                                style={styles.input}
                            />

                            <Text style={styles.label}>
                                Create password
                            </Text>

                            <View style={styles.passwordRow}>
                                <TextInput
                                    value={newPassword}
                                    onChangeText={setNewPassword}
                                    placeholder="At least 8 characters"
                                    placeholderTextColor="#94A3B8"
                                    secureTextEntry={
                                        !activationPasswordVisible
                                    }
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    editable={!activationLoading}
                                    style={styles.passwordInput}
                                />

                                <TouchableOpacity
                                    onPress={() =>
                                        setActivationPasswordVisible(
                                            (value) => !value,
                                        )
                                    }
                                    style={styles.eyeButton}
                                >
                                    <Ionicons
                                        name={
                                            activationPasswordVisible
                                                ? "eye-off-outline"
                                                : "eye-outline"
                                        }
                                        size={21}
                                        color="#64748B"
                                    />
                                </TouchableOpacity>
                            </View>

                            <Text style={styles.label}>
                                Confirm password
                            </Text>

                            <TextInput
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                placeholder="Enter the password again"
                                placeholderTextColor="#94A3B8"
                                secureTextEntry
                                autoCapitalize="none"
                                autoCorrect={false}
                                editable={!activationLoading}
                                style={styles.input}
                            />

                            <TouchableOpacity
                                style={[
                                    styles.primaryButton,
                                    activationLoading &&
                                    styles.disabledButton,
                                ]}
                                onPress={() =>
                                    void handleActivateBusiness()
                                }
                                disabled={activationLoading}
                            >
                                {activationLoading ? (
                                    <ActivityIndicator color="#FFFFFF" />
                                ) : (
                                    <Ionicons
                                        name="checkmark-circle-outline"
                                        size={21}
                                        color="#FFFFFF"
                                    />
                                )}

                                <Text
                                    style={
                                        styles.primaryButtonText
                                    }
                                >
                                    {activationLoading
                                        ? "Activating business..."
                                        : "Activate Business"}
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => {
                                    if (!activationLoading) {
                                        setActivationMode(false);
                                    }
                                }}
                                disabled={activationLoading}
                                style={styles.secondaryButton}
                            >
                                <Text
                                    style={
                                        styles.secondaryButtonText
                                    }
                                >
                                    Back to login
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>
        );
    }

    /*
     * ============================================================
     * NORMAL LOGIN SCREEN
     * ============================================================
     */

    return (
        <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={
                    Platform.OS === "ios"
                        ? "padding"
                        : undefined
                }
            >
                <ScrollView
                    contentContainerStyle={
                        styles.scrollContent
                    }
                    keyboardShouldPersistTaps="handled"
                >
                    <View style={styles.card}>
                        <View style={styles.logo}>
                            <Ionicons
                                name="storefront-outline"
                                size={38}
                                color="#FFFFFF"
                            />
                        </View>

                        <Text style={styles.title}>
                            MUZAPH
                        </Text>

                        <Text style={styles.subtitle}>
                            Business Management Platform
                        </Text>

                        <Text style={styles.label}>
                            Email
                        </Text>

                        <TextInput
                            value={loginEmail}
                            onChangeText={setLoginEmail}
                            placeholder="Enter your email"
                            placeholderTextColor="#94A3B8"
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!loginLoading}
                            style={styles.input}
                        />

                        <Text style={styles.label}>
                            Password
                        </Text>

                        <View style={styles.passwordRow}>
                            <TextInput
                                value={loginPassword}
                                onChangeText={setLoginPassword}
                                placeholder="Enter your password"
                                placeholderTextColor="#94A3B8"
                                secureTextEntry={
                                    !loginPasswordVisible
                                }
                                autoCapitalize="none"
                                autoCorrect={false}
                                editable={!loginLoading}
                                style={styles.passwordInput}
                            />

                            <TouchableOpacity
                                onPress={() =>
                                    setLoginPasswordVisible(
                                        (value) => !value,
                                    )
                                }
                                style={styles.eyeButton}
                            >
                                <Ionicons
                                    name={
                                        loginPasswordVisible
                                            ? "eye-off-outline"
                                            : "eye-outline"
                                    }
                                    size={21}
                                    color="#64748B"
                                />
                            </TouchableOpacity>
                        </View>

                        <TouchableOpacity
                            style={[
                                styles.primaryButton,
                                loginLoading &&
                                styles.disabledButton,
                            ]}
                            onPress={() =>
                                void handleSignIn()
                            }
                            disabled={loginLoading}
                        >
                            {loginLoading ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Ionicons
                                    name="log-in-outline"
                                    size={21}
                                    color="#FFFFFF"
                                />
                            )}

                            <Text
                                style={
                                    styles.primaryButtonText
                                }
                            >
                                {loginLoading
                                    ? "Signing in..."
                                    : "Log In"}
                            </Text>
                        </TouchableOpacity>

                        <View style={styles.dividerRow}>
                            <View style={styles.divider} />

                            <Text
                                style={
                                    styles.dividerText
                                }
                            >
                                FIRST TIME
                            </Text>

                            <View style={styles.divider} />
                        </View>

                        <TouchableOpacity
                            style={
                                styles.activationButton
                            }
                            onPress={() =>
                                setActivationMode(true)
                            }
                            disabled={loginLoading}
                        >
                            <Ionicons
                                name="business-outline"
                                size={20}
                                color="#1D4ED8"
                            />

                            <Text
                                style={
                                    styles.activationButtonText
                                }
                            >
                                Activate your business
                            </Text>
                        </TouchableOpacity>

                        <Text style={styles.footerText}>
                            Businesses must first be registered
                            by a MUZAPH platform administrator.
                        </Text>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    flex: {
        flex: 1,
    },

    safeArea: {
        flex: 1,
        backgroundColor: "#F8FAFC",
    },

    scrollContent: {
        flexGrow: 1,
        justifyContent: "center",
        padding: 24,
    },

    card: {
        width: "100%",
        maxWidth: 480,
        alignSelf: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 20,
        padding: 24,
        borderWidth: 1,
        borderColor: "#E2E8F0",
    },

    logo: {
        width: 72,
        height: 72,
        borderRadius: 22,
        backgroundColor: "#1D4ED8",
        alignItems: "center",
        justifyContent: "center",
        alignSelf: "center",
        marginBottom: 18,
    },

    title: {
        fontSize: 29,
        fontWeight: "800",
        color: "#0F172A",
        textAlign: "center",
    },

    subtitle: {
        fontSize: 14,
        color: "#64748B",
        textAlign: "center",
        marginTop: 5,
        marginBottom: 26,
    },

    label: {
        fontSize: 14,
        fontWeight: "700",
        color: "#334155",
        marginBottom: 8,
        marginTop: 12,
    },

    input: {
        width: "100%",
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 12,
        backgroundColor: "#FFFFFF",
        paddingHorizontal: 14,
        paddingVertical: 13,
        fontSize: 16,
        color: "#0F172A",
    },

    passwordRow: {
        flexDirection: "row",
        alignItems: "center",
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 12,
        backgroundColor: "#FFFFFF",
    },

    passwordInput: {
        flex: 1,
        paddingHorizontal: 14,
        paddingVertical: 13,
        fontSize: 16,
        color: "#0F172A",
    },

    eyeButton: {
        paddingHorizontal: 14,
        paddingVertical: 12,
    },

    primaryButton: {
        marginTop: 22,
        minHeight: 50,
        borderRadius: 12,
        backgroundColor: "#1D4ED8",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 9,
    },

    disabledButton: {
        opacity: 0.65,
    },

    primaryButtonText: {
        color: "#FFFFFF",
        fontSize: 16,
        fontWeight: "800",
    },

    dividerRow: {
        flexDirection: "row",
        alignItems: "center",
        marginTop: 24,
        gap: 10,
    },

    divider: {
        flex: 1,
        height: 1,
        backgroundColor: "#E2E8F0",
    },

    dividerText: {
        fontSize: 11,
        fontWeight: "800",
        color: "#94A3B8",
    },

    activationButton: {
        marginTop: 18,
        minHeight: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#93C5FD",
        backgroundColor: "#EFF6FF",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 8,
    },

    activationButtonText: {
        color: "#1D4ED8",
        fontSize: 15,
        fontWeight: "800",
    },

    secondaryButton: {
        marginTop: 14,
        alignItems: "center",
        paddingVertical: 10,
    },

    secondaryButtonText: {
        color: "#475569",
        fontSize: 14,
        fontWeight: "700",
    },

    footerText: {
        marginTop: 18,
        fontSize: 12,
        lineHeight: 18,
        color: "#64748B",
        textAlign: "center",
    },
});