
import { useCallback, useEffect, useRef, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Linking,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

import {
    useRouter,
    useLocalSearchParams,
} from "expo-router";

import type { EmailOtpType } from "@supabase/supabase-js";

import { supabase } from "../../lib/supabase";

export default function AuthCallbackScreen() {
    const router = useRouter();
    const routeParams = useLocalSearchParams();

    const processedUrls = useRef(new Set<string>());
    const processingUrls = useRef(new Set<string>());
    const mountedRef = useRef(false);

    const [verifying, setVerifying] = useState(true);
    const [verified, setVerified] = useState(false);
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [saving, setSaving] = useState(false);

    /*
     * Build a safe URL from parameters received by Expo Router.
     * This allows the callback to process authentication
     * parameters even when Linking.getInitialURL() returns null.
     */

    const routerQuery = new URLSearchParams();

    Object.entries(routeParams).forEach(([key, value]) => {
        if (typeof value === "string") {
            routerQuery.set(key, value);
        } else if (Array.isArray(value)) {
            value.forEach((item) => {
                if (typeof item === "string") {
                    routerQuery.append(key, item);
                }
            });
        }
    });

    const authKeys = [
        "access_token",
        "refresh_token",
        "code",
        "token_hash",
        "error",
        "error_code",
        "error_description",
    ];

    const hasRouterAuthParams = authKeys.some((key) => {
        const value = routeParams[key];

        return (
            (typeof value === "string" && value.length > 0) ||
            (Array.isArray(value) &&
                typeof value[0] === "string" &&
                value[0].length > 0)
        );
    });

    const routerAuthUrl =
        `posapp://auth/callback?${routerQuery.toString()}`;

    /*
     * Process authentication URLs.
     */

    const processAuthUrl = useCallback(
        async (rawUrl: string) => {
            if (!mountedRef.current) return;

            if (
                processedUrls.current.has(rawUrl) ||
                processingUrls.current.has(rawUrl)
            ) {
                return;
            }

            processingUrls.current.add(rawUrl);

            try {
                /*
                 * =====================================================
                 * CALLBACK DEEP-LINK DIAGNOSTIC
                 * =====================================================
                 *
                 * This intentionally logs ONLY parameter names and
                 * boolean presence checks.
                 *
                 * It does NOT log access tokens, refresh tokens,
                 * token hashes, codes, or the complete URL.
                 */

                const parsed = new URL(rawUrl);

                const query = new URLSearchParams(parsed.search);

                const hash = new URLSearchParams(
                    parsed.hash.replace(/^#/, "")
                );

                console.log(
                    "CALLBACK DEEP LINK RECEIVED:",
                    {
                        scheme: parsed.protocol,
                        host: parsed.host,
                        pathname: parsed.pathname,

                        queryKeys: Array.from(query.keys()),

                        hashKeys: Array.from(hash.keys()),

                        hasAccessToken:
                            query.has("access_token") ||
                            hash.has("access_token"),

                        hasRefreshToken:
                            query.has("refresh_token") ||
                            hash.has("refresh_token"),

                        hasCode:
                            query.has("code") ||
                            hash.has("code"),

                        hasTokenHash:
                            query.has("token_hash") ||
                            hash.has("token_hash"),

                        type:
                            query.get("type") ||
                            hash.get("type") ||
                            "NONE",
                    }
                );

                /*
                 * =====================================================
                 * END CALLBACK DEEP-LINK DIAGNOSTIC
                 * =====================================================
                 */

                const getParam = (key: string) =>
                    query.get(key) ?? hash.get(key);

                /*
                 * Check for authentication errors.
                 */

                const error = getParam("error");

                const errorCode = getParam("error_code");

                const errorDescription =
                    getParam("error_description");

                if (
                    error ||
                    errorCode ||
                    errorDescription
                ) {
                    throw new Error(
                        errorDescription ||
                        errorCode ||
                        error ||
                        "Authentication failed."
                    );
                }

                /*
                 * METHOD 1:
                 * Supabase session tokens.
                 */

                const accessToken =
                    getParam("access_token");

                const refreshToken =
                    getParam("refresh_token");

                if (
                    accessToken &&
                    refreshToken
                ) {
                    const {
                        data,
                        error: sessionError,
                    } =
                        await supabase.auth.setSession({
                            access_token:
                                accessToken,
                            refresh_token:
                                refreshToken,
                        });

                    if (sessionError) {
                        throw sessionError;
                    }

                    if (
                        !data.session ||
                        !data.user
                    ) {
                        throw new Error(
                            "Supabase did not return a valid authenticated session."
                        );
                    }

                    processedUrls.current.add(
                        rawUrl
                    );

                    if (mountedRef.current) {
                        setVerified(true);
                    }

                    return;
                }

                /*
                 * METHOD 2:
                 * PKCE authorization code.
                 */

                const code =
                    query.get("code");

                if (code) {
                    const {
                        data,
                        error: codeError,
                    } =
                        await supabase.auth.exchangeCodeForSession(
                            code
                        );

                    if (codeError) {
                        throw codeError;
                    }

                    if (
                        !data.session ||
                        !data.user
                    ) {
                        throw new Error(
                            "The authentication code was accepted, but no session was returned."
                        );
                    }

                    processedUrls.current.add(
                        rawUrl
                    );

                    if (mountedRef.current) {
                        setVerified(true);
                    }

                    return;
                }

                /*
                 * METHOD 3:
                 * Supabase token hash.
                 */

                const tokenHash =
                    getParam("token_hash");

                const type =
                    getParam("type");

                if (
                    tokenHash &&
                    type
                ) {
                    const allowedTypes:
                        EmailOtpType[] = [
                            "invite",
                            "recovery",
                        ];

                    if (
                        !allowedTypes.includes(
                            type as EmailOtpType
                        )
                    ) {
                        throw new Error(
                            "This authentication link has an invalid type."
                        );
                    }

                    const {
                        data,
                        error: verifyError,
                    } =
                        await supabase.auth.verifyOtp({
                            token_hash:
                                tokenHash,
                            type:
                                type as EmailOtpType,
                        });

                    if (verifyError) {
                        throw verifyError;
                    }

                    if (
                        !data.session ||
                        !data.user
                    ) {
                        throw new Error(
                            "The authentication token was accepted, but no session was created."
                        );
                    }

                    processedUrls.current.add(
                        rawUrl
                    );

                    if (mountedRef.current) {
                        setVerified(true);
                    }

                    return;
                }

                /*
                 * Do not accept an existing session as proof
                 * of a new invitation.
                 */

                throw new Error(
                    "The invitation URL did not contain authentication credentials. Please request a fresh owner access link."
                );

            } catch (error) {
                if (mountedRef.current) {
                    setVerified(false);

                    Alert.alert(
                        "Invitation verification failed",
                        error instanceof Error
                            ? error.message
                            : "Unable to verify your invitation. Please request a new link."
                    );
                }
            } finally {
                processingUrls.current.delete(
                    rawUrl
                );

                if (mountedRef.current) {
                    setVerifying(false);
                }
            }
        },
        []
    );

    /*
     * Set up Android/iOS deep-link listener and inspect
     * the initial URL.
     */

    useEffect(() => {
        mountedRef.current = true;

        const subscription =
            Linking.addEventListener(
                "url",
                ({ url }) => {
                    console.log(
                        "AUTH CALLBACK: Incoming URL event received."
                    );

                    /*
                     * =================================================
                     * NATIVE DEEP-LINK DIAGNOSTIC
                     * =================================================
                     *
                     * processAuthUrl() also performs this diagnostic,
                     * but this log proves that the native Linking
                     * listener itself received the URL.
                     */

                    try {
                        const parsed =
                            new URL(url);

                        const query =
                            new URLSearchParams(
                                parsed.search
                            );

                        const hash =
                            new URLSearchParams(
                                parsed.hash.replace(
                                    /^#/,
                                    ""
                                )
                            );

                        console.log(
                            "CALLBACK NATIVE URL DIAGNOSTIC:",
                            {
                                scheme:
                                    parsed.protocol,

                                host:
                                    parsed.host,

                                pathname:
                                    parsed.pathname,

                                queryKeys:
                                    Array.from(
                                        query.keys()
                                    ),

                                hashKeys:
                                    Array.from(
                                        hash.keys()
                                    ),

                                hasAccessToken:
                                    query.has(
                                        "access_token"
                                    ) ||
                                    hash.has(
                                        "access_token"
                                    ),

                                hasRefreshToken:
                                    query.has(
                                        "refresh_token"
                                    ) ||
                                    hash.has(
                                        "refresh_token"
                                    ),

                                hasCode:
                                    query.has(
                                        "code"
                                    ) ||
                                    hash.has(
                                        "code"
                                    ),

                                hasTokenHash:
                                    query.has(
                                        "token_hash"
                                    ) ||
                                    hash.has(
                                        "token_hash"
                                    ),

                                type:
                                    query.get(
                                        "type"
                                    ) ||
                                    hash.get(
                                        "type"
                                    ) ||
                                    "NONE",
                            }
                        );
                    } catch {
                        console.log(
                            "CALLBACK NATIVE URL DIAGNOSTIC: Unable to parse incoming URL."
                        );
                    }

                    void processAuthUrl(
                        url
                    );
                }
            );

        async function checkInitialUrl() {
            try {
                const initialUrl =
                    await Linking.getInitialURL();

                console.log(
                    "AUTH CALLBACK INITIAL URL:",
                    initialUrl
                        ? "[URL RECEIVED]"
                        : "[NO URL]"
                );

                if (
                    !mountedRef.current
                ) {
                    return;
                }

                if (initialUrl) {
                    await processAuthUrl(
                        initialUrl
                    );

                    return;
                }

                /*
                 * Expo Router may already have received the
                 * parameters. Let the router parameter effect
                 * below process them.
                 */

                if (hasRouterAuthParams) {
                    console.log(
                        "AUTH CALLBACK: Waiting for Expo Router authentication parameters."
                    );

                    return;
                }

                console.log(
                    "AUTH CALLBACK: No invitation URL received."
                );

                setVerifying(false);

            } catch (error) {
                if (mountedRef.current) {
                    setVerifying(false);

                    Alert.alert(
                        "Link error",
                        error instanceof Error
                            ? error.message
                            : "Unable to read the invitation link."
                    );
                }
            }
        }

        void checkInitialUrl();

        return () => {
            mountedRef.current = false;

            subscription.remove();
        };
    }, [
        processAuthUrl,
        hasRouterAuthParams,
    ]);

    /*
     * Process authentication parameters delivered
     * directly through Expo Router.
     */

    useEffect(() => {
        if (!hasRouterAuthParams) {
            return;
        }

        console.log(
            "AUTH CALLBACK: Authentication parameters received through Expo Router."
        );

        void processAuthUrl(
            routerAuthUrl
        );

    }, [
        hasRouterAuthParams,
        routerAuthUrl,
        processAuthUrl,
    ]);

    /*
     * Set the owner's password.
     */

    async function handleSetPassword() {
        if (password.length < 8) {
            Alert.alert(
                "Password too short",
                "Your password must contain at least 8 characters."
            );

            return;
        }

        if (
            password !==
            confirmPassword
        ) {
            Alert.alert(
                "Passwords do not match",
                "Please enter the same password in both fields."
            );

            return;
        }

        setSaving(true);

        try {
            const {
                data,
                error,
            } =
                await supabase.auth.updateUser({
                    password,
                });

            if (error) {
                throw error;
            }

            if (!data.user) {
                throw new Error(
                    "Your account could not be updated. Please sign in again."
                );
            }

            Alert.alert(
                "Account ready",
                "Your password has been set. You can now access your business workspace.",
                [
                    {
                        text: "Continue",
                        onPress: () =>
                            router.replace("/"),
                    },
                ]
            );

        } catch (error) {
            Alert.alert(
                "Password setup failed",
                error instanceof Error
                    ? error.message
                    : "Unable to set your password. Please try again."
            );

        } finally {
            setSaving(false);
        }
    }

    /*
     * Verification screen.
     */

    if (verifying) {
        return (
            <View className="flex-1 items-center justify-center bg-gray-50 px-6">

                <ActivityIndicator
                    size="large"
                    color="#1D4ED8"
                />

                <Text className="mt-4 text-gray-700">
                    Verifying your invitation...
                </Text>

            </View>
        );
    }

    /*
     * Invalid invitation screen.
     */

    if (!verified) {
        return (
            <View className="flex-1 items-center justify-center bg-gray-50 px-6">

                <Text className="text-xl font-bold text-gray-900">
                    Invitation not verified
                </Text>

                <Text className="mt-3 text-center text-gray-600">
                    Please open a valid invitation link or ask
                    your administrator to send another invitation.
                </Text>

                <TouchableOpacity
                    onPress={() =>
                        router.replace(
                            "/login"
                        )
                    }
                    className="mt-6 rounded-xl bg-blue-700 px-6 py-3"
                >
                    <Text className="font-semibold text-white">
                        Go to login
                    </Text>
                </TouchableOpacity>

            </View>
        );
    }

    /*
     * Password setup screen.
     */

    return (
        <View className="flex-1 justify-center bg-gray-50 px-6">

            <View className="rounded-2xl bg-white p-6 shadow-sm">

                <Text className="text-2xl font-bold text-gray-900">
                    Set your password
                </Text>

                <Text className="mt-2 text-gray-600">
                    Your invitation has been verified.
                    Create a password to access your business account.
                </Text>

                <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="New password"
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="mt-6 rounded-xl border border-gray-300 px-4 py-3"
                />

                <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Confirm new password"
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="mt-4 rounded-xl border border-gray-300 px-4 py-3"
                />

                <TouchableOpacity
                    onPress={handleSetPassword}
                    disabled={saving}
                    className="mt-6 items-center rounded-xl bg-blue-700 py-4"
                >
                    {saving ? (
                        <ActivityIndicator color="#FFFFFF" />
                    ) : (
                        <Text className="font-bold text-white">
                            Save password
                        </Text>
                    )}
                </TouchableOpacity>

            </View>

        </View>
    );
}