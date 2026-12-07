import { useMemo, useState, useCallback } from "react";
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StatusBar,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { exportLocalBackup } from "../../lib/exportLocalBackup";
import { getCloudDashboardData } from "../../lib/dashboardService";
import { useBusinessAuth } from "../../lib/AuthContext";
import { supabase } from "../../lib/supabase";
import { useCartStore, formatUGX } from "../../store/useCartStore";

type MetricCardProps = {
    title: string;
    value: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    background: string;
};

function MetricCard({
    title,
    value,
    subtitle,
    icon,
    color,
    background,
}: MetricCardProps) {
    return (
        <View
            className="mb-3 rounded-2xl border border-gray-100 bg-white p-4"
            style={{ width: "48.5%" }}
        >
            <View
                className="mb-4 h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: background }}
            >
                <Ionicons name={icon} size={22} color={color} />
            </View>

            <Text className="text-xs font-medium text-gray-500">
                {title}
            </Text>

            <Text
                className="mt-1 text-lg font-extrabold text-gray-900"
                numberOfLines={1}
                adjustsFontSizeToFit
            >
                {value}
            </Text>

            <Text className="mt-2 text-xs text-gray-400">
                {subtitle}
            </Text>
        </View>
    );
}

type ActionProps = {
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    background: string;
    onPress: () => void;
};

function QuickAction({
    title,
    subtitle,
    icon,
    color,
    background,
    onPress,
}: ActionProps) {
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.75}
            className="mb-3 flex-row items-center rounded-2xl border border-gray-100 bg-white p-4"
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${subtitle}`}
        >
            <View
                className="mr-3 h-12 w-12 items-center justify-center rounded-xl"
                style={{ backgroundColor: background }}
            >
                <Ionicons name={icon} size={24} color={color} />
            </View>

            <View className="flex-1">
                <Text className="font-bold text-gray-900">
                    {title}
                </Text>

                <Text className="mt-1 text-xs text-gray-500">
                    {subtitle}
                </Text>
            </View>

            <Ionicons
                name="chevron-forward"
                size={20}
                color="#9CA3AF"
            />
        </TouchableOpacity>
    );
}

export default function HomeScreen() {
    const router = useRouter();

    const {
        role,
        business,
        isPlatformAdmin,
    } = useBusinessAuth();

    const normalizedRole = role?.toLowerCase();

    const isOwner = normalizedRole === "owner";
    const isManager = normalizedRole === "manager";
    const isCashier = normalizedRole === "cashier";

    const canViewFinancialSummary =
        isOwner || isManager;

    const canManageInventory =
        isOwner;

    const canViewInventory =
        isOwner || isManager;

    const canManageExpenses =
        isOwner || isManager;

    const credits = useCartStore(
        (state) => state.credits
    );

    const [cloudSales, setCloudSales] = useState<
        Awaited<
            ReturnType<typeof getCloudDashboardData>
        >["sales"]
    >([]);

    const [cloudProducts, setCloudProducts] = useState<
        Awaited<
            ReturnType<typeof getCloudDashboardData>
        >["products"]
    >([]);

    const [cloudLoading, setCloudLoading] =
        useState(true);

    const [cloudError, setCloudError] =
        useState<string | null>(null);

    /*
     * --------------------------------------------------
     * ACTIVE BUSINESS
     * --------------------------------------------------
     *
     * The business comes from AuthContext.
     *
     * Example:
     *
     * Test Paint Company
     * id = 3147878d-8624-42c4-8c30-8dfa7a4b9fd5
     *
     * Dar Paint
     * id = e303b585-0cc7-4c1a-ae31-319bd820b289
     *
     * The dashboard must never choose one of these
     * IDs itself.
     */

    const activeBusinessId = business?.id ?? null;
    const activeBusinessName =
        business?.name ?? "Business";

    const metrics = useMemo(() => {
        const now = new Date();

        const isToday = (
            dateString: string
        ) => {
            const date = new Date(dateString);

            return (
                !Number.isNaN(date.getTime()) &&
                date.getFullYear() ===
                now.getFullYear() &&
                date.getMonth() ===
                now.getMonth() &&
                date.getDate() ===
                now.getDate()
            );
        };

        const todaySales =
            cloudSales.filter((sale) =>
                isToday(sale.created_at)
            );

        const todayTotal =
            todaySales.reduce(
                (sum, sale) =>
                    sum +
                    (Number(sale.total) || 0),
                0
            );

        const totalRevenue =
            cloudSales.reduce(
                (sum, sale) =>
                    sum +
                    (Number(sale.total) || 0),
                0
            );

        const outstandingDebts =
            credits.reduce(
                (sum, credit) =>
                    sum +
                    (Number(credit.balance) || 0),
                0
            );

        const inventoryValue =
            cloudProducts.reduce(
                (sum, product) =>
                    sum +
                    Math.max(
                        0,
                        Number(
                            product.cost_price
                        ) || 0
                    ) *
                    Math.max(
                        0,
                        Number(product.stock) || 0
                    ),
                0
            );

        const lowStockItems =
            cloudProducts.filter(
                (product) =>
                    Number(product.stock) <=
                    Math.max(
                        0,
                        Number(
                            product.low_stock_threshold
                        ) || 0
                    )
            ).length;

        return {
            todayTotal,
            totalRevenue,
            outstandingDebts,
            inventoryValue,
            transactionCount:
                todaySales.length,
            lowStockItems,
            productCount:
                cloudProducts.length,
        };
    }, [
        cloudSales,
        cloudProducts,
        credits,
    ]);

    useFocusEffect(
        useCallback(() => {
            let active = true;

            async function loadDashboard() {
                if (!activeBusinessId) {
                    if (active) {
                        setCloudSales([]);
                        setCloudProducts([]);
                        setCloudError(
                            "No business workspace is currently selected."
                        );
                        setCloudLoading(false);
                    }

                    return;
                }

                setCloudLoading(true);
                setCloudError(null);

                try {
                    /*
                     * IMPORTANT:
                     * The dashboard service must use this business ID
                     * when querying sales/products.
                     */
                    const data =
                        await getCloudDashboardData(
                            activeBusinessId
                        );

                    if (active) {
                        setCloudSales(
                            data.sales
                        );

                        setCloudProducts(
                            data.products
                        );

                        setCloudError(null);
                    }
                } catch (error) {
                    if (active) {
                        setCloudError(
                            error instanceof Error
                                ? error.message
                                : "Could not load cloud dashboard data."
                        );
                    }
                } finally {
                    if (active) {
                        setCloudLoading(false);
                    }
                }
            }

            void loadDashboard();

            return () => {
                active = false;
            };
        }, [activeBusinessId])
    );

    if (!business) {
        return (
            <SafeAreaView className="flex-1 bg-gray-50">
                <View className="flex-1 items-center justify-center px-6">
                    <ActivityIndicator
                        size="large"
                        color="#1D4ED8"
                    />

                    <Text className="mt-4 text-center text-sm text-gray-600">
                        Loading your business workspace...
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <StatusBar
                barStyle="dark-content"
                backgroundColor="#F9FAFB"
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                    paddingBottom: 32,
                }}
            >
                {/* Dashboard header */}
                <View className="px-5 pb-5 pt-4">
                    <View className="flex-row items-center justify-between">
                        <View className="flex-1">
                            <Text
                                className="text-2xl font-extrabold text-gray-900"
                                numberOfLines={2}
                            >
                                {activeBusinessName}
                            </Text>

                            <Text className="mt-1 text-sm text-gray-500">
                                Business overview
                            </Text>
                        </View>

                        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-blue-600">
                            <Ionicons
                                name="speedometer-outline"
                                size={26}
                                color="#FFFFFF"
                            />
                        </View>
                    </View>

                    <View className="mt-5 rounded-2xl bg-blue-700 p-5">
                        <Text className="text-sm font-medium text-blue-100">
                            Welcome back,{" "}
                            {role
                                ? role
                                    .charAt(0)
                                    .toUpperCase() +
                                role.slice(1)
                                : "User"}
                        </Text>

                        <Text className="mt-1 text-2xl font-extrabold text-white">
                            Your business at a glance
                        </Text>

                        <View className="mt-3 flex-row items-center">
                            <Ionicons
                                name="location-outline"
                                size={16}
                                color="#DBEAFE"
                            />

                            <Text className="ml-1 text-sm text-blue-100">
                                Kampala, Uganda · UGX
                            </Text>
                        </View>
                    </View>
                </View>

                {isOwner && (
                    <TouchableOpacity
                        onPress={async () => {
                            try {
                                await exportLocalBackup();
                            } catch (error) {
                                Alert.alert(
                                    "Backup failed",
                                    error instanceof Error
                                        ? error.message
                                        : "Please try again."
                                );
                            }
                        }}
                        style={{
                            backgroundColor: "#0F766E",
                            padding: 14,
                            borderRadius: 12,
                            margin: 16,
                        }}
                    >
                        <Text
                            style={{
                                color: "#FFFFFF",
                                fontWeight: "700",
                                textAlign: "center",
                            }}
                        >
                            Export POS Backup
                        </Text>
                    </TouchableOpacity>
                )}

                <TouchableOpacity
                    onPress={async () => {
                        Alert.alert(
                            "Sign out",
                            "Are you sure you want to sign out?",
                            [
                                {
                                    text: "Cancel",
                                    style: "cancel",
                                },
                                {
                                    text: "Sign out",
                                    style: "destructive",
                                    onPress: async () => {
                                        const {
                                            error,
                                        } =
                                            await supabase.auth.signOut();

                                        if (error) {
                                            Alert.alert(
                                                "Sign out failed",
                                                error.message
                                            );
                                        } else {
                                            router.replace(
                                                "/login"
                                            );
                                        }
                                    },
                                },
                            ]
                        );
                    }}
                    style={{
                        backgroundColor: "#FFFFFF",
                        borderWidth: 1,
                        borderColor: "#E2E8F0",
                        padding: 14,
                        borderRadius: 12,
                        marginHorizontal: 16,
                        marginBottom: 12,
                    }}
                >
                    <Text
                        style={{
                            color: "#B91C1C",
                            fontWeight: "700",
                            textAlign: "center",
                        }}
                    >
                        Sign out
                    </Text>
                </TouchableOpacity>

                {canViewFinancialSummary && (
                    <View className="px-5">
                        <View className="mb-3 flex-row items-center justify-between">
                            <Text className="text-lg font-extrabold text-gray-900">
                                Business Summary
                            </Text>

                            <View className="flex-row items-center">
                                <View
                                    className={`mr-1.5 h-2 w-2 rounded-full ${cloudLoading
                                        ? "bg-amber-400"
                                        : cloudError
                                            ? "bg-red-500"
                                            : "bg-green-500"
                                        }`}
                                />

                                <Text className="text-xs font-semibold text-gray-500">
                                    {cloudLoading
                                        ? "Loading cloud data…"
                                        : cloudError
                                            ? "Cloud sync issue"
                                            : "Cloud data connected"}
                                </Text>
                            </View>
                        </View>

                        {cloudError ? (
                            <View className="mb-3 rounded-xl bg-amber-50 p-3">
                                <Text className="text-sm font-semibold text-amber-800">
                                    Cloud data could not be refreshed
                                </Text>

                                <Text className="mt-1 text-xs text-amber-700">
                                    {cloudError}
                                </Text>

                                <TouchableOpacity
                                    onPress={() =>
                                        router.replace(
                                            "/"
                                        )
                                    }
                                    className="mt-2 self-start rounded-lg bg-amber-100 px-3 py-2"
                                >
                                    <Text className="text-xs font-bold text-amber-900">
                                        Retry
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        <View className="flex-row flex-wrap justify-between">
                            <MetricCard
                                title="Today's Sales"
                                value={formatUGX(
                                    metrics.todayTotal
                                )}
                                subtitle="Sales completed today"
                                icon="trending-up-outline"
                                color="#15803D"
                                background="#DCFCE7"
                            />

                            <MetricCard
                                title="Total Revenue"
                                value={formatUGX(
                                    metrics.totalRevenue
                                )}
                                subtitle="Recorded sales to date"
                                icon="bar-chart-outline"
                                color="#2563EB"
                                background="#DBEAFE"
                            />

                            <MetricCard
                                title="Outstanding Debts"
                                value={formatUGX(
                                    metrics.outstandingDebts
                                )}
                                subtitle="Remaining credit balances"
                                icon="wallet-outline"
                                color="#B45309"
                                background="#FEF3C7"
                            />

                            <MetricCard
                                title="Inventory Value"
                                value={formatUGX(
                                    metrics.inventoryValue
                                )}
                                subtitle="Stock valued at cost"
                                icon="cube-outline"
                                color="#7C3AED"
                                background="#EDE9FE"
                            />

                            <MetricCard
                                title="Total Transactions"
                                value={String(
                                    metrics.transactionCount
                                )}
                                subtitle="Completed sales today"
                                icon="receipt-outline"
                                color="#0E7490"
                                background="#CFFAFE"
                            />

                            <MetricCard
                                title="Low Stock Items"
                                value={String(
                                    metrics.lowStockItems
                                )}
                                subtitle="Products at or below threshold"
                                icon="alert-circle-outline"
                                color="#DC2626"
                                background="#FEE2E2"
                            />
                        </View>
                    </View>
                )}

                <View className="mt-2 px-5">
                    <Text className="mb-3 text-lg font-extrabold text-gray-900">
                        Quick Actions
                    </Text>

                    {isPlatformAdmin && (
                        <QuickAction
                            title="Platform Administration"
                            subtitle="Register and manage businesses"
                            icon="shield-checkmark-outline"
                            color="#7C3AED"
                            background="#EDE9FE"
                            onPress={() =>
                                router.push(
                                    "/platform-admin"
                                )
                            }
                        />
                    )}

                    {isOwner && (
                        <QuickAction
                            title="Staff Management"
                            subtitle="Create and manage staff accounts"
                            icon="people-circle-outline"
                            color="#4338CA"
                            background="#E0E7FF"
                            onPress={() =>
                                router.push("/staff")
                            }
                        />
                    )}

                    <QuickAction
                        title="Start New Sale"
                        subtitle="Open the point-of-sale screen"
                        icon="cart-outline"
                        color="#1D4ED8"
                        background="#DBEAFE"
                        onPress={() =>
                            router.push("/pos")
                        }
                    />

                    {canViewInventory && (
                        <QuickAction
                            title="View Inventory"
                            subtitle="Review products and available stock"
                            icon="file-tray-stacked-outline"
                            color="#047857"
                            background="#D1FAE5"
                            onPress={() =>
                                router.push(
                                    "/inventory"
                                )
                            }
                        />
                    )}

                    {canManageInventory && (
                        <QuickAction
                            title="Add New Product"
                            subtitle="Add a product to your business inventory"
                            icon="add-circle-outline"
                            color="#6D28D9"
                            background="#EDE9FE"
                            onPress={() =>
                                router.push(
                                    "/add-product"
                                )
                            }
                        />
                    )}

                    <QuickAction
                        title="Sales History"
                        subtitle="Review sales and receipts"
                        icon="time-outline"
                        color="#B45309"
                        background="#FEF3C7"
                        onPress={() =>
                            router.push("/sales")
                        }
                    />

                    {canViewFinancialSummary && (
                        <QuickAction
                            title="Customer Credits"
                            subtitle="Track outstanding customer balances"
                            icon="people-outline"
                            color="#BE185D"
                            background="#FCE7F3"
                            onPress={() =>
                                router.push(
                                    "/credits"
                                )
                            }
                        />
                    )}

                    {canManageExpenses && (
                        <QuickAction
                            title="Expenses"
                            subtitle="Manage business expenses"
                            icon="wallet-outline"
                            color="#0E7490"
                            background="#CFFAFE"
                            onPress={() =>
                                router.push(
                                    "/expenses"
                                )
                            }
                        />
                    )}
                </View>

                {canViewInventory && (
                    <View className="mx-5 mt-2 rounded-2xl border border-gray-100 bg-white p-4">
                        <View className="flex-row items-center">
                            <View className="h-10 w-10 items-center justify-center rounded-xl bg-gray-100">
                                <Ionicons
                                    name="layers-outline"
                                    size={22}
                                    color="#374151"
                                />
                            </View>

                            <View className="ml-3 flex-1">
                                <Text className="font-bold text-gray-900">
                                    Inventory Overview
                                </Text>

                                <Text className="mt-1 text-sm text-gray-500">
                                    {metrics.productCount}{" "}
                                    products in your catalogue
                                </Text>
                            </View>

                            <TouchableOpacity
                                onPress={() =>
                                    router.push(
                                        "/inventory"
                                    )
                                }
                                className="rounded-lg bg-gray-100 px-3 py-2"
                            >
                                <Text className="text-xs font-bold text-gray-700">
                                    View
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {metrics.lowStockItems > 0 ? (
                            <View className="mt-4 flex-row items-center rounded-xl bg-red-50 p-3">
                                <Ionicons
                                    name="warning-outline"
                                    size={20}
                                    color="#DC2626"
                                />

                                <Text className="ml-2 flex-1 text-sm text-red-700">
                                    {metrics.lowStockItems}{" "}
                                    product(s) need stock attention.
                                </Text>
                            </View>
                        ) : (
                            <View className="mt-4 flex-row items-center rounded-xl bg-green-50 p-3">
                                <Ionicons
                                    name="checkmark-circle-outline"
                                    size={20}
                                    color="#15803D"
                                />

                                <Text className="ml-2 flex-1 text-sm text-green-700">
                                    No products are currently below their stock threshold.
                                </Text>
                            </View>
                        )}
                    </View>
                )}

                <Text className="mt-6 text-center text-xs text-gray-400">
                    {activeBusinessName} · Cloud sales and inventory with local backup
                </Text>
            </ScrollView>
        </SafeAreaView>
    );
}