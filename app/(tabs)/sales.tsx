import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../../lib/supabase";
import { useCartStore } from "../../store/useCartStore";
import { useBusinessAuth } from "../../lib/AuthContext";

type Sale = {
    id: number;
    receipt_number: string;
    created_at: string;
    subtotal: number | string;
    discount: number | string;
    tax: number | string;
    total: number | string;
    payment_method: string;
    amount_received: number | string;
    change_amount: number | string;
};

type SaleItem = {
    id: number;
    sale_id: number;
    product_id: string | null;
    product_name: string;
    variant: string | null;
    unit_price: number | string;
    quantity: number;
    line_total: number | string;
};

const money = (value: number | string | null | undefined) =>
    `UGX ${Number(value ?? 0).toLocaleString("en-UG", {
        maximumFractionDigits: 0,
    })
    } `;

const dateTime = (value: string) =>
    new Date(value).toLocaleString("en-UG", {
        dateStyle: "medium",
        timeStyle: "short",
    });

function startOfDay(value: string) {
    if (!value) return null;

    const date = new Date(`${value} T00:00:00`);

    return Number.isNaN(date.getTime()) ? null : date;
}

function endOfDay(value: string) {
    if (!value) return null;

    const date = new Date(`${value} T23: 59: 59.999`);

    return Number.isNaN(date.getTime()) ? null : date;
}

export default function SalesHistoryScreen() {
    const { business } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Your business";

    const [sales, setSales] = useState<Sale[]>([]);
    const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
    const [selectedSale, setSelectedSale] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");

    const loadSales = useCallback(async () => {
        setError("");

        try {
            if (!businessId) {
                throw new Error(
                    "No business workspace is currently selected.",
                );
            }

            const {
                data: { user },
                error: userError,
            } = await supabase.auth.getUser();

            if (userError) throw userError;

            if (!user) {
                throw new Error("Please sign in to view sales.");
            }

            // Verify that the signed-in user has active access
            // to the currently selected business.
            const { data: membership, error: membershipError } =
                await supabase
                    .from("business_users")
                    .select("business_id, role, status")
                    .eq("business_id", businessId)
                    .eq("user_id", user.id)
                    .eq("status", "active")
                    .maybeSingle();

            if (membershipError) throw membershipError;

            if (!membership) {
                throw new Error(
                    "You do not have active access to this business.",
                );
            }

            // Verify that the selected business still exists and is active.
            const { data: selectedBusiness, error: businessError } =
                await supabase
                    .from("businesses")
                    .select("id, name, slug, status")
                    .eq("id", businessId)
                    .maybeSingle();

            if (businessError) throw businessError;

            if (!selectedBusiness) {
                throw new Error(
                    "The selected business could not be found.",
                );
            }

            if (selectedBusiness.status !== "active") {
                throw new Error(
                    "This business is currently inactive.",
                );
            }

            // Load sales ONLY for the currently selected business.
            const { data, error: salesError } = await supabase
                .from("sales")
                .select(
                    "id, receipt_number, created_at, subtotal, discount, tax, total, payment_method, amount_received, change_amount",
                )
                .eq("business_id", businessId)
                .order("created_at", { ascending: false })
                .limit(1000);

            if (salesError) throw salesError;

            setSales((data ?? []) as Sale[]);

            // Clear cached receipt items when the business changes.
            setSaleItems([]);
            setSelectedSale(null);
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : "Unable to load sales.",
            );
        }
    }, [businessId]);

    useFocusEffect(
        useCallback(() => {
            let active = true;

            async function refresh() {
                setLoading(true);

                await loadSales();

                if (active) {
                    setLoading(false);
                }
            }

            void refresh();

            return () => {
                active = false;
            };
        }, [loadSales]),
    );

    const cleanLocalDemoSales = useCallback(() => {
        Alert.alert(
            "Remove demo sales from this device?",
            "This removes only the five specified demo receipts from local app history. It does not delete cloud sales, change stock, clear your cart, or affect customer credits.",
            [
                {
                    text: "Cancel",
                    style: "cancel",
                },
                {
                    text: "Remove demo sales",
                    style: "destructive",
                    onPress: () => {
                        const removeLocalSalesByReceiptNumbers =
                            (
                                useCartStore.getState() as unknown as {
                                    removeLocalSalesByReceiptNumbers?: (
                                        receiptNumbers: string[],
                                    ) => number;
                                }
                            ).removeLocalSalesByReceiptNumbers;

                        if (!removeLocalSalesByReceiptNumbers) {
                            Alert.alert(
                                "Cleanup unavailable",
                                "Local demo sale cleanup is not supported by this version of the app.",
                            );
                            return;
                        }

                        const removed =
                            removeLocalSalesByReceiptNumbers([
                                "DP-1792150248678-2umy5f",
                                "DP-1792150164086-or6xk9",
                                "DP-1792150048426-gqjrc3",
                                "DP-1792149948282-xki193",
                                "DP-1792139407331-tmlnar",
                            ]);

                        Alert.alert(
                            "Local cleanup complete",
                            `${removed} demo receipt(s) removed from this device's local history.`,
                        );
                    },
                },
            ],
        );
    }, []);

    async function refreshManually() {
        setRefreshing(true);
        await loadSales();
        setRefreshing(false);
    }

    async function toggleSale(saleId: number) {
        if (selectedSale === saleId) {
            setSelectedSale(null);
            return;
        }

        setSelectedSale(saleId);

        // Avoid fetching details again when already loaded.
        if (saleItems.some((item) => item.sale_id === saleId)) {
            return;
        }

        const { data, error: itemsError } = await supabase
            .from("sale_items")
            .select(
                "id, sale_id, product_id, product_name, variant, unit_price, quantity, line_total",
            )
            .eq("sale_id", saleId)
            .order("id", { ascending: true });

        if (itemsError) {
            setError(
                `Could not load receipt items: ${itemsError.message}`,
            );
            return;
        }

        setSaleItems((previous) => [
            ...previous,
            ...((data ?? []) as SaleItem[]),
        ]);
    }

    const filteredSales = useMemo(() => {
        const query = search.trim().toLowerCase();
        const from = startOfDay(fromDate);
        const to = endOfDay(toDate);

        return sales.filter((sale) => {
            const receiptMatches =
                !query ||
                sale.receipt_number
                    .toLowerCase()
                    .includes(query) ||
                sale.payment_method
                    .toLowerCase()
                    .includes(query);

            const created = new Date(sale.created_at);

            const fromMatches = !from || created >= from;
            const toMatches = !to || created <= to;

            return (
                receiptMatches &&
                fromMatches &&
                toMatches
            );
        });
    }, [sales, search, fromDate, toDate]);

    const totals = useMemo(
        () => ({
            revenue: filteredSales.reduce(
                (sum, sale) =>
                    sum + Number(sale.total || 0),
                0,
            ),
            count: filteredSales.length,
        }),
        [filteredSales],
    );

    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.eyebrow}>
                        {businessName.toUpperCase()}
                    </Text>

                    <Text style={styles.title}>
                        Sales History
                    </Text>

                    <Text style={styles.subtitle}>
                        Cloud sales and receipt records
                    </Text>
                </View>

                <Pressable
                    style={styles.refreshButton}
                    onPress={refreshManually}
                    accessibilityLabel="Refresh sales"
                >
                    <Ionicons
                        name="refresh"
                        size={21}
                        color="#1D4ED8"
                    />
                </Pressable>
            </View>

            <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={refreshManually}
                    />
                }
            >
                <View style={styles.summaryRow}>
                    <View
                        style={[
                            styles.summaryCard,
                            styles.revenueCard,
                        ]}
                    >
                        <Text style={styles.summaryLabel}>
                            Filtered Revenue
                        </Text>

                        <Text style={styles.revenueValue}>
                            {money(totals.revenue)}
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryLabel}>
                            Transactions
                        </Text>

                        <Text style={styles.countValue}>
                            {totals.count}
                        </Text>
                    </View>
                </View>

                <View style={styles.filtersCard}>
                    <Text style={styles.sectionTitle}>
                        Find transactions
                    </Text>

                    <View style={styles.searchBox}>
                        <Ionicons
                            name="search-outline"
                            size={19}
                            color="#64748B"
                        />

                        <TextInput
                            style={styles.searchInput}
                            value={search}
                            onChangeText={setSearch}
                            placeholder="Search receipt or payment method"
                            placeholderTextColor="#94A3B8"
                            autoCapitalize="none"
                        />

                        {search.length > 0 && (
                            <Pressable
                                onPress={() => setSearch("")}
                            >
                                <Ionicons
                                    name="close-circle"
                                    size={19}
                                    color="#64748B"
                                />
                            </Pressable>
                        )}
                    </View>

                    <Text style={styles.filterLabel}>
                        Date range (YYYY-MM-DD)
                    </Text>

                    <View style={styles.dateRow}>
                        <TextInput
                            style={styles.dateInput}
                            value={fromDate}
                            onChangeText={setFromDate}
                            placeholder="From: 2026-10-01"
                            placeholderTextColor="#94A3B8"
                            autoCapitalize="none"
                        />

                        <TextInput
                            style={styles.dateInput}
                            value={toDate}
                            onChangeText={setToDate}
                            placeholder="To: 2026-10-22"
                            placeholderTextColor="#94A3B8"
                            autoCapitalize="none"
                        />
                    </View>

                    <Pressable
                        style={styles.clearButton}
                        onPress={() => {
                            setSearch("");
                            setFromDate("");
                            setToDate("");
                        }}
                    >
                        <Text style={styles.clearButtonText}>
                            Clear filters
                        </Text>
                    </Pressable>

                    <Pressable
                        style={styles.localCleanupButton}
                        onPress={cleanLocalDemoSales}
                        accessibilityLabel="Remove the five demo sales from local device history"
                    >
                        <Ionicons
                            name="trash-outline"
                            size={16}
                            color="#B91C1C"
                        />

                        <Text
                            style={
                                styles.localCleanupButtonText
                            }
                        >
                            Remove demo sales from this device
                        </Text>
                    </Pressable>
                </View>

                {error ? (
                    <View style={styles.errorCard}>
                        <Ionicons
                            name="alert-circle-outline"
                            size={21}
                            color="#B91C1C"
                        />

                        <View style={{ flex: 1 }}>
                            <Text style={styles.errorTitle}>
                                Unable to complete request
                            </Text>

                            <Text style={styles.errorText}>
                                {error}
                            </Text>
                        </View>

                        <Pressable
                            onPress={refreshManually}
                        >
                            <Text style={styles.retryText}>
                                Retry
                            </Text>
                        </Pressable>
                    </View>
                ) : null}

                <View style={styles.listHeading}>
                    <Text style={styles.sectionTitle}>
                        Transactions
                    </Text>

                    <Text style={styles.resultCount}>
                        {filteredSales.length} found
                    </Text>
                </View>

                {loading ? (
                    <View style={styles.stateCard}>
                        <ActivityIndicator
                            size="large"
                            color="#1D4ED8"
                        />

                        <Text style={styles.stateText}>
                            Loading cloud sales...
                        </Text>
                    </View>
                ) : filteredSales.length === 0 ? (
                    <View style={styles.stateCard}>
                        <Ionicons
                            name="receipt-outline"
                            size={34}
                            color="#94A3B8"
                        />

                        <Text style={styles.emptyTitle}>
                            No sales found
                        </Text>

                        <Text style={styles.stateText}>
                            Try changing your search or date range.
                        </Text>
                    </View>
                ) : (
                    filteredSales.map((sale) => {
                        const expanded =
                            selectedSale === sale.id;

                        const items = saleItems.filter(
                            (item) =>
                                item.sale_id === sale.id,
                        );

                        return (
                            <View
                                key={sale.id}
                                style={styles.saleCard}
                            >
                                <Pressable
                                    style={styles.saleTop}
                                    onPress={() =>
                                        void toggleSale(
                                            sale.id,
                                        )
                                    }
                                >
                                    <View
                                        style={
                                            styles.receiptIcon
                                        }
                                    >
                                        <Ionicons
                                            name="receipt-outline"
                                            size={21}
                                            color="#1D4ED8"
                                        />
                                    </View>

                                    <View
                                        style={styles.saleMain}
                                    >
                                        <Text
                                            style={
                                                styles.receiptNumber
                                            }
                                        >
                                            {
                                                sale.receipt_number
                                            }
                                        </Text>

                                        <Text
                                            style={styles.saleDate}
                                        >
                                            {dateTime(
                                                sale.created_at,
                                            )}
                                        </Text>

                                        <View
                                            style={
                                                styles.paymentPill
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.paymentText
                                                }
                                            >
                                                {sale.payment_method.replace(
                                                    "_",
                                                    " ",
                                                )}
                                            </Text>
                                        </View>
                                    </View>

                                    <View
                                        style={styles.saleRight}
                                    >
                                        <Text
                                            style={
                                                styles.saleTotal
                                            }
                                        >
                                            {money(
                                                sale.total,
                                            )}
                                        </Text>

                                        <Ionicons
                                            name={
                                                expanded
                                                    ? "chevron-up"
                                                    : "chevron-down"
                                            }
                                            size={18}
                                            color="#64748B"
                                        />
                                    </View>
                                </Pressable>

                                {expanded && (
                                    <View
                                        style={
                                            styles.details
                                        }
                                    >
                                        <Text
                                            style={
                                                styles.detailsHeading
                                            }
                                        >
                                            Receipt details
                                        </Text>

                                        <DetailRow
                                            label="Subtotal"
                                            value={money(
                                                sale.subtotal,
                                            )}
                                        />

                                        <DetailRow
                                            label="Discount"
                                            value={money(
                                                sale.discount,
                                            )}
                                        />

                                        <DetailRow
                                            label="Tax"
                                            value={money(
                                                sale.tax,
                                            )}
                                        />

                                        <DetailRow
                                            label="Total"
                                            value={money(
                                                sale.total,
                                            )}
                                            strong
                                        />

                                        <DetailRow
                                            label="Amount received"
                                            value={money(
                                                sale.amount_received,
                                            )}
                                        />

                                        <DetailRow
                                            label="Change"
                                            value={money(
                                                sale.change_amount,
                                            )}
                                        />

                                        <View
                                            style={
                                                styles.itemDivider
                                            }
                                        />

                                        <Text
                                            style={
                                                styles.detailsHeading
                                            }
                                        >
                                            Items sold
                                        </Text>

                                        {items.length === 0 ? (
                                            <Text
                                                style={
                                                    styles.noItems
                                                }
                                            >
                                                No sale-item records
                                                exist for this
                                                transaction.
                                                Historical items
                                                cannot be
                                                reconstructed from
                                                the total alone.
                                            </Text>
                                        ) : (
                                            items.map(
                                                (item) => (
                                                    <View
                                                        key={
                                                            item.id
                                                        }
                                                        style={
                                                            styles.itemRow
                                                        }
                                                    >
                                                        <View
                                                            style={{
                                                                flex: 1,
                                                            }}
                                                        >
                                                            <Text
                                                                style={
                                                                    styles.itemName
                                                                }
                                                            >
                                                                {
                                                                    item.product_name
                                                                }
                                                            </Text>

                                                            {item.variant ? (
                                                                <Text
                                                                    style={
                                                                        styles.itemVariant
                                                                    }
                                                                >
                                                                    {
                                                                        item.variant
                                                                    }
                                                                </Text>
                                                            ) : null}

                                                            <Text
                                                                style={
                                                                    styles.itemVariant
                                                                }
                                                            >
                                                                {
                                                                    item.quantity
                                                                }{" "}
                                                                ×{" "}
                                                                {money(
                                                                    item.unit_price,
                                                                )}
                                                            </Text>
                                                        </View>

                                                        <Text
                                                            style={
                                                                styles.itemTotal
                                                            }
                                                        >
                                                            {money(
                                                                item.line_total,
                                                            )}
                                                        </Text>
                                                    </View>
                                                ),
                                            )
                                        )}
                                    </View>
                                )}
                            </View>
                        );
                    })
                )}

                <Text style={styles.footer}>
                    MUZAPH · Sales loaded from Supabase
                </Text>
            </ScrollView>
        </View>
    );
}

function DetailRow({
    label,
    value,
    strong = false,
}: {
    label: string;
    value: string;
    strong?: boolean;
}) {
    return (
        <View style={styles.detailRow}>
            <Text
                style={[
                    styles.detailLabel,
                    strong && styles.strongText,
                ]}
            >
                {label}
            </Text>

            <Text
                style={[
                    styles.detailValue,
                    strong && styles.strongText,
                ]}
            >
                {value}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: "#F8FAFC",
    },

    header: {
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 15,
        backgroundColor: "#FFFFFF",
        borderBottomWidth: 1,
        borderBottomColor: "#E2E8F0",
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },

    eyebrow: {
        color: "#1D4ED8",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.3,
    },

    title: {
        fontSize: 25,
        fontWeight: "800",
        color: "#0F172A",
        marginTop: 4,
    },

    subtitle: {
        color: "#64748B",
        fontSize: 12,
        marginTop: 4,
    },

    refreshButton: {
        width: 43,
        height: 43,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#EFF6FF",
    },

    content: {
        padding: 16,
        paddingBottom: 28,
        gap: 14,
    },

    summaryRow: {
        flexDirection: "row",
        gap: 12,
    },

    summaryCard: {
        flex: 1,
        backgroundColor: "#FFFFFF",
        borderRadius: 17,
        padding: 15,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        minHeight: 100,
        justifyContent: "center",
    },

    revenueCard: {
        backgroundColor: "#EFF6FF",
        borderColor: "#BFDBFE",
    },

    summaryLabel: {
        color: "#64748B",
        fontSize: 12,
        fontWeight: "600",
    },

    revenueValue: {
        color: "#1D4ED8",
        fontSize: 19,
        fontWeight: "800",
        marginTop: 8,
    },

    countValue: {
        color: "#0F172A",
        fontSize: 25,
        fontWeight: "800",
        marginTop: 8,
    },

    filtersCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 17,
        padding: 15,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        gap: 11,
    },

    sectionTitle: {
        fontSize: 16,
        fontWeight: "800",
        color: "#0F172A",
    },

    searchBox: {
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 12,
        paddingHorizontal: 12,
        minHeight: 47,
    },

    searchInput: {
        flex: 1,
        color: "#0F172A",
        fontSize: 13,
        paddingVertical: 10,
    },

    filterLabel: {
        color: "#475569",
        fontSize: 12,
        fontWeight: "700",
        marginTop: 2,
    },

    dateRow: {
        flexDirection: "row",
        gap: 9,
    },

    dateInput: {
        flex: 1,
        minWidth: 0,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 10,
        paddingHorizontal: 9,
        paddingVertical: 12,
        color: "#0F172A",
        fontSize: 11,
    },

    clearButton: {
        alignSelf: "flex-start",
        paddingVertical: 5,
    },

    clearButtonText: {
        color: "#1D4ED8",
        fontSize: 12,
        fontWeight: "700",
    },

    localCleanupButton: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        borderWidth: 1,
        borderColor: "#FECACA",
        backgroundColor: "#FEF2F2",
        borderRadius: 10,
        paddingHorizontal: 11,
        paddingVertical: 9,
        marginTop: 3,
    },

    localCleanupButtonText: {
        color: "#B91C1C",
        fontSize: 12,
        fontWeight: "700",
    },

    errorCard: {
        backgroundColor: "#FEF2F2",
        borderColor: "#FECACA",
        borderWidth: 1,
        borderRadius: 13,
        padding: 12,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 9,
    },

    errorTitle: {
        color: "#991B1B",
        fontWeight: "800",
        fontSize: 13,
    },

    errorText: {
        color: "#991B1B",
        fontSize: 12,
        marginTop: 4,
    },

    retryText: {
        color: "#991B1B",
        fontWeight: "800",
        fontSize: 12,
    },

    listHeading: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },

    resultCount: {
        color: "#64748B",
        fontSize: 12,
    },

    stateCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        padding: 25,
        alignItems: "center",
        gap: 10,
    },

    stateText: {
        color: "#64748B",
        fontSize: 12,
        textAlign: "center",
        lineHeight: 18,
    },

    emptyTitle: {
        color: "#0F172A",
        fontSize: 16,
        fontWeight: "800",
    },

    saleCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        overflow: "hidden",
    },

    saleTop: {
        flexDirection: "row",
        alignItems: "center",
        padding: 13,
        gap: 10,
    },

    receiptIcon: {
        width: 42,
        height: 42,
        borderRadius: 13,
        backgroundColor: "#EFF6FF",
        alignItems: "center",
        justifyContent: "center",
    },

    saleMain: {
        flex: 1,
        minWidth: 0,
    },

    receiptNumber: {
        color: "#0F172A",
        fontSize: 12,
        fontWeight: "800",
    },

    saleDate: {
        color: "#64748B",
        fontSize: 11,
        marginTop: 5,
    },

    paymentPill: {
        alignSelf: "flex-start",
        backgroundColor: "#F1F5F9",
        borderRadius: 6,
        paddingHorizontal: 7,
        paddingVertical: 4,
        marginTop: 6,
    },

    paymentText: {
        color: "#475569",
        fontSize: 10,
        fontWeight: "700",
        textTransform: "capitalize",
    },

    saleRight: {
        alignItems: "flex-end",
        gap: 9,
    },

    saleTotal: {
        color: "#0F172A",
        fontSize: 13,
        fontWeight: "800",
    },

    details: {
        borderTopWidth: 1,
        borderTopColor: "#E2E8F0",
        padding: 14,
        backgroundColor: "#FCFDFE",
    },

    detailsHeading: {
        color: "#0F172A",
        fontSize: 13,
        fontWeight: "800",
        marginBottom: 10,
    },

    detailRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 10,
        paddingVertical: 6,
    },

    detailLabel: {
        color: "#64748B",
        fontSize: 12,
    },

    detailValue: {
        color: "#334155",
        fontSize: 12,
        fontWeight: "600",
        textAlign: "right",
    },

    strongText: {
        color: "#0F172A",
        fontWeight: "800",
    },

    itemDivider: {
        height: 1,
        backgroundColor: "#E2E8F0",
        marginVertical: 12,
    },

    noItems: {
        color: "#92400E",
        backgroundColor: "#FFFBEB",
        borderRadius: 9,
        padding: 10,
        fontSize: 12,
        lineHeight: 18,
    },

    itemRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 12,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: "#F1F5F9",
    },

    itemName: {
        color: "#0F172A",
        fontSize: 12,
        fontWeight: "700",
    },

    itemVariant: {
        color: "#64748B",
        fontSize: 11,
        marginTop: 4,
    },

    itemTotal: {
        color: "#0F172A",
        fontSize: 12,
        fontWeight: "800",
    },

    footer: {
        color: "#94A3B8",
        fontSize: 11,
        textAlign: "center",
        marginTop: 5,
    },
});