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
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { formatUGX } from "../store/useCartStore";
import { useBusinessAuth } from "../lib/AuthContext";
import {
    createProduct,
    createProductCategory,
    getProductCategories,
    type ProductCategory,
} from "../lib/productsService";

const unitOptions = [
    "piece",
    "kg",
    "g",
    "tonne",
    "litre",
    "ml",
    "bottle",
    "can",
    "packet",
    "sachet",
    "box",
    "carton",
    "pack",
    "pair",
    "dozen",
    "metre",
    "cm",
    "roll",
    "bag",
    "bunch",
    "set",
];

const inputFields = [
    {
        key: "name",
        label: "Product name",
        placeholder: "e.g. Sugar, Cement, T-shirt, Paracetamol",
    },
    {
        key: "costPrice",
        label: "Cost price (UGX)",
        placeholder: "e.g. 90000",
    },
    {
        key: "price",
        label: "Selling price (UGX)",
        placeholder: "e.g. 120000",
    },
    {
        key: "stock",
        label: "Opening stock",
        placeholder: "e.g. 25",
    },
    {
        key: "lowStockThreshold",
        label: "Low-stock alert level",
        placeholder: "e.g. 5",
    },
] as const;

function createProductId(): string {
    return `product-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function showMessage(
    title: string,
    message: string,
    onDone?: () => void,
) {
    if (Platform.OS === "web") {
        if (typeof window !== "undefined") {
            window.alert(`${title}\n\n${message}`);
        }
        onDone?.();
        return;
    }

    Alert.alert(
        title,
        message,
        onDone
            ? [{ text: "Done", onPress: onDone }]
            : [{ text: "OK" }],
    );
}

export default function AddProductScreen() {
    const router = useRouter();
    const { business, role } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Your business";
    const canManageInventory = role === "owner" || role === "manager";

    const [name, setName] = useState("");
    const [category, setCategory] = useState("");
    const [variant, setVariant] = useState("");
    const [unit, setUnit] = useState("piece");
    const [costPrice, setCostPrice] = useState("");
    const [price, setPrice] = useState("");
    const [stock, setStock] = useState("");
    const [lowStockThreshold, setLowStockThreshold] = useState("5");

    const [categories, setCategories] = useState<ProductCategory[]>([]);
    const [categoriesLoading, setCategoriesLoading] = useState(true);
    const [categoryError, setCategoryError] = useState("");
    const [newCategoryName, setNewCategoryName] = useState("");
    const [showNewCategory, setShowNewCategory] = useState(false);
    const [addingCategory, setAddingCategory] = useState(false);
    const [saving, setSaving] = useState(false);

    const loadCategories = useCallback(async () => {
        if (!businessId) {
            setCategories([]);
            setCategoriesLoading(false);
            return;
        }

        setCategoriesLoading(true);
        setCategoryError("");

        try {
            const result = await getProductCategories(businessId);
            setCategories(result);

            setCategory((current) => {
                if (current && result.some((item) => item.name === current)) {
                    return current;
                }
                return result[0]?.name ?? "";
            });
        } catch (error) {
            const message = error instanceof Error
                ? error.message
                : "Could not load categories.";
            setCategoryError(message);
        } finally {
            setCategoriesLoading(false);
        }
    }, [businessId]);

    useEffect(() => {
        void loadCategories();
    }, [loadCategories]);

    const fieldValues = {
        name,
        costPrice,
        price,
        stock,
        lowStockThreshold,
    };

    const updateField = (
        key: keyof typeof fieldValues,
        value: string,
    ) => {
        switch (key) {
            case "name":
                setName(value);
                break;
            case "costPrice":
                setCostPrice(value);
                break;
            case "price":
                setPrice(value);
                break;
            case "stock":
                setStock(value);
                break;
            case "lowStockThreshold":
                setLowStockThreshold(value);
                break;
        }
    };

    const addCategory = async () => {
        if (!businessId || addingCategory || saving) return;

        const cleanName = newCategoryName.trim().replace(/\s+/g, " ");
        if (!cleanName) {
            showMessage("Category name required", "Enter a name for the new category.");
            return;
        }

        if (categories.some((item) => item.name.toLowerCase() === cleanName.toLowerCase())) {
            showMessage("Category already exists", "This business already has that category.");
            return;
        }

        setAddingCategory(true);
        try {
            const created = await createProductCategory(businessId, cleanName);
            setCategories((current) =>
                [...current, created].sort((a, b) => a.name.localeCompare(b.name)),
            );
            setCategory(created.name);
            setNewCategoryName("");
            setShowNewCategory(false);
            showMessage("Category added", `${created.name} is now available in ${businessName}.`);
        } catch (error) {
            showMessage(
                "Could not add category",
                error instanceof Error ? error.message : "An unexpected error occurred.",
            );
        } finally {
            setAddingCategory(false);
        }
    };

    const saveProduct = async () => {
        if (saving) return;

        if (!businessId) {
            showMessage(
                "Business unavailable",
                "No active business workspace is currently selected. Return to your business dashboard and try again.",
            );
            return;
        }

        if (!canManageInventory) {
            showMessage(
                "Access denied",
                "Only an owner or manager can add products to this business.",
            );
            return;
        }

        const cleanName = name.trim();
        const cost = Number(costPrice);
        const selling = Number(price);
        const openingStock = Number(stock);
        const alertLevel = Number(lowStockThreshold);

        if (!cleanName) {
            showMessage("Missing details", "Enter the product name.");
            return;
        }

        if (!category.trim()) {
            showMessage(
                "Category required",
                "Select a category or create a new category for this business.",
            );
            return;
        }

        if (
            costPrice.trim() === "" ||
            price.trim() === "" ||
            stock.trim() === "" ||
            lowStockThreshold.trim() === "" ||
            !Number.isFinite(cost) ||
            !Number.isFinite(selling) ||
            !Number.isInteger(openingStock) ||
            !Number.isInteger(alertLevel) ||
            cost < 0 ||
            selling <= 0 ||
            openingStock < 0 ||
            alertLevel < 0
        ) {
            showMessage(
                "Check your values",
                "Enter valid prices, a positive selling price, and whole-number stock quantities of zero or more.",
            );
            return;
        }

        setSaving(true);
        try {
            await createProduct(businessId, {
                id: createProductId(),
                name: cleanName,
                variant: variant.trim(),
                category,
                unit,
                price: selling,
                costPrice: cost,
                stock: openingStock,
                lowStockThreshold: alertLevel,
            });

            const variantText = variant.trim() ? ` (${variant.trim()})` : "";
            showMessage(
                "Product added",
                `${cleanName}${variantText} has been saved to ${businessName} inventory with ${openingStock} ${unit}.`,
                () => router.replace("/inventory"),
            );
        } catch (error) {
            console.error("Add product error:", error);
            const errorMessage = error instanceof Error
                ? error.message
                : "An unexpected error occurred.";

            showMessage(
                /duplicate key|unique constraint|products_name_category_variant_key|products_business_name_category_variant_key/i.test(errorMessage)
                    ? "Product already exists"
                    : "Could not add product",
                errorMessage,
            );
        } finally {
            setSaving(false);
        }
    };

    if (!businessId) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.unavailableContainer}>
                    <View style={styles.unavailableIcon}>
                        <Ionicons name="business-outline" size={34} color="#2563EB" />
                    </View>
                    <Text style={styles.unavailableTitle}>No business selected</Text>
                    <Text style={styles.unavailableText}>
                        Select an active business workspace before adding inventory.
                    </Text>
                    <TouchableOpacity style={styles.backToBusinessButton} onPress={() => router.back()}>
                        <Text style={styles.backToBusinessText}>Go Back</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    if (!canManageInventory) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.unavailableContainer}>
                    <View style={styles.unavailableIcon}>
                        <Ionicons name="lock-closed-outline" size={34} color="#2563EB" />
                    </View>
                    <Text style={styles.unavailableTitle}>Inventory access required</Text>
                    <Text style={styles.unavailableText}>
                        Only an owner or manager can add products to {businessName}.
                    </Text>
                    <TouchableOpacity style={styles.backToBusinessButton} onPress={() => router.back()}>
                        <Text style={styles.backToBusinessText}>Go Back</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === "ios" ? "padding" : undefined}
            >
                <View style={styles.header}>
                    <TouchableOpacity
                        onPress={() => router.back()}
                        style={styles.backButton}
                        accessibilityLabel="Go back"
                    >
                        <Ionicons name="arrow-back" size={23} color="#0F172A" />
                    </TouchableOpacity>
                    <View style={styles.headerText}>
                        <Text style={styles.title}>Add Product</Text>
                        <Text style={styles.subtitle} numberOfLines={1}>{businessName}</Text>
                    </View>
                </View>

                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <View style={styles.infoCard}>
                        <Ionicons name="cube-outline" size={25} color="#2563EB" />
                        <View style={styles.infoText}>
                            <Text style={styles.infoTitle}>New inventory item</Text>
                            <Text style={styles.infoDescription}>
                                Add any product your business sells. Choose its category,
                                stock unit, prices and opening quantity.
                            </Text>
                        </View>
                    </View>

                    <Text style={styles.sectionTitle}>Product information</Text>

                    {inputFields.slice(0, 1).map((field) => (
                        <View style={styles.field} key={field.key}>
                            <Text style={styles.label}>{field.label}</Text>
                            <TextInput
                                style={styles.input}
                                value={fieldValues[field.key]}
                                onChangeText={(value) => updateField(field.key, value)}
                                placeholder={field.placeholder}
                                placeholderTextColor="#94A3B8"
                                autoCapitalize="words"
                                editable={!saving}
                            />
                        </View>
                    ))}

                    <Text style={styles.label}>Category</Text>
                    {categoriesLoading ? (
                        <View style={styles.loadingRow}>
                            <ActivityIndicator color="#2563EB" />
                            <Text style={styles.helperText}>Loading your business categories...</Text>
                        </View>
                    ) : (
                        <>
                            {categoryError ? (
                                <View style={styles.errorCard}>
                                    <Text style={styles.errorText}>{categoryError}</Text>
                                    <TouchableOpacity onPress={() => void loadCategories()}>
                                        <Text style={styles.retryText}>Retry</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : null}

                            <View style={styles.options}>
                                {categories.map((item) => (
                                    <TouchableOpacity
                                        key={item.id}
                                        style={[
                                            styles.option,
                                            category === item.name && styles.selectedOption,
                                        ]}
                                        onPress={() => setCategory(item.name)}
                                        disabled={saving}
                                    >
                                        <Text
                                            style={[
                                                styles.optionText,
                                                category === item.name && styles.selectedOptionText,
                                            ]}
                                        >
                                            {item.name}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                                {categories.length === 0 && !categoryError ? (
                                    <Text style={styles.helperText}>
                                        This business has no categories yet. Add the first one below.
                                    </Text>
                                ) : null}
                            </View>
                        </>
                    )}

                    <TouchableOpacity
                        style={styles.addCategoryToggle}
                        onPress={() => setShowNewCategory((value) => !value)}
                        disabled={saving || addingCategory}
                    >
                        <Ionicons name="add-circle-outline" size={19} color="#2563EB" />
                        <Text style={styles.addCategoryToggleText}>
                            {showNewCategory ? "Cancel new category" : "Create a new category"}
                        </Text>
                    </TouchableOpacity>

                    {showNewCategory ? (
                        <View style={styles.newCategoryCard}>
                            <TextInput
                                style={styles.input}
                                value={newCategoryName}
                                onChangeText={setNewCategoryName}
                                placeholder="e.g. Groceries, Beverages, Hardware"
                                placeholderTextColor="#94A3B8"
                                autoCapitalize="words"
                                editable={!addingCategory && !saving}
                                maxLength={60}
                            />
                            <TouchableOpacity
                                style={[
                                    styles.smallPrimaryButton,
                                    addingCategory && styles.disabledButton,
                                ]}
                                onPress={() => void addCategory()}
                                disabled={addingCategory || saving}
                            >
                                {addingCategory
                                    ? <ActivityIndicator color="#FFFFFF" />
                                    : <Text style={styles.smallPrimaryButtonText}>Save category</Text>}
                            </TouchableOpacity>
                        </View>
                    ) : null}

                    <Text style={styles.label}>Product variant / description (optional)</Text>
                    <TextInput
                        style={styles.input}
                        value={variant}
                        onChangeText={setVariant}
                        placeholder="e.g. 4L, Large, Red, 500mg, Model X"
                        placeholderTextColor="#94A3B8"
                        editable={!saving}
                    />

                    <Text style={[styles.label, styles.unitLabel]}>Stock unit</Text>
                    <Text style={styles.helperText}>
                        Choose how this product is counted in your inventory.
                    </Text>
                    <View style={styles.options}>
                        {unitOptions.map((item) => (
                            <TouchableOpacity
                                key={item}
                                style={[
                                    styles.unitOption,
                                    unit === item && styles.selectedOption,
                                ]}
                                onPress={() => setUnit(item)}
                                disabled={saving}
                            >
                                <Text
                                    style={[
                                        styles.optionText,
                                        unit === item && styles.selectedOptionText,
                                    ]}
                                >
                                    {item}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={styles.sectionTitle}>Prices and stock</Text>

                    {inputFields.slice(1).map((field) => (
                        <View style={styles.field} key={field.key}>
                            <Text style={styles.label}>{field.label}</Text>
                            <TextInput
                                style={styles.input}
                                value={fieldValues[field.key]}
                                onChangeText={(value) => updateField(field.key, value)}
                                placeholder={field.placeholder}
                                placeholderTextColor="#94A3B8"
                                keyboardType="number-pad"
                                editable={!saving}
                            />
                        </View>
                    ))}

                    <View style={styles.preview}>
                        <Text style={styles.previewLabel}>Selling price preview</Text>
                        <Text style={styles.previewPrice}>
                            {formatUGX(Number(price) || 0)}
                        </Text>
                        <Text style={styles.previewDetails} numberOfLines={2}>
                            {name.trim() || "New product"}
                            {variant.trim() ? ` · ${variant.trim()}` : ""}
                            {` · ${unit} · ${businessName}`}
                        </Text>
                    </View>

                    <TouchableOpacity
                        style={[styles.saveButton, saving && styles.disabledButton]}
                        onPress={() => void saveProduct()}
                        disabled={saving || categoriesLoading || !!categoryError}
                    >
                        {saving
                            ? <ActivityIndicator color="#FFFFFF" />
                            : <Ionicons name="cloud-upload-outline" size={22} color="#FFFFFF" />}
                        <Text style={styles.saveButtonText}>
                            {saving ? "Saving to cloud..." : "Add to Inventory"}
                        </Text>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: "#F8FAFC" },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 18,
        paddingVertical: 14,
        backgroundColor: "#FFFFFF",
        borderBottomWidth: 1,
        borderBottomColor: "#E2E8F0",
    },
    backButton: {
        width: 42,
        height: 42,
        borderRadius: 13,
        backgroundColor: "#F1F5F9",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },
    headerText: { flex: 1 },
    title: { fontSize: 22, fontWeight: "800", color: "#0F172A" },
    subtitle: { fontSize: 13, color: "#64748B", marginTop: 3 },
    content: { padding: 18, paddingBottom: 35 },
    infoCard: {
        flexDirection: "row",
        padding: 15,
        borderRadius: 16,
        backgroundColor: "#EFF6FF",
        marginBottom: 24,
        gap: 12,
    },
    infoText: { flex: 1 },
    infoTitle: { fontSize: 15, fontWeight: "700", color: "#1E3A8A" },
    infoDescription: {
        fontSize: 13,
        lineHeight: 19,
        color: "#475569",
        marginTop: 4,
    },
    sectionTitle: {
        fontSize: 17,
        fontWeight: "800",
        color: "#0F172A",
        marginBottom: 15,
        marginTop: 12,
    },
    field: { marginBottom: 16 },
    label: {
        fontSize: 13,
        fontWeight: "700",
        color: "#334155",
        marginBottom: 8,
        marginTop: 12,
    },
    input: {
        minHeight: 50,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        borderRadius: 12,
        backgroundColor: "#FFFFFF",
        paddingHorizontal: 14,
        fontSize: 15,
        color: "#0F172A",
    },
    options: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: 14,
        marginTop: 8,
    },
    option: {
        borderWidth: 1,
        borderColor: "#CBD5E1",
        backgroundColor: "#FFFFFF",
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    unitOption: {
        borderWidth: 1,
        borderColor: "#CBD5E1",
        backgroundColor: "#FFFFFF",
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
    },
    selectedOption: { backgroundColor: "#DBEAFE", borderColor: "#2563EB" },
    optionText: { fontSize: 13, fontWeight: "600", color: "#475569" },
    selectedOptionText: { color: "#1D4ED8" },
    loadingRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 14,
    },
    helperText: {
        color: "#64748B",
        fontSize: 12,
        lineHeight: 18,
        marginTop: 4,
        marginBottom: 5,
    },
    errorCard: {
        padding: 12,
        borderRadius: 10,
        backgroundColor: "#FEF2F2",
        borderWidth: 1,
        borderColor: "#FECACA",
        marginVertical: 8,
    },
    errorText: { color: "#991B1B", fontSize: 13 },
    retryText: {
        color: "#1D4ED8",
        fontWeight: "800",
        marginTop: 8,
    },
    addCategoryToggle: {
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        alignSelf: "flex-start",
        paddingVertical: 8,
        marginBottom: 8,
    },
    addCategoryToggleText: {
        color: "#2563EB",
        fontSize: 13,
        fontWeight: "800",
    },
    newCategoryCard: {
        padding: 12,
        borderRadius: 13,
        borderWidth: 1,
        borderColor: "#BFDBFE",
        backgroundColor: "#EFF6FF",
        gap: 10,
        marginBottom: 12,
    },
    smallPrimaryButton: {
        minHeight: 42,
        backgroundColor: "#2563EB",
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
    },
    smallPrimaryButtonText: {
        color: "#FFFFFF",
        fontWeight: "800",
        fontSize: 13,
    },
    unitLabel: { marginTop: 18 },
    preview: {
        padding: 17,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#E2E8F0",
        borderRadius: 16,
        marginTop: 12,
        marginBottom: 20,
    },
    previewLabel: { fontSize: 12, color: "#64748B", fontWeight: "600" },
    previewPrice: {
        fontSize: 24,
        fontWeight: "800",
        color: "#0F172A",
        marginTop: 5,
    },
    previewDetails: { fontSize: 13, color: "#64748B", marginTop: 4 },
    saveButton: {
        minHeight: 54,
        backgroundColor: "#2563EB",
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 9,
    },
    disabledButton: { opacity: 0.6 },
    saveButtonText: { fontSize: 16, color: "#FFFFFF", fontWeight: "800" },
    unavailableContainer: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 30,
    },
    unavailableIcon: {
        width: 72,
        height: 72,
        borderRadius: 24,
        backgroundColor: "#EFF6FF",
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 18,
    },
    unavailableTitle: {
        fontSize: 21,
        fontWeight: "800",
        color: "#0F172A",
        textAlign: "center",
    },
    unavailableText: {
        fontSize: 14,
        lineHeight: 21,
        color: "#64748B",
        textAlign: "center",
        marginTop: 8,
        maxWidth: 360,
    },
    backToBusinessButton: {
        marginTop: 22,
        backgroundColor: "#2563EB",
        paddingHorizontal: 24,
        paddingVertical: 13,
        borderRadius: 12,
    },
    backToBusinessText: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "800",
    },
});
