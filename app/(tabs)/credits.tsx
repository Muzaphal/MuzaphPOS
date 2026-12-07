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

type Customer = {
    id: number;
    name: string;
    phone: string | null;
    notes?: string | null;
};

type Credit = {
    id: number;
    customer_id: number;
    description: string;
    original_amount: number;
    due_date: string | null;
    created_at: string;
    notes?: string | null;
};

type Payment = {
    id: number;
    credit_id: number;
    amount: number;
    payment_method: string;
    created_at: string;
};

const money = (value: number) =>
    `UGX ${Math.round(value).toLocaleString("en-UG")}`;

const paymentMethods = [
    { label: "Cash", value: "cash" },
    { label: "Mobile money", value: "mobile_money" },
    { label: "Bank transfer", value: "bank_transfer" },
    { label: "Card", value: "card" },
];

export default function CreditsScreen() {
    const { business } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Your business";

    const [customers, setCustomers] = useState<Customer[]>([]);
    const [credits, setCredits] = useState<Credit[]>([]);
    const [payments, setPayments] = useState<Payment[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState("");

    const [customerName, setCustomerName] = useState("");
    const [customerPhone, setCustomerPhone] = useState("");
    const [customerNotes, setCustomerNotes] = useState("");

    const [creditCustomerId, setCreditCustomerId] =
        useState<number | null>(null);
    const [creditDescription, setCreditDescription] = useState("");
    const [creditAmount, setCreditAmount] = useState("");
    const [creditDueDate, setCreditDueDate] = useState("");
    const [creditNotes, setCreditNotes] = useState("");

    const [selectedCreditId, setSelectedCreditId] =
        useState<number | null>(null);
    const [repaymentAmount, setRepaymentAmount] = useState("");
    const [repaymentMethod, setRepaymentMethod] = useState("cash");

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
             * Verify that the signed-in user actually belongs
             * to the currently selected business.
             */
            const { data: membership, error: membershipError } =
                await supabase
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
             * Verify that the selected business still exists
             * and is active.
             */
            const { data: selectedBusiness, error: businessError } =
                await supabase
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
             * Load ONLY data belonging to the selected business.
             */
            const [
                customersResult,
                creditsResult,
                paymentsResult,
            ] = await Promise.all([
                supabase
                    .from("customers")
                    .select("id, name, phone, notes")
                    .eq("business_id", businessId)
                    .order("name"),

                supabase
                    .from("customer_credits")
                    .select(
                        "id, customer_id, description, original_amount, due_date, created_at, notes",
                    )
                    .eq("business_id", businessId)
                    .order("created_at", {
                        ascending: false,
                    }),

                supabase
                    .from("credit_payments")
                    .select(
                        "id, credit_id, amount, payment_method, created_at",
                    )
                    .eq("business_id", businessId)
                    .order("created_at", {
                        ascending: false,
                    }),
            ]);

            if (customersResult.error) {
                throw customersResult.error;
            }

            if (creditsResult.error) {
                throw creditsResult.error;
            }

            if (paymentsResult.error) {
                throw paymentsResult.error;
            }

            setCustomers(
                (customersResult.data ?? []) as Customer[],
            );

            setCredits(
                (creditsResult.data ?? []) as Credit[],
            );

            setPayments(
                (paymentsResult.data ?? []) as Payment[],
            );
        } catch (error: any) {
            Alert.alert(
                "Could not load credits",
                error?.message ?? "Please try again.",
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

    const balanceFor = (creditId: number) => {
        const credit = credits.find(
            (item) => item.id === creditId,
        );

        if (!credit) {
            return 0;
        }

        const paid = payments
            .filter(
                (item) => item.credit_id === creditId,
            )
            .reduce(
                (sum, item) =>
                    sum + Number(item.amount),
                0,
            );

        return Math.max(
            0,
            Number(credit.original_amount) - paid,
        );
    };

    const outstanding = useMemo(
        () =>
            credits.reduce(
                (sum, credit) =>
                    sum + balanceFor(credit.id),
                0,
            ),
        [credits, payments],
    );

    const filteredCustomers = customers.filter(
        (customer) => {
            const term = search.trim().toLowerCase();

            return (
                !term ||
                customer.name
                    .toLowerCase()
                    .includes(term) ||
                (customer.phone ?? "")
                    .toLowerCase()
                    .includes(term)
            );
        },
    );

    async function addCustomer() {
        if (!businessId) {
            Alert.alert(
                "Business not selected",
                "Please return to the dashboard and select a business.",
            );
            return;
        }

        if (!customerName.trim()) {
            Alert.alert(
                "Customer name required",
                "Enter the customer's name.",
            );
            return;
        }

        setSaving(true);

        try {
            const { error } = await supabase
                .from("customers")
                .insert({
                    business_id: businessId,
                    name: customerName.trim(),
                    phone:
                        customerPhone.trim() ||
                        null,
                    notes:
                        customerNotes.trim() ||
                        null,
                });

            if (error) {
                throw error;
            }

            setCustomerName("");
            setCustomerPhone("");
            setCustomerNotes("");

            await loadData();

            Alert.alert(
                "Customer added",
                "The customer has been saved.",
            );
        } catch (error: any) {
            Alert.alert(
                "Could not add customer",
                error?.message ??
                "Please try again.",
            );
        } finally {
            setSaving(false);
        }
    }

    async function addCredit() {
        if (!businessId) {
            Alert.alert(
                "Business not selected",
                "Please return to the dashboard and select a business.",
            );
            return;
        }

        const amount = Number(
            creditAmount
                .replace(/,/g, "")
                .trim(),
        );

        if (!creditCustomerId) {
            Alert.alert(
                "Select a customer",
                "Choose the customer who owes the money.",
            );
            return;
        }

        if (!creditDescription.trim()) {
            Alert.alert(
                "Description required",
                "Enter what the credit is for.",
            );
            return;
        }

        if (
            !Number.isFinite(amount) ||
            amount <= 0
        ) {
            Alert.alert(
                "Invalid amount",
                "Enter an amount greater than zero.",
            );
            return;
        }

        if (
            creditDueDate &&
            !/^\d{4}-\d{2}-\d{2}$/.test(
                creditDueDate,
            )
        ) {
            Alert.alert(
                "Invalid due date",
                "Use YYYY-MM-DD, for example 2026-10-30.",
            );
            return;
        }

        setSaving(true);

        try {
            const { error } = await supabase
                .from("customer_credits")
                .insert({
                    business_id: businessId,
                    customer_id:
                        creditCustomerId,
                    description:
                        creditDescription.trim(),
                    original_amount: amount,
                    due_date:
                        creditDueDate || null,
                    notes:
                        creditNotes.trim() ||
                        null,
                });

            if (error) {
                throw error;
            }

            setCreditDescription("");
            setCreditAmount("");
            setCreditDueDate("");
            setCreditNotes("");
            setCreditCustomerId(null);

            await loadData();

            Alert.alert(
                "Credit recorded",
                "The customer credit has been saved.",
            );
        } catch (error: any) {
            Alert.alert(
                "Could not record credit",
                error?.message ??
                "Please try again.",
            );
        } finally {
            setSaving(false);
        }
    }

    async function addRepayment() {
        if (!businessId || !selectedCreditId) {
            return;
        }

        const amount = Number(
            repaymentAmount
                .replace(/,/g, "")
                .trim(),
        );

        const balance =
            balanceFor(selectedCreditId);

        if (
            !Number.isFinite(amount) ||
            amount <= 0
        ) {
            Alert.alert(
                "Invalid amount",
                "Enter a repayment greater than zero.",
            );
            return;
        }

        if (amount > balance) {
            Alert.alert(
                "Repayment is too high",
                `The remaining balance is ${money(
                    balance,
                )}.`,
            );
            return;
        }

        setSaving(true);

        try {
            const { error } = await supabase
                .from("credit_payments")
                .insert({
                    business_id: businessId,
                    credit_id:
                        selectedCreditId,
                    amount,
                    payment_method:
                        repaymentMethod,
                });

            if (error) {
                throw error;
            }

            setRepaymentAmount("");
            setSelectedCreditId(null);

            await loadData();

            Alert.alert(
                "Repayment saved",
                "The credit balance has been updated.",
            );
        } catch (error: any) {
            Alert.alert(
                "Could not save repayment",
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
        setValue: (value: string) => void,
        placeholder: string,
        keyboardType:
            | "default"
            | "numeric"
            | "phone-pad" = "default",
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

    const actionButton = (
        label: string,
        onPress: () => void,
        disabled = false,
    ) => (
        <Pressable
            onPress={onPress}
            disabled={disabled || saving}
            style={({ pressed }) => [
                styles.primaryButton,
                (disabled || saving) &&
                styles.disabledButton,
                pressed && styles.pressed,
            ]}
        >
            {saving ? (
                <ActivityIndicator color="#FFFFFF" />
            ) : (
                <Text
                    style={
                        styles.primaryButtonText
                    }
                >
                    {label}
                </Text>
            )}
        </Pressable>
    );

    if (loading && !businessId) {
        return (
            <View style={styles.center}>
                <ActivityIndicator
                    size="large"
                    color="#1769AA"
                />

                <Text style={styles.muted}>
                    Loading customer credits…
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
                            marginTop: 8,
                        },
                    ]}
                >
                    Please return to the dashboard
                    and select your business
                    workspace.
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
                    Customer Credits
                </Text>

                <Text style={styles.subtitle}>
                    Manage customer debts and
                    repayments for{" "}
                    {businessName}.
                </Text>

                <View
                    style={styles.summaryCard}
                >
                    <Text
                        style={
                            styles.summaryLabel
                        }
                    >
                        Total outstanding
                    </Text>

                    <Text
                        style={
                            styles.summaryValue
                        }
                    >
                        {money(outstanding)}
                    </Text>

                    <Text
                        style={
                            styles.summaryFoot
                        }
                    >
                        {
                            credits.filter(
                                (credit) =>
                                    balanceFor(
                                        credit.id,
                                    ) > 0,
                            ).length
                        }{" "}
                        unpaid credit record(s)
                    </Text>
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Add a customer
                    </Text>

                    {input(
                        "Customer name *",
                        customerName,
                        setCustomerName,
                        "Full name",
                    )}

                    {input(
                        "Phone number",
                        customerPhone,
                        setCustomerPhone,
                        "07…",
                        "phone-pad",
                    )}

                    {input(
                        "Notes (optional)",
                        customerNotes,
                        setCustomerNotes,
                        "Customer details",
                    )}

                    {actionButton(
                        "Save customer",
                        addCustomer,
                    )}
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Record a credit
                    </Text>

                    <Text style={styles.label}>
                        Choose customer *
                    </Text>

                    {customers.length ===
                        0 ? (
                        <Text
                            style={
                                styles.muted
                            }
                        >
                            Add a customer
                            first.
                        </Text>
                    ) : (
                        <View
                            style={
                                styles.chipWrap
                            }
                        >
                            {customers.map(
                                (customer) => (
                                    <Pressable
                                        key={
                                            customer.id
                                        }
                                        onPress={() =>
                                            setCreditCustomerId(
                                                customer.id,
                                            )
                                        }
                                        style={[
                                            styles.chip,
                                            creditCustomerId ===
                                            customer.id &&
                                            styles.chipSelected,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.chipText,
                                                creditCustomerId ===
                                                customer.id &&
                                                styles.chipTextSelected,
                                            ]}
                                        >
                                            {
                                                customer.name
                                            }
                                        </Text>
                                    </Pressable>
                                ),
                            )}
                        </View>
                    )}

                    {input(
                        "What is the credit for? *",
                        creditDescription,
                        setCreditDescription,
                        "Paint supplied on credit",
                    )}

                    {input(
                        "Amount (UGX) *",
                        creditAmount,
                        setCreditAmount,
                        "e.g. 250000",
                        "numeric",
                    )}

                    {input(
                        "Due date (YYYY-MM-DD)",
                        creditDueDate,
                        setCreditDueDate,
                        "2026-10-30",
                    )}

                    {input(
                        "Notes (optional)",
                        creditNotes,
                        setCreditNotes,
                        "Additional details",
                    )}

                    {actionButton(
                        "Save credit",
                        addCredit,
                        customers.length === 0,
                    )}
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Record a repayment
                    </Text>

                    <Text style={styles.label}>
                        Select an outstanding
                        credit
                    </Text>

                    {credits.filter(
                        (credit) =>
                            balanceFor(
                                credit.id,
                            ) > 0,
                    ).length === 0 ? (
                        <Text
                            style={
                                styles.muted
                            }
                        >
                            There are no
                            outstanding
                            credits.
                        </Text>
                    ) : (
                        credits
                            .filter(
                                (credit) =>
                                    balanceFor(
                                        credit.id,
                                    ) > 0,
                            )
                            .map((credit) => {
                                const customer =
                                    customers.find(
                                        (c) =>
                                            c.id ===
                                            credit.customer_id,
                                    );

                                const selected =
                                    selectedCreditId ===
                                    credit.id;

                                return (
                                    <Pressable
                                        key={
                                            credit.id
                                        }
                                        onPress={() =>
                                            setSelectedCreditId(
                                                credit.id,
                                            )
                                        }
                                        style={[
                                            styles.creditChoice,
                                            selected &&
                                            styles.creditChoiceSelected,
                                        ]}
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
                                                {customer?.name ??
                                                    "Customer"}
                                            </Text>

                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                {
                                                    credit.description
                                                }
                                            </Text>
                                        </View>

                                        <Text
                                            style={
                                                styles.balanceText
                                            }
                                        >
                                            {money(
                                                balanceFor(
                                                    credit.id,
                                                ),
                                            )}
                                        </Text>
                                    </Pressable>
                                );
                            })
                    )}

                    {input(
                        "Repayment amount (UGX)",
                        repaymentAmount,
                        setRepaymentAmount,
                        "Amount received",
                        "numeric",
                    )}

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
                                        setRepaymentMethod(
                                            method.value,
                                        )
                                    }
                                    style={[
                                        styles.chip,
                                        repaymentMethod ===
                                        method.value &&
                                        styles.chipSelected,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            repaymentMethod ===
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

                    {actionButton(
                        "Save repayment",
                        addRepayment,
                        !selectedCreditId,
                    )}
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Customer balances
                    </Text>

                    <TextInput
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search by name or phone…"
                        placeholderTextColor="#8993A4"
                        style={styles.input}
                    />

                    {filteredCustomers.length ===
                        0 ? (
                        <Text
                            style={
                                styles.empty
                            }
                        >
                            No customers found.
                        </Text>
                    ) : (
                        filteredCustomers.map(
                            (customer) => {
                                const customerCredits =
                                    credits.filter(
                                        (credit) =>
                                            credit.customer_id ===
                                            customer.id,
                                    );

                                const balance =
                                    customerCredits.reduce(
                                        (
                                            sum,
                                            credit,
                                        ) =>
                                            sum +
                                            balanceFor(
                                                credit.id,
                                            ),
                                        0,
                                    );

                                return (
                                    <View
                                        key={
                                            customer.id
                                        }
                                        style={
                                            styles.customerRow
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
                                                    customer.name
                                                }
                                            </Text>

                                            {!!customer.phone && (
                                                <Text
                                                    style={
                                                        styles.muted
                                                    }
                                                >
                                                    {
                                                        customer.phone
                                                    }
                                                </Text>
                                            )}

                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                {
                                                    customerCredits.length
                                                }{" "}
                                                credit
                                                record(s)
                                            </Text>
                                        </View>

                                        <Text
                                            style={[
                                                styles.balanceText,
                                                balance ===
                                                0 &&
                                                styles.paidText,
                                            ]}
                                        >
                                            {money(
                                                balance,
                                            )}
                                        </Text>
                                    </View>
                                );
                            },
                        )
                    )}
                </View>

                <View style={styles.card}>
                    <Text
                        style={
                            styles.cardTitle
                        }
                    >
                        Recent credit records
                    </Text>

                    {credits.length === 0 ? (
                        <Text
                            style={
                                styles.empty
                            }
                        >
                            No credits recorded
                            yet.
                        </Text>
                    ) : (
                        credits.map(
                            (credit) => {
                                const customer =
                                    customers.find(
                                        (c) =>
                                            c.id ===
                                            credit.customer_id,
                                    );

                                const paid =
                                    payments
                                        .filter(
                                            (
                                                payment,
                                            ) =>
                                                payment.credit_id ===
                                                credit.id,
                                        )
                                        .reduce(
                                            (
                                                sum,
                                                payment,
                                            ) =>
                                                sum +
                                                Number(
                                                    payment.amount,
                                                ),
                                            0,
                                        );

                                const balance =
                                    balanceFor(
                                        credit.id,
                                    );

                                return (
                                    <View
                                        key={
                                            credit.id
                                        }
                                        style={
                                            styles.record
                                        }
                                    >
                                        <View
                                            style={
                                                styles.recordTop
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
                                                    {customer?.name ??
                                                        "Customer"}
                                                </Text>

                                                <Text
                                                    style={
                                                        styles.muted
                                                    }
                                                >
                                                    {
                                                        credit.description
                                                    }
                                                </Text>
                                            </View>

                                            <Text
                                                style={[
                                                    styles.status,
                                                    balance ===
                                                    0 &&
                                                    styles.paidStatus,
                                                ]}
                                            >
                                                {balance ===
                                                    0
                                                    ? "PAID"
                                                    : "OWING"}
                                            </Text>
                                        </View>

                                        <View
                                            style={
                                                styles.amountLine
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                Original
                                            </Text>

                                            <Text
                                                style={
                                                    styles.amountText
                                                }
                                            >
                                                {money(
                                                    Number(
                                                        credit.original_amount,
                                                    ),
                                                )}
                                            </Text>
                                        </View>

                                        <View
                                            style={
                                                styles.amountLine
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                Paid
                                            </Text>

                                            <Text
                                                style={
                                                    styles.amountText
                                                }
                                            >
                                                {money(
                                                    paid,
                                                )}
                                            </Text>
                                        </View>

                                        <View
                                            style={
                                                styles.amountLine
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                Balance
                                            </Text>

                                            <Text
                                                style={
                                                    styles.balanceText
                                                }
                                            >
                                                {money(
                                                    balance,
                                                )}
                                            </Text>
                                        </View>

                                        {credit.due_date ? (
                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                Due:{" "}
                                                {
                                                    credit.due_date
                                                }
                                            </Text>
                                        ) : null}

                                        {payments
                                            .filter(
                                                (
                                                    payment,
                                                ) =>
                                                    payment.credit_id ===
                                                    credit.id,
                                            )
                                            .map(
                                                (
                                                    payment,
                                                ) => (
                                                    <Text
                                                        key={
                                                            payment.id
                                                        }
                                                        style={
                                                            styles.paymentHistory
                                                        }
                                                    >
                                                        Repayment:{" "}
                                                        {money(
                                                            Number(
                                                                payment.amount,
                                                            ),
                                                        )}{" "}
                                                        ·{" "}
                                                        {payment.payment_method.replace(
                                                            "_",
                                                            " ",
                                                        )}{" "}
                                                        ·{" "}
                                                        {new Date(
                                                            payment.created_at,
                                                        ).toLocaleDateString(
                                                            "en-UG",
                                                        )}
                                                    </Text>
                                                ),
                                            )}
                                    </View>
                                );
                            },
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

    summaryCard: {
        backgroundColor: "#123A63",
        padding: 20,
        borderRadius: 18,
        marginBottom: 16,
    },

    summaryLabel: {
        color: "#D7E7F8",
        fontSize: 14,
    },

    summaryValue: {
        color: "#FFFFFF",
        fontSize: 28,
        fontWeight: "800",
        marginTop: 7,
    },

    summaryFoot: {
        color: "#D7E7F8",
        marginTop: 7,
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

    chipWrap: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: 14,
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

    creditChoice: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        marginBottom: 8,
    },

    creditChoiceSelected: {
        backgroundColor: "#EAF4FF",
        borderColor: "#1769AA",
    },

    itemTitle: {
        color: "#17263D",
        fontWeight: "800",
        fontSize: 14,
        marginBottom: 3,
    },

    balanceText: {
        color: "#B45309",
        fontWeight: "800",
        fontSize: 14,
    },

    paidText: {
        color: "#16804A",
    },

    customerRow: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 13,
        borderBottomWidth: 1,
        borderBottomColor: "#EDF0F5",
        gap: 12,
    },

    record: {
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: "#E9EDF3",
    },

    recordTop: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        marginBottom: 10,
    },

    status: {
        fontSize: 10,
        fontWeight: "900",
        color: "#B45309",
        backgroundColor: "#FFF0D7",
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 6,
    },

    paidStatus: {
        color: "#147A43",
        backgroundColor: "#DCFCE7",
    },

    amountLine: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: 4,
    },

    amountText: {
        color: "#39485E",
        fontSize: 13,
        fontWeight: "600",
    },

    paymentHistory: {
        color: "#64748B",
        fontSize: 12,
        marginTop: 7,
    },
});