import React, { useCallback, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { supabase } from "../../lib/supabase";
import { useBusinessAuth } from "../../lib/AuthContext";

type Expense = {
    id: number;
    title: string;
    category: string;
    amount: number;
    payment_method: string;
    expense_date: string;
    description: string | null;
    created_at: string;
};

const categories = [
    "Rent",
    "Transport",
    "Salaries",
    "Electricity",
    "Water",
    "Internet",
    "Shop supplies",
    "Maintenance",
    "Marketing",
    "Bank charges",
    "Other",
];

const paymentMethods = [
    { label: "Cash", value: "cash" },
    { label: "Mobile money", value: "mobile_money" },
    { label: "Bank transfer", value: "bank_transfer" },
    { label: "Card", value: "card" },
];

const money = (value: number) =>
    `UGX ${Math.round(value).toLocaleString("en-UG")}`;

const today = () => {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
};

export default function ExpensesScreen() {
    const { business } = useBusinessAuth();

    /*
     * The active business is selected by _layout.tsx.
     * Do NOT resolve the business by slug or business name here.
     */
    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Your business";

    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [title, setTitle] = useState("");
    const [amount, setAmount] = useState("");
    const [category, setCategory] = useState("Other");
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [expenseDate, setExpenseDate] = useState(today());
    const [description, setDescription] = useState("");

    const [search, setSearch] = useState("");
    const [fromDate, setFromDate] = useState(
        today().slice(0, 8) + "01",
    );
    const [toDate, setToDate] = useState(today());

    const loadData = useCallback(async () => {
        setLoading(true);

        try {
            if (!businessId) {
                throw new Error(
                    "No business workspace is currently selected.",
                );
            }

            const {
                data: { user },
                error: authError,
            } = await supabase.auth.getUser();

            if (authError) {
                throw authError;
            }

            if (!user) {
                throw new Error("Please sign in again.");
            }

            /*
             * Verify access to THIS selected business.
             * We no longer search for Dar Paint.
             */
            const {
                data: membership,
                error: membershipError,
            } = await supabase
                .from("business_users")
                .select("business_id, role, status")
                .eq("business_id", businessId)
                .eq("user_id", user.id)
                .eq("status", "active")
                .maybeSingle();

            if (membershipError) {
                throw membershipError;
            }

            if (!membership) {
                throw new Error(
                    `${businessName} business membership was not found.`,
                );
            }

            /*
             * Verify the selected business still exists
             * and is active.
             */
            const {
                data: selectedBusiness,
                error: businessError,
            } = await supabase
                .from("businesses")
                .select("id, name, slug, status")
                .eq("id", businessId)
                .maybeSingle();

            if (businessError) {
                throw businessError;
            }

            if (!selectedBusiness) {
                throw new Error(
                    "The selected business could not be found.",
                );
            }

            if (selectedBusiness.status !== "active") {
                throw new Error(
                    `${selectedBusiness.name} is currently inactive.`,
                );
            }

            /*
             * Load expenses ONLY for the selected business.
             */
            const { data, error } = await supabase
                .from("expenses")
                .select(
                    "id, title, category, amount, payment_method, expense_date, description, created_at",
                )
                .eq("business_id", businessId)
                .order("expense_date", {
                    ascending: false,
                })
                .order("created_at", {
                    ascending: false,
                })
                .limit(1000);

            if (error) {
                throw error;
            }

            setExpenses((data ?? []) as Expense[]);
        } catch (error: any) {
            Alert.alert(
                "Could not load expenses",
                error?.message ??
                "Please try again.",
            );
        } finally {
            setLoading(false);
        }
    }, [businessId, businessName]);

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [loadData]),
    );

    const filteredExpenses = useMemo(() => {
        const term = search.trim().toLowerCase();

        return expenses.filter((expense) => {
            const matchesSearch =
                !term ||
                expense.title
                    .toLowerCase()
                    .includes(term) ||
                expense.category
                    .toLowerCase()
                    .includes(term) ||
                (expense.description ?? "")
                    .toLowerCase()
                    .includes(term) ||
                expense.payment_method
                    .toLowerCase()
                    .includes(term);

            const matchesFrom =
                !fromDate ||
                expense.expense_date >= fromDate;

            const matchesTo =
                !toDate ||
                expense.expense_date <= toDate;

            return (
                matchesSearch &&
                matchesFrom &&
                matchesTo
            );
        });
    }, [
        expenses,
        search,
        fromDate,
        toDate,
    ]);

    const totalFiltered =
        filteredExpenses.reduce(
            (sum, expense) =>
                sum + Number(expense.amount),
            0,
        );

    const totalToday = expenses
        .filter(
            (expense) =>
                expense.expense_date === today(),
        )
        .reduce(
            (sum, expense) =>
                sum + Number(expense.amount),
            0,
        );

    const monthPrefix = today().slice(0, 7);

    const totalThisMonth = expenses
        .filter((expense) =>
            expense.expense_date.startsWith(
                monthPrefix,
            ),
        )
        .reduce(
            (sum, expense) =>
                sum + Number(expense.amount),
            0,
        );

    async function saveExpense() {
        if (!businessId) {
            Alert.alert(
                "Business not selected",
                "Please return to the dashboard and select a business.",
            );
            return;
        }

        const numericAmount = Number(
            amount.replace(/,/g, "").trim(),
        );

        if (!title.trim()) {
            Alert.alert(
                "Expense title required",
                "Enter what the money was spent on.",
            );
            return;
        }

        if (
            !Number.isFinite(numericAmount) ||
            numericAmount <= 0
        ) {
            Alert.alert(
                "Invalid amount",
                "Enter an amount greater than zero.",
            );
            return;
        }

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(
                expenseDate,
            )
        ) {
            Alert.alert(
                "Invalid date",
                "Use YYYY-MM-DD, for example 2026-10-22.",
            );
            return;
        }

        const parsedDate = new Date(
            `${expenseDate}T00:00:00`,
        );

        if (
            Number.isNaN(
                parsedDate.getTime(),
            ) ||
            parsedDate.getFullYear() !==
            Number(
                expenseDate.slice(0, 4),
            ) ||
            parsedDate.getMonth() + 1 !==
            Number(
                expenseDate.slice(5, 7),
            ) ||
            parsedDate.getDate() !==
            Number(
                expenseDate.slice(8, 10),
            )
        ) {
            Alert.alert(
                "Invalid date",
                "Please enter a real calendar date.",
            );
            return;
        }

        setSaving(true);

        try {
            /*
             * The business_id comes from the currently
             * selected tenant.
             */
            const { error } = await supabase
                .from("expenses")
                .insert({
                    business_id: businessId,
                    title: title.trim(),
                    category,
                    amount: numericAmount,
                    payment_method:
                        paymentMethod,
                    expense_date:
                        expenseDate,
                    description:
                        description.trim() ||
                        null,
                });

            if (error) {
                throw error;
            }

            setTitle("");
            setAmount("");
            setCategory("Other");
            setPaymentMethod("cash");
            setExpenseDate(today());
            setDescription("");

            await loadData();

            Alert.alert(
                "Expense saved",
                `The expense has been recorded for ${businessName}.`,
            );
        } catch (error: any) {
            Alert.alert(
                "Could not save expense",
                error?.message ??
                "Please try again.",
            );
        } finally {
            setSaving(false);
        }
    }

    const input = (
        label: string,
        value: string,
        setValue: (
            value: string,
        ) => void,
        placeholder: string,
        keyboardType:
            | "default"
            | "numeric" = "default",
    ) => (
        <View style={styles.field} key={label}>
            <Text style={styles.label}>
                {label}
            </Text>

            <TextInput
                value={value}
                onChangeText={setValue}
                placeholder={placeholder}
                placeholderTextColor="#8993A4"
                keyboardType={keyboardType}
                style={styles.input}
            />
        </View>
    );

    if (loading && !businessId) {
        return (
            <View style={styles.center}>
                <ActivityIndicator
                    size="large"
                    color="#1769AA"
                />

                <Text style={styles.muted}>
                    Loading expenses…
                </Text>
            </View>
        );
    }

    if (!businessId) {
        return (
            <View style={styles.center}>
                <Text style={styles.heading}>
                    Business not selected
                </Text>

                <Text
                    style={[
                        styles.muted,
                        {
                            textAlign: "center",
                        },
                    ]}
                >
                    Please return to the
                    dashboard and select
                    your business workspace.
                </Text>
            </View>
        );
    }

    return (
        <KeyboardAvoidingView
            style={styles.screen}
            behavior={
                Platform.OS === "ios"
                    ? "padding"
                    : undefined
            }
        >
            <ScrollView
                contentContainerStyle={
                    styles.content
                }
                keyboardShouldPersistTaps="handled"
                refreshControl={
                    <RefreshControl
                        refreshing={loading}
                        onRefresh={loadData}
                    />
                }
            >
                <Text style={styles.heading}>
                    Business Expenses
                </Text>

                <Text style={styles.subtitle}>
                    Record and monitor spending
                    for {businessName}.
                </Text>

                <View
                    style={styles.summaryGrid}
                >
                    <View
                        style={[
                            styles.summaryCard,
                            styles.summaryPrimary,
                        ]}
                    >
                        <Text
                            style={
                                styles.summaryLabel
                            }
                        >
                            Selected period
                        </Text>

                        <Text
                            style={
                                styles.summaryValue
                            }
                        >
                            {money(
                                totalFiltered,
                            )}
                        </Text>

                        <Text
                            style={
                                styles.summaryFoot
                            }
                        >
                            {
                                filteredExpenses.length
                            }{" "}
                            expense record(s)
                        </Text>
                    </View>

                    <View
                        style={
                            styles.summaryCard
                        }
                    >
                        <Text
                            style={
                                styles.summaryLabelDark
                            }
                        >
                            Today
                        </Text>

                        <Text
                            style={
                                styles.summaryValueDark
                            }
                        >
                            {money(
                                totalToday,
                            )}
                        </Text>
                    </View>

                    <View
                        style={
                            styles.summaryCard
                        }
                    >
                        <Text
                            style={
                                styles.summaryLabelDark
                            }
                        >
                            This month
                        </Text>

                        <Text
                            style={
                                styles.summaryValueDark
                            }
                        >
                            {money(
                                totalThisMonth,
                            )}
                        </Text>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Record an expense
                    </Text>

                    {input(
                        "Expense title *",
                        title,
                        setTitle,
                        "e.g. Shop rent",
                    )}

                    {input(
                        "Amount (UGX) *",
                        amount,
                        setAmount,
                        "e.g. 150000",
                        "numeric",
                    )}

                    <Text style={styles.label}>
                        Category
                    </Text>

                    <View
                        style={
                            styles.chipWrap
                        }
                    >
                        {categories.map(
                            (item) => (
                                <Pressable
                                    key={item}
                                    onPress={() =>
                                        setCategory(
                                            item,
                                        )
                                    }
                                    style={[
                                        styles.chip,
                                        category ===
                                        item &&
                                        styles.chipSelected,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            category ===
                                            item &&
                                            styles.chipTextSelected,
                                        ]}
                                    >
                                        {item}
                                    </Text>
                                </Pressable>
                            ),
                        )}
                    </View>

                    <Text style={styles.label}>
                        Payment method
                    </Text>

                    <View
                        style={
                            styles.chipWrap
                        }
                    >
                        {paymentMethods.map(
                            (method) => (
                                <Pressable
                                    key={
                                        method.value
                                    }
                                    onPress={() =>
                                        setPaymentMethod(
                                            method.value,
                                        )
                                    }
                                    style={[
                                        styles.chip,
                                        paymentMethod ===
                                        method.value &&
                                        styles.chipSelected,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            paymentMethod ===
                                            method.value &&
                                            styles.chipTextSelected,
                                        ]}
                                    >
                                        {
                                            method.label
                                        }
                                    </Text>
                                </Pressable>
                            ),
                        )}
                    </View>

                    {input(
                        "Expense date (YYYY-MM-DD)",
                        expenseDate,
                        setExpenseDate,
                        "2026-10-22",
                    )}

                    {input(
                        "Description (optional)",
                        description,
                        setDescription,
                        "Add more details",
                    )}

                    <Pressable
                        onPress={
                            saveExpense
                        }
                        disabled={saving}
                        style={({
                            pressed,
                        }) => [
                                styles.primaryButton,
                                saving &&
                                styles.disabledButton,
                                pressed &&
                                styles.pressed,
                            ]}
                    >
                        {saving ? (
                            <ActivityIndicator
                                color="#FFFFFF"
                            />
                        ) : (
                            <Text
                                style={
                                    styles.primaryButtonText
                                }
                            >
                                Save expense
                            </Text>
                        )}
                    </Pressable>
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Expense history
                    </Text>

                    <TextInput
                        value={search}
                        onChangeText={
                            setSearch
                        }
                        placeholder="Search title, category or payment…"
                        placeholderTextColor="#8993A4"
                        style={styles.input}
                    />

                    {input(
                        "From date (YYYY-MM-DD)",
                        fromDate,
                        setFromDate,
                        "2026-10-01",
                    )}

                    {input(
                        "To date (YYYY-MM-DD)",
                        toDate,
                        setToDate,
                        "2026-10-22",
                    )}

                    <Pressable
                        onPress={() => {
                            setFromDate("");
                            setToDate("");
                            setSearch("");
                        }}
                        style={
                            styles.secondaryButton
                        }
                    >
                        <Text
                            style={
                                styles.secondaryButtonText
                            }
                        >
                            Clear filters
                        </Text>
                    </Pressable>

                    <View
                        style={
                            styles.totalLine
                        }
                    >
                        <Text
                            style={
                                styles.totalLabel
                            }
                        >
                            Filtered expense
                            total
                        </Text>

                        <Text
                            style={
                                styles.totalValue
                            }
                        >
                            {money(
                                totalFiltered,
                            )}
                        </Text>
                    </View>

                    {filteredExpenses.length ===
                        0 ? (
                        <Text
                            style={
                                styles.empty
                            }
                        >
                            No expenses match
                            these filters.
                        </Text>
                    ) : (
                        filteredExpenses.map(
                            (expense) => (
                                <View
                                    key={
                                        expense.id
                                    }
                                    style={
                                        styles.expenseRow
                                    }
                                >
                                    <View
                                        style={
                                            styles.expenseTop
                                        }
                                    >
                                        <View
                                            style={{
                                                flex: 1,
                                            }}
                                        >
                                            <Text
                                                style={
                                                    styles.itemTitle
                                                }
                                            >
                                                {
                                                    expense.title
                                                }
                                            </Text>

                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                {
                                                    expense.category
                                                }{" "}
                                                ·{" "}
                                                {
                                                    expense.expense_date
                                                }
                                            </Text>
                                        </View>

                                        <Text
                                            style={
                                                styles.expenseAmount
                                            }
                                        >
                                            {money(
                                                Number(
                                                    expense.amount,
                                                ),
                                            )}
                                        </Text>
                                    </View>

                                    <Text
                                        style={
                                            styles.paymentText
                                        }
                                    >
                                        Paid by:{" "}
                                        {expense.payment_method.replace(
                                            "_",
                                            " ",
                                        )}
                                    </Text>

                                    {!!expense.description && (
                                        <Text
                                            style={
                                                styles.description
                                            }
                                        >
                                            {
                                                expense.description
                                            }
                                        </Text>
                                    )}
                                </View>
                            ),
                        )
                    )}
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: "#F3F6FA",
    },

    content: {
        padding: 16,
        paddingBottom: 40,
    },

    center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#F3F6FA",
        gap: 12,
        padding: 24,
    },

    heading: {
        fontSize: 27,
        fontWeight: "800",
        color: "#142238",
    },

    subtitle: {
        color: "#657187",
        marginTop: 5,
        marginBottom: 18,
        lineHeight: 21,
    },

    summaryGrid: {
        gap: 10,
        marginBottom: 16,
    },

    summaryCard: {
        backgroundColor: "#FFFFFF",
        padding: 16,
        borderRadius: 15,
        borderWidth: 1,
        borderColor: "#E4EAF2",
    },

    summaryPrimary: {
        backgroundColor: "#123A63",
        borderColor: "#123A63",
    },

    summaryLabel: {
        color: "#D7E7F8",
        fontSize: 13,
    },

    summaryValue: {
        color: "#FFFFFF",
        fontSize: 25,
        fontWeight: "800",
        marginTop: 6,
    },

    summaryFoot: {
        color: "#D7E7F8",
        marginTop: 5,
        fontSize: 12,
    },

    summaryLabelDark: {
        color: "#657187",
        fontSize: 13,
    },

    summaryValueDark: {
        color: "#17263D",
        fontSize: 21,
        fontWeight: "800",
        marginTop: 6,
    },

    card: {
        backgroundColor: "#FFFFFF",
        padding: 16,
        borderRadius: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: "#E4EAF2",
    },

    cardTitle: {
        fontSize: 18,
        fontWeight: "800",
        color: "#17263D",
        marginBottom: 13,
    },

    field: {
        marginBottom: 12,
    },

    label: {
        color: "#39485E",
        fontWeight: "700",
        fontSize: 13,
        marginBottom: 7,
    },

    input: {
        backgroundColor: "#FFFFFF",
        borderColor: "#D8E0EA",
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 12,
        color: "#17263D",
        fontSize: 15,
        marginBottom: 12,
    },

    chipWrap: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: 15,
    },

    chip: {
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 20,
        backgroundColor: "#F0F3F7",
        borderWidth: 1,
        borderColor: "#E0E6EE",
    },

    chipSelected: {
        backgroundColor: "#DCEEFF",
        borderColor: "#1769AA",
    },

    chipText: {
        color: "#435168",
        fontWeight: "600",
        fontSize: 13,
    },

    chipTextSelected: {
        color: "#12558B",
    },

    primaryButton: {
        backgroundColor: "#1769AA",
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 11,
        alignItems: "center",
        marginTop: 4,
    },

    primaryButtonText: {
        color: "#FFFFFF",
        fontWeight: "800",
        fontSize: 15,
    },

    disabledButton: {
        opacity: 0.5,
    },

    pressed: {
        opacity: 0.8,
    },

    secondaryButton: {
        borderWidth: 1,
        borderColor: "#CBD5E1",
        padding: 11,
        borderRadius: 10,
        alignItems: "center",
        marginBottom: 14,
    },

    secondaryButtonText: {
        color: "#334155",
        fontWeight: "700",
    },

    totalLine: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        backgroundColor: "#F0F6FC",
        padding: 12,
        borderRadius: 10,
        marginBottom: 5,
    },

    totalLabel: {
        color: "#39485E",
        fontWeight: "700",
        flex: 1,
    },

    totalValue: {
        color: "#123A63",
        fontWeight: "900",
        fontSize: 15,
    },

    muted: {
        color: "#758196",
        fontSize: 13,
        lineHeight: 19,
    },

    empty: {
        color: "#758196",
        textAlign: "center",
        paddingVertical: 18,
    },

    expenseRow: {
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: "#E9EDF3",
    },

    expenseTop: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
    },

    itemTitle: {
        color: "#17263D",
        fontWeight: "800",
        fontSize: 14,
        marginBottom: 4,
    },

    expenseAmount: {
        color: "#B45309",
        fontWeight: "800",
        fontSize: 14,
    },

    paymentText: {
        color: "#64748B",
        fontSize: 12,
        marginTop: 7,
        textTransform: "capitalize",
    },

    description: {
        color: "#64748B",
        fontSize: 13,
        marginTop: 6,
        lineHeight: 19,
    },
});