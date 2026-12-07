import { useState } from "react";
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { useBusinessAuth } from "../lib/AuthContext";

export default function BusinessSelectorScreen() {
    const { businesses, switchBusiness } = useBusinessAuth();

    const [switchingId, setSwitchingId] = useState<string | null>(null);

    const handleSelectBusiness = async (businessId: string) => {
        if (switchingId) return;

        try {
            setSwitchingId(businessId);

            await switchBusiness(businessId);
        } catch (error) {
            console.error("Business switching error:", error);

            Alert.alert(
                "Unable to open business",
                error instanceof Error
                    ? error.message
                    : "Something went wrong. Please try again."
            );
        } finally {
            setSwitchingId(null);
        }
    };

    return (
        <View className="flex-1 bg-slate-950">
            <ScrollView
                contentContainerStyle={{
                    flexGrow: 1,
                    justifyContent: "center",
                    padding: 24,
                }}
            >
                <View className="mb-10 items-center">
                    <View className="mb-5 h-16 w-16 items-center justify-center rounded-2xl bg-blue-600">
                        <Text className="text-2xl font-bold text-white">
                            M
                        </Text>
                    </View>

                    <Text className="text-3xl font-bold text-white">
                        MUZAPH
                    </Text>

                    <Text className="mt-2 text-base text-slate-400">
                        Business Management Platform
                    </Text>
                </View>

                <View className="mb-7">
                    <Text className="text-2xl font-bold text-white">
                        Choose a business
                    </Text>

                    <Text className="mt-2 text-sm leading-6 text-slate-400">
                        Select the business workspace you want to access.
                        Each business has its own products, sales and inventory.
                    </Text>
                </View>

                {businesses.length === 0 ? (
                    <View className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                        <Text className="text-center text-base text-slate-300">
                            No active business workspaces were found for your
                            account.
                        </Text>
                    </View>
                ) : (
                    <View className="gap-4">
                        {businesses.map((business) => {
                            const isLoading = switchingId === business.id;
                            const isDisabled = switchingId !== null;

                            return (
                                <TouchableOpacity
                                    key={business.id}
                                    activeOpacity={0.8}
                                    disabled={isDisabled}
                                    onPress={() =>
                                        handleSelectBusiness(business.id)
                                    }
                                    className="rounded-2xl border border-slate-700 bg-slate-900 p-5"
                                >
                                    <View className="flex-row items-center">
                                        <View className="mr-4 h-12 w-12 items-center justify-center rounded-xl bg-blue-600/20">
                                            <Text className="text-xl font-bold text-blue-400">
                                                {business.name
                                                    .charAt(0)
                                                    .toUpperCase()}
                                            </Text>
                                        </View>

                                        <View className="flex-1">
                                            <Text className="text-lg font-semibold text-white">
                                                {business.name}
                                            </Text>

                                            <Text className="mt-1 text-xs text-slate-400">
                                                Business workspace
                                            </Text>
                                        </View>

                                        {isLoading ? (
                                            <ActivityIndicator color="#60A5FA" />
                                        ) : (
                                            <Text className="text-2xl text-blue-400">
                                                ›
                                            </Text>
                                        )}
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}

                <Text className="mt-10 text-center text-xs text-slate-500">
                    Your business data is securely separated between
                    workspaces.
                </Text>
            </ScrollView>
        </View>
    );
}