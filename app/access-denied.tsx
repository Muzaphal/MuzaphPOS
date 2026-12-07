import { useState } from "react";
import { Alert, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";

export default function AccessDeniedScreen() {
    const [loading, setLoading] = useState(false);

    async function signOut() {
        setLoading(true);

        try {
            const { error } = await supabase.auth.signOut();

            if (error) {
                Alert.alert("Sign-out failed", error.message);
            }
        } catch {
            Alert.alert("Error", "Unable to sign out. Please try again.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <SafeAreaView className="flex-1 justify-center bg-gray-50 px-6">
            <View className="rounded-2xl border border-gray-100 bg-white p-6">
                <Text className="text-xl font-extrabold text-gray-900">
                    Business access unavailable
                </Text>

                <Text className="mt-3 leading-6 text-gray-600">
                    We couldn't verify your access to Dar Paint SMC Ltd.
                    Check your internet connection. If this continues,
                    ask your business administrator to verify your
                    membership.
                </Text>

                <TouchableOpacity
                    onPress={signOut}
                    disabled={loading}
                    className="mt-6 items-center rounded-xl bg-blue-700 py-4"
                >
                    <Text className="font-bold text-white">
                        {loading ? "Signing out..." : "Sign out"}
                    </Text>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}