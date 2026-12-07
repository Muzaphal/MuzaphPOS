
import React, {
    useCallback,
    useMemo,
    useState,
} from "react";

import {
    ActivityIndicator,
    Alert,
    FlatList,
    Modal,
    Pressable,
    RefreshControl,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import { useFocusEffect } from "expo-router";

import {
    archiveProduct,
    deleteProduct,
    getAllProducts,
    getProducts,
    restoreProduct,
    updateProduct,
    type CloudProduct,
    type UpdateCloudProduct,
} from "../lib/productsService";

import {
    adjustProductStock,
    type StockAdjustmentDirection,
} from "../lib/stockAdjustmentService";

import { useCartStore } from "../store/useCartStore";
import { useBusinessAuth } from "../lib/AuthContext";
import type { Product } from "../types";

type InventoryFilter = "active" | "archived";

type AdjustmentState = {
    direction: StockAdjustmentDirection;
    quantity: string;
    reason: string;
};

type ProductEditState = {
    name: string;
    variant: string;
    category: string;
    unit: string;
    price: string;
    costPrice: string;
    stock: string;
    lowStockThreshold: string;
    sku: string;
    barcode: string;
};

const EMPTY_ADJUSTMENT: AdjustmentState = {
    direction: "add",
    quantity: "",
    reason: "",
};

const EMPTY_EDIT: ProductEditState = {
    name: "",
    variant: "",
    category: "",
    unit: "piece",
    price: "",
    costPrice: "",
    stock: "",
    lowStockThreshold: "",
    sku: "",
    barcode: "",
};

const MEASURABLE_UNITS = new Set([
    "kg",
    "g",
    "tonne",
    "litre",
    "ml",
    "metre",
    "cm",
]);

const MAX_QUANTITY = 1_000_000;

function normalizeUnit(unit?: string | null): string {
    return (unit || "piece").trim().toLowerCase();
}

function isMeasurableUnit(unit?: string | null): boolean {
    return MEASURABLE_UNITS.has(normalizeUnit(unit));
}

function formatQuantity(
    value: number | string | null | undefined,
): string {
    const quantity = Number(value ?? 0);

    if (!Number.isFinite(quantity)) return "0";

    return quantity.toFixed(3).replace(/\.?0+$/, "");
}

function formatUGX(
    value: number | string | null | undefined,
): string {
    const amount = Number(value ?? 0);

    if (!Number.isFinite(amount)) return "UGX 0";

    return `UGX ${amount.toLocaleString("en-UG")}`;
}

function getCategoryImage(category?: string | null): string {
    const normalized = String(category ?? "").trim().toLowerCase();

    if (normalized.includes("silk")) return "🪣";
    if (normalized.includes("emulsion")) return "🎨";
    if (normalized.includes("undercoat")) return "🖌️";
    if (normalized.includes("texture")) return "🧱";
    if (normalized.includes("primer")) return "🪣";
    if (normalized.includes("gloss")) return "✨";
    if (normalized.includes("matt")) return "🎨";

    return "📦";
}

function syncProductsToLocalStore(products: CloudProduct[]) {
    const localProducts: Product[] = products.map((product) => ({
        id: product.id,
        name: product.name,
        variant: product.variant ?? "",
        category: product.category ?? "",
        price: Number(product.price ?? 0),
        costPrice: Number(product.costPrice ?? 0),
        stock: Number(product.stock ?? 0),
        unit: product.unit ?? "piece",
        image: getCategoryImage(product.category) as unknown as Product["image"],
        imageKey: product.imageKey ?? undefined,
        lowStockThreshold: Number(product.lowStockThreshold ?? 0),
    }));

    useCartStore.getState().setProducts(localProducts);
}

function cleanDecimalInput(value: string): string {
    return value
        .replace(/[^0-9.]/g, "")
        .replace(/(\..*)\./g, "$1");
}

function cleanIntegerInput(value: string): string {
    return value.replace(/[^0-9]/g, "");
}

export default function InventoryScreen() {
    const {
        business,
        role,
        isPlatformAdmin,
    } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Business";

    const [products, setProducts] = useState<CloudProduct[]>([]);
    const [filter, setFilter] = useState<InventoryFilter>("active");

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const [adjustmentModalVisible, setAdjustmentModalVisible] =
        useState(false);

    const [selectedProduct, setSelectedProduct] =
        useState<CloudProduct | null>(null);

    const [adjustment, setAdjustment] =
        useState<AdjustmentState>(EMPTY_ADJUSTMENT);

    const [savingAdjustment, setSavingAdjustment] = useState(false);

    const [processingArchive, setProcessingArchive] =
        useState<string | null>(null);

    const [processingDelete, setProcessingDelete] =
        useState<string | null>(null);

    const [editModalVisible, setEditModalVisible] = useState(false);
    const [editingProduct, setEditingProduct] =
        useState<CloudProduct | null>(null);

    const [editForm, setEditForm] =
        useState<ProductEditState>(EMPTY_EDIT);

    const [savingEdit, setSavingEdit] = useState(false);

    const loadProducts = useCallback(
        async (showRefreshing = false) => {
            if (!businessId) {
                setProducts([]);
                setLoading(false);
                setRefreshing(false);
                return;
            }

            try {
                if (showRefreshing) {
                    setRefreshing(true);
                } else {
                    setLoading(true);
                }

                const [allResult, activeResult] = await Promise.all([
                    getAllProducts(businessId),
                    getProducts(businessId),
                ]);

                setProducts(allResult);
                syncProductsToLocalStore(activeResult);
            } catch (error) {
                const message =
                    error instanceof Error
                        ? error.message
                        : "Could not load inventory.";

                Alert.alert("Inventory", message);
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [businessId],
    );

    useFocusEffect(
        useCallback(() => {
            loadProducts();
        }, [loadProducts]),
    );

    const visibleProducts = useMemo(() => {
        if (filter === "active") {
            return products.filter((product) => product.isActive);
        }

        return products.filter((product) => !product.isActive);
    }, [products, filter]);

    const activeProducts = useMemo(
        () => products.filter((product) => product.isActive),
        [products],
    );

    const archivedProducts = useMemo(
        () => products.filter((product) => !product.isActive),
        [products],
    );

    const lowStockCount = useMemo(
        () =>
            activeProducts.filter(
                (product) =>
                    Number(product.stock ?? 0) <=
                    Number(product.lowStockThreshold ?? 0),
            ).length,
        [activeProducts],
    );

    // ---------------- EDIT PRODUCT ----------------

    const openEditModal = useCallback((product: CloudProduct) => {
        setEditingProduct(product);

        setEditForm({
            name: product.name,
            variant: product.variant ?? "",
            category: product.category,
            unit: product.unit || "piece",
            price: String(product.price),
            costPrice: String(product.costPrice),
            stock: String(product.stock),
            lowStockThreshold: String(product.lowStockThreshold),
            sku: product.sku ?? "",
            barcode: product.barcode ?? "",
        });

        setEditModalVisible(true);
    }, []);

    const closeEditModal = useCallback(() => {
        if (savingEdit) return;

        setEditModalVisible(false);
        setEditingProduct(null);
        setEditForm(EMPTY_EDIT);
    }, [savingEdit]);

    const updateEditField = useCallback(
        (field: keyof ProductEditState, value: string) => {
            setEditForm((current) => ({
                ...current,
                [field]: value,
            }));
        },
        [],
    );

    const saveProductChanges = useCallback(async () => {
        if (!businessId || !editingProduct) {
            Alert.alert(
                "Business not selected",
                "Select a business before editing products.",
            );
            return;
        }

        const name = editForm.name.trim();
        const category = editForm.category.trim();
        const unit = editForm.unit.trim();

        if (!name) {
            Alert.alert("Product name required", "Enter a product name.");
            return;
        }

        if (!category) {
            Alert.alert("Category required", "Enter a product category.");
            return;
        }

        if (!unit) {
            Alert.alert("Unit required", "Enter a stock unit.");
            return;
        }

        const price = Number(editForm.price);
        const costPrice = Number(editForm.costPrice);
        const stock = Number(editForm.stock);
        const lowStockThreshold = Number(editForm.lowStockThreshold);

        if (!editForm.price.trim() || !Number.isFinite(price) || price <= 0) {
            Alert.alert(
                "Invalid selling price",
                "Enter a selling price greater than zero.",
            );
            return;
        }

        if (
            !editForm.costPrice.trim() ||
            !Number.isFinite(costPrice) ||
            costPrice < 0
        ) {
            Alert.alert(
                "Invalid cost price",
                "Enter a valid cost price. It can be zero.",
            );
            return;
        }

        if (
            !editForm.stock.trim() ||
            !Number.isFinite(stock) ||
            stock < 0 ||
            stock > MAX_QUANTITY
        ) {
            Alert.alert("Invalid stock", "Enter a valid stock quantity.");
            return;
        }

        if (
            !editForm.lowStockThreshold.trim() ||
            !Number.isFinite(lowStockThreshold) ||
            lowStockThreshold < 0 ||
            lowStockThreshold > MAX_QUANTITY
        ) {
            Alert.alert(
                "Invalid low-stock threshold",
                "Enter a valid low-stock threshold.",
            );
            return;
        }

        const measurable = isMeasurableUnit(unit);

        if (!measurable && (!Number.isInteger(stock) || !Number.isInteger(lowStockThreshold))) {
            Alert.alert(
                "Whole quantities required",
                `Stock and low-stock threshold must be whole numbers for ${unit}.`,
            );
            return;
        }

        if (measurable) {
            const hasTooManyDecimals = (value: string) => {
                const decimals = value.split(".")[1] ?? "";
                return decimals.length > 3;
            };

            if (
                hasTooManyDecimals(editForm.stock) ||
                hasTooManyDecimals(editForm.lowStockThreshold)
            ) {
                Alert.alert(
                    "Invalid decimal precision",
                    "Stock and low-stock threshold can have a maximum of three decimal places.",
                );
                return;
            }
        }

        const changes: UpdateCloudProduct = {
            name,
            variant: editForm.variant.trim(),
            category,
            unit,
            price,
            costPrice,
            stock,
            lowStockThreshold,
            sku: editForm.sku.trim(),
            barcode: editForm.barcode.trim(),
        };

        try {
            setSavingEdit(true);

            await updateProduct(
                businessId,
                editingProduct.id,
                changes,
            );

            await loadProducts();

            setEditModalVisible(false);
            setEditingProduct(null);
            setEditForm(EMPTY_EDIT);

            Alert.alert(
                "Product updated",
                `${name} has been updated successfully.`,
            );
        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : "Could not update the product.";

            Alert.alert("Product update failed", message);
        } finally {
            setSavingEdit(false);
        }
    }, [businessId, editingProduct, editForm, loadProducts]);

    // ---------------- STOCK ADJUSTMENT ----------------

    const openAdjustmentModal = useCallback(
        (product: CloudProduct) => {
            setSelectedProduct(product);
            setAdjustment(EMPTY_ADJUSTMENT);
            setAdjustmentModalVisible(true);
        },
        [],
    );

    const closeAdjustmentModal = useCallback(() => {
        if (savingAdjustment) return;

        setAdjustmentModalVisible(false);
        setSelectedProduct(null);
        setAdjustment(EMPTY_ADJUSTMENT);
    }, [savingAdjustment]);

    const updateQuantityInput = useCallback(
        (value: string) => {
            const measurable = isMeasurableUnit(selectedProduct?.unit);

            const cleaned = measurable
                ? cleanDecimalInput(value)
                : cleanIntegerInput(value);

            setAdjustment((current) => ({
                ...current,
                quantity: cleaned,
            }));
        },
        [selectedProduct],
    );

    const confirmAdjustment = useCallback(async () => {
        if (!selectedProduct) return;

        const quantityText = adjustment.quantity.trim();
        const parsedQuantity = Number(quantityText);
        const cleanReason = adjustment.reason.trim();

        if (
            !quantityText ||
            !Number.isFinite(parsedQuantity) ||
            parsedQuantity <= 0 ||
            parsedQuantity > MAX_QUANTITY
        ) {
            Alert.alert(
                "Invalid quantity",
                "Enter a quantity greater than zero and no more than 1,000,000.",
            );
            return;
        }

        const unit = normalizeUnit(selectedProduct.unit);
        const measurable = MEASURABLE_UNITS.has(unit);

        if (measurable) {
            const decimalPlaces = quantityText.includes(".")
                ? quantityText.split(".")[1].length
                : 0;

            if (decimalPlaces > 3) {
                Alert.alert(
                    "Invalid precision",
                    `Enter ${unit} quantities using no more than three decimal places.`,
                );
                return;
            }
        } else if (!Number.isInteger(parsedQuantity)) {
            Alert.alert(
                "Whole quantity required",
                `Products measured in ${unit} must use whole-number quantities.`,
            );
            return;
        }

        if (cleanReason.length < 3 || cleanReason.length > 300) {
            Alert.alert(
                "Reason required",
                "Enter a reason between 3 and 300 characters.",
            );
            return;
        }

        const currentStock = Number(selectedProduct.stock ?? 0);

        if (
            adjustment.direction === "remove" &&
            parsedQuantity > currentStock
        ) {
            Alert.alert(
                "Insufficient stock",
                `You cannot remove ${formatQuantity(parsedQuantity)} ${unit} because only ${formatQuantity(currentStock)} ${unit} are currently available.`,
            );
            return;
        }

        try {
            if (!businessId) {
                Alert.alert(
                    "Business not selected",
                    "Please select a business before adjusting stock.",
                );
                return;
            }

            setSavingAdjustment(true);

            const result = await adjustProductStock({
                businessId,
                productId: selectedProduct.id,
                direction: adjustment.direction,
                quantity: parsedQuantity,
                reason: cleanReason,
            });

            setProducts((current) =>
                current.map((product) =>
                    product.id === selectedProduct.id
                        ? { ...product, stock: result.new_stock }
                        : product,
                ),
            );

            Alert.alert(
                "Stock updated",
                `${selectedProduct.name} now has ${formatQuantity(result.new_stock)} ${unit} in stock.`,
            );

            setAdjustmentModalVisible(false);
            setSelectedProduct(null);
            setAdjustment(EMPTY_ADJUSTMENT);

            await loadProducts();
        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : "Could not update stock.";

            Alert.alert("Stock adjustment failed", message);
        } finally {
            setSavingAdjustment(false);
        }
    }, [
        adjustment.direction,
        adjustment.quantity,
        adjustment.reason,
        businessId,
        loadProducts,
        selectedProduct,
    ]);

    // ---------------- ARCHIVE AND RESTORE ----------------

    const changeArchiveState = useCallback(
        async (product: CloudProduct, shouldRestore: boolean) => {
            if (!businessId) {
                Alert.alert(
                    "Business not selected",
                    "Please select a business before managing inventory.",
                );
                return;
            }

            try {
                setProcessingArchive(product.id);

                if (shouldRestore) {
                    await restoreProduct(businessId, product.id);

                    Alert.alert(
                        "Product restored",
                        `${product.name} is active again and will appear in checkout.`,
                    );
                } else {
                    await archiveProduct(businessId, product.id);

                    Alert.alert(
                        "Product archived",
                        `${product.name} has been hidden from checkout. Sales history and product records are preserved.`,
                    );
                }

                await loadProducts();
            } catch (error) {
                const message =
                    error instanceof Error
                        ? error.message
                        : "Could not update the product status.";

                Alert.alert("Inventory", message);
            } finally {
                setProcessingArchive(null);
            }
        },
        [businessId, loadProducts],
    );

    const confirmArchive = useCallback(
        (product: CloudProduct) => {
            Alert.alert(
                "Archive product",
                `${product.name} will be hidden from checkout. Sales history and product records will be preserved.`,
                [
                    { text: "Cancel", style: "cancel" },
                    {
                        text: "Archive",
                        style: "destructive",
                        onPress: () => changeArchiveState(product, false),
                    },
                ],
            );
        },
        [changeArchiveState],
    );

    const confirmRestore = useCallback(
        (product: CloudProduct) => {
            Alert.alert(
                "Restore product",
                `${product.name} will become active and available for checkout.`,
                [
                    { text: "Cancel", style: "cancel" },
                    {
                        text: "Restore",
                        onPress: () => changeArchiveState(product, true),
                    },
                ],
            );
        },
        [changeArchiveState],
    );

    // ---------------- PERMANENT DELETE ----------------

    const performDelete = useCallback(
        async (product: CloudProduct) => {
            if (!businessId) {
                Alert.alert(
                    "Business not selected",
                    "Please select a business before deleting products.",
                );
                return;
            }

            try {
                setProcessingDelete(product.id);

                await deleteProduct(businessId, product.id);

                setProducts((current) =>
                    current.filter((item) => item.id !== product.id),
                );

                const activeResult = await getProducts(businessId);
                syncProductsToLocalStore(activeResult);

                Alert.alert(
                    "Product deleted",
                    `${product.name} has been permanently deleted. Its historical sales, receipts and stock records have been preserved.`,
                );
            } catch (error) {
                const message =
                    error instanceof Error
                        ? error.message
                        : "Could not permanently delete this product.";

                Alert.alert("Cannot delete product", message);
            } finally {
                setProcessingDelete(null);
            }
        },
        [businessId],
    );

    const confirmDelete = useCallback(
        (product: CloudProduct) => {
            Alert.alert(
                "Permanently delete product?",
                `${product.name} will be permanently removed from this business.\n\nIts existing sales, receipts, stock movements and adjustment history will be preserved. Other products and transactions will not be deleted.\n\nThis action cannot be undone.`,
                [
                    {
                        text: "Cancel",
                        style: "cancel",
                    },
                    {
                        text: "Delete permanently",
                        style: "destructive",
                        onPress: () => performDelete(product),
                    },
                ],
            );
        },
        [performDelete],
    );

    // ---------------- PRODUCT CARD ----------------

    const renderProduct = useCallback(
        ({ item }: { item: CloudProduct }) => {
            const stock = Number(item.stock ?? 0);
            const unit = normalizeUnit(item.unit);

            const lowStockThreshold = Number(
                item.lowStockThreshold ?? 0,
            );

            const isLowStock =
                item.isActive && stock <= lowStockThreshold;

            const isArchiving = processingArchive === item.id;
            const isDeleting = processingDelete === item.id;

            const isProcessing = isArchiving || isDeleting;

            return (
                <View style={styles.productCard}>
                    <View style={styles.productTopRow}>
                        <View style={styles.productIcon}>
                            <Text style={styles.productIconText}>
                                {getCategoryImage(item.category)}
                            </Text>
                        </View>

                        <View style={styles.productMain}>
                            <Text
                                style={styles.productName}
                                numberOfLines={2}
                            >
                                {item.name}
                            </Text>

                            {!!item.variant && (
                                <Text style={styles.productVariant}>
                                    {item.variant}
                                </Text>
                            )}

                            {!!item.category && (
                                <Text style={styles.productCategory}>
                                    {item.category}
                                </Text>
                            )}
                        </View>

                        <View style={styles.statusBadge}>
                            <Text
                                style={[
                                    styles.statusText,
                                    item.isActive
                                        ? styles.activeStatusText
                                        : styles.archivedStatusText,
                                ]}
                            >
                                {item.isActive ? "Active" : "Archived"}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.detailsRow}>
                        <View style={styles.detailBox}>
                            <Text style={styles.detailLabel}>
                                Selling price
                            </Text>
                            <Text style={styles.detailValue}>
                                {formatUGX(item.price)}
                            </Text>
                        </View>

                        <View style={styles.detailBox}>
                            <Text style={styles.detailLabel}>
                                Stock ({unit})
                            </Text>
                            <Text
                                style={[
                                    styles.detailValue,
                                    isLowStock && styles.lowStockValue,
                                ]}
                            >
                                {formatQuantity(stock)}
                            </Text>
                        </View>

                        <View style={styles.detailBox}>
                            <Text style={styles.detailLabel}>
                                Low stock ({unit})
                            </Text>
                            <Text style={styles.detailValue}>
                                {formatQuantity(lowStockThreshold)}
                            </Text>
                        </View>
                    </View>

                    {isLowStock && (
                        <View style={styles.warningBox}>
                            <Text style={styles.warningText}>
                                ⚠️ Low stock
                            </Text>
                        </View>
                    )}

                    <View style={styles.actionRow}>
                        <Pressable
                            style={styles.editButton}
                            onPress={() => openEditModal(item)}
                            disabled={isProcessing || savingEdit}
                        >
                            <Text style={styles.editButtonText}>
                                Edit
                            </Text>
                        </Pressable>

                        {item.isActive && (
                            <Pressable
                                style={styles.adjustButton}
                                onPress={() => openAdjustmentModal(item)}
                                disabled={isProcessing}
                            >
                                <Text style={styles.adjustButtonText}>
                                    Adjust
                                </Text>
                            </Pressable>
                        )}

                        {item.isActive ? (
                            <Pressable
                                style={styles.archiveButton}
                                onPress={() => confirmArchive(item)}
                                disabled={isProcessing}
                            >
                                {isArchiving ? (
                                    <ActivityIndicator size="small" />
                                ) : (
                                    <Text style={styles.archiveButtonText}>
                                        Archive
                                    </Text>
                                )}
                            </Pressable>
                        ) : (
                            <Pressable
                                style={styles.restoreButton}
                                onPress={() => confirmRestore(item)}
                                disabled={isProcessing}
                            >
                                {isArchiving ? (
                                    <ActivityIndicator size="small" />
                                ) : (
                                    <Text style={styles.restoreButtonText}>
                                        Restore
                                    </Text>
                                )}
                            </Pressable>
                        )}

                        <Pressable
                            style={styles.deleteButton}
                            onPress={() => confirmDelete(item)}
                            disabled={isProcessing || savingEdit}
                        >
                            {isDeleting ? (
                                <ActivityIndicator
                                    size="small"
                                    color="#ffffff"
                                />
                            ) : (
                                <Text style={styles.deleteButtonText}>
                                    Delete
                                </Text>
                            )}
                        </Pressable>
                    </View>
                </View>
            );
        },
        [
            confirmArchive,
            confirmDelete,
            confirmRestore,
            openAdjustmentModal,
            openEditModal,
            processingArchive,
            processingDelete,
            savingEdit,
        ],
    );

    // ---------------- ACCESS CONTROL ----------------

    if (isPlatformAdmin) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.centerMessage}>
                    <Text style={styles.centerIcon}>🏢</Text>
                    <Text style={styles.centerTitle}>
                        Business Inventory
                    </Text>
                    <Text style={styles.centerText}>
                        Platform administrators manage businesses from the
                        Platform Administration area.
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    if (!businessId) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.centerMessage}>
                    <Text style={styles.centerIcon}>🏢</Text>
                    <Text style={styles.centerTitle}>
                        No Business Selected
                    </Text>
                    <Text style={styles.centerText}>
                        Select an active business workspace before managing
                        inventory.
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    if (role !== "owner" && role !== "manager") {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.centerMessage}>
                    <Text style={styles.centerIcon}>🔒</Text>
                    <Text style={styles.centerTitle}>
                        Access Restricted
                    </Text>
                    <Text style={styles.centerText}>
                        Only business owners and managers can manage inventory
                        for {businessName}.
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.container}>
                <View style={styles.header}>
                    <View style={styles.headerTextContainer}>
                        <Text style={styles.title}>Inventory</Text>
                        <Text
                            style={styles.businessName}
                            numberOfLines={1}
                        >
                            {businessName}
                        </Text>
                    </View>

                    <Pressable
                        style={styles.refreshButton}
                        onPress={() => loadProducts(true)}
                        disabled={refreshing}
                    >
                        {refreshing ? (
                            <ActivityIndicator size="small" />
                        ) : (
                            <Text style={styles.refreshText}>↻</Text>
                        )}
                    </Pressable>
                </View>

                <View style={styles.summaryRow}>
                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryLabel}>Active</Text>
                        <Text style={styles.summaryValue}>
                            {activeProducts.length}
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryLabel}>Archived</Text>
                        <Text style={styles.summaryValue}>
                            {archivedProducts.length}
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryLabel}>Low stock</Text>
                        <Text
                            style={[
                                styles.summaryValue,
                                lowStockCount > 0 && styles.lowStockValue,
                            ]}
                        >
                            {lowStockCount}
                        </Text>
                    </View>
                </View>

                <View style={styles.filterRow}>
                    <Pressable
                        style={[
                            styles.filterButton,
                            filter === "active" && styles.selectedFilterButton,
                        ]}
                        onPress={() => setFilter("active")}
                    >
                        <Text
                            style={[
                                styles.filterText,
                                filter === "active" && styles.selectedFilterText,
                            ]}
                        >
                            Active
                        </Text>
                    </Pressable>

                    <Pressable
                        style={[
                            styles.filterButton,
                            filter === "archived" && styles.selectedFilterButton,
                        ]}
                        onPress={() => setFilter("archived")}
                    >
                        <Text
                            style={[
                                styles.filterText,
                                filter === "archived" && styles.selectedFilterText,
                            ]}
                        >
                            Archived
                        </Text>
                    </Pressable>
                </View>

                {loading ? (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator size="large" />
                        <Text style={styles.loadingText}>
                            Loading {businessName} inventory...
                        </Text>
                    </View>
                ) : visibleProducts.length === 0 ? (
                    <ScrollView
                        contentContainerStyle={styles.emptyContainer}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={() => loadProducts(true)}
                            />
                        }
                    >
                        <Text style={styles.emptyIcon}>
                            {filter === "active" ? "📦" : "🗃️"}
                        </Text>

                        <Text style={styles.emptyTitle}>
                            {filter === "active"
                                ? "No active products"
                                : "No archived products"}
                        </Text>

                        <Text style={styles.emptyText}>
                            Products saved to {businessName}'s inventory will
                            appear here.
                        </Text>
                    </ScrollView>
                ) : (
                    <FlatList
                        data={visibleProducts}
                        keyExtractor={(item) => item.id}
                        renderItem={renderProduct}
                        contentContainerStyle={styles.listContent}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={() => loadProducts(true)}
                            />
                        }
                        showsVerticalScrollIndicator={false}
                    />
                )}
            </View>

            {/* EDIT PRODUCT MODAL */}
            <Modal
                visible={editModalVisible}
                transparent
                animationType="slide"
                onRequestClose={closeEditModal}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.editModalContainer}>
                        <View style={styles.editModalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.modalTitle}>
                                    Edit Product
                                </Text>
                                <Text style={styles.editSubtitle}>
                                    Update product information
                                </Text>
                            </View>

                            <Pressable
                                onPress={closeEditModal}
                                disabled={savingEdit}
                                style={styles.closeButton}
                            >
                                <Text style={styles.closeButtonText}>×</Text>
                            </Pressable>
                        </View>

                        <ScrollView
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator={false}
                        >
                            <Text style={styles.modalLabel}>Product name *</Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.name}
                                onChangeText={(value) =>
                                    updateEditField("name", value)
                                }
                                placeholder="Product name"
                            />

                            <Text style={styles.modalLabel}>Variant</Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.variant}
                                onChangeText={(value) =>
                                    updateEditField("variant", value)
                                }
                                placeholder="e.g. White, 20 litres"
                            />

                            <Text style={styles.modalLabel}>Category *</Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.category}
                                onChangeText={(value) =>
                                    updateEditField("category", value)
                                }
                                placeholder="Product category"
                            />

                            <Text style={styles.modalLabel}>
                                Unit of measurement *
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.unit}
                                onChangeText={(value) =>
                                    updateEditField("unit", value)
                                }
                                placeholder="piece, kg, litre, box..."
                                autoCapitalize="none"
                            />

                            <Text style={styles.inputHint}>
                                Examples: piece, kg, g, tonne, litre, ml,
                                bottle, box, carton, packet, metre, roll.
                            </Text>

                            <Text style={styles.modalLabel}>
                                Selling price (UGX) *
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.price}
                                onChangeText={(value) =>
                                    updateEditField(
                                        "price",
                                        cleanDecimalInput(value),
                                    )
                                }
                                keyboardType="decimal-pad"
                                placeholder="Selling price"
                            />

                            <Text style={styles.modalLabel}>
                                Cost price (UGX) *
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.costPrice}
                                onChangeText={(value) =>
                                    updateEditField(
                                        "costPrice",
                                        cleanDecimalInput(value),
                                    )
                                }
                                keyboardType="decimal-pad"
                                placeholder="Cost price"
                            />

                            <Text style={styles.modalLabel}>
                                Stock quantity *
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.stock}
                                onChangeText={(value) =>
                                    updateEditField(
                                        "stock",
                                        isMeasurableUnit(editForm.unit)
                                            ? cleanDecimalInput(value)
                                            : cleanIntegerInput(value),
                                    )
                                }
                                keyboardType={
                                    isMeasurableUnit(editForm.unit)
                                        ? "decimal-pad"
                                        : "number-pad"
                                }
                                placeholder={`Stock in ${normalizeUnit(editForm.unit)}`}
                            />

                            <Text style={styles.modalLabel}>
                                Low-stock threshold *
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.lowStockThreshold}
                                onChangeText={(value) =>
                                    updateEditField(
                                        "lowStockThreshold",
                                        isMeasurableUnit(editForm.unit)
                                            ? cleanDecimalInput(value)
                                            : cleanIntegerInput(value),
                                    )
                                }
                                keyboardType={
                                    isMeasurableUnit(editForm.unit)
                                        ? "decimal-pad"
                                        : "number-pad"
                                }
                                placeholder="Low-stock warning level"
                            />

                            <Text style={styles.modalLabel}>SKU</Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.sku}
                                onChangeText={(value) =>
                                    updateEditField("sku", value)
                                }
                                placeholder="Optional SKU"
                                autoCapitalize="characters"
                            />

                            <Text style={styles.modalLabel}>Barcode</Text>
                            <TextInput
                                style={styles.input}
                                value={editForm.barcode}
                                onChangeText={(value) =>
                                    updateEditField("barcode", value)
                                }
                                placeholder="Optional barcode"
                            />

                            <View style={styles.modalActions}>
                                <Pressable
                                    style={styles.cancelButton}
                                    onPress={closeEditModal}
                                    disabled={savingEdit}
                                >
                                    <Text style={styles.cancelButtonText}>
                                        Cancel
                                    </Text>
                                </Pressable>

                                <Pressable
                                    style={styles.saveButton}
                                    onPress={saveProductChanges}
                                    disabled={savingEdit}
                                >
                                    {savingEdit ? (
                                        <ActivityIndicator
                                            size="small"
                                            color="#ffffff"
                                        />
                                    ) : (
                                        <Text style={styles.saveButtonText}>
                                            Save Changes
                                        </Text>
                                    )}
                                </Pressable>
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* STOCK ADJUSTMENT MODAL */}
            <Modal
                visible={adjustmentModalVisible}
                transparent
                animationType="slide"
                onRequestClose={closeAdjustmentModal}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContainer}>
                        <Text style={styles.modalTitle}>
                            Adjust Stock
                        </Text>

                        {selectedProduct && (
                            <>
                                <Text style={styles.modalProductName}>
                                    {selectedProduct.name}
                                </Text>

                                <Text style={styles.currentStockText}>
                                    Current stock:{" "}
                                    {formatQuantity(selectedProduct.stock)}{" "}
                                    {normalizeUnit(selectedProduct.unit)}
                                </Text>
                            </>
                        )}

                        <Text style={styles.modalLabel}>
                            Adjustment type
                        </Text>

                        <View style={styles.directionRow}>
                            <Pressable
                                style={[
                                    styles.directionButton,
                                    adjustment.direction === "add" &&
                                    styles.selectedAddButton,
                                ]}
                                onPress={() =>
                                    setAdjustment((current) => ({
                                        ...current,
                                        direction: "add",
                                    }))
                                }
                            >
                                <Text
                                    style={[
                                        styles.directionText,
                                        adjustment.direction === "add" &&
                                        styles.selectedDirectionText,
                                    ]}
                                >
                                    + Add Stock
                                </Text>
                            </Pressable>

                            <Pressable
                                style={[
                                    styles.directionButton,
                                    adjustment.direction === "remove" &&
                                    styles.selectedRemoveButton,
                                ]}
                                onPress={() =>
                                    setAdjustment((current) => ({
                                        ...current,
                                        direction: "remove",
                                    }))
                                }
                            >
                                <Text
                                    style={[
                                        styles.directionText,
                                        adjustment.direction === "remove" &&
                                        styles.selectedDirectionText,
                                    ]}
                                >
                                    − Remove Stock
                                </Text>
                            </Pressable>
                        </View>

                        <Text style={styles.modalLabel}>
                            Quantity ({normalizeUnit(selectedProduct?.unit)})
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={adjustment.quantity}
                            onChangeText={updateQuantityInput}
                            placeholder={
                                isMeasurableUnit(selectedProduct?.unit)
                                    ? "e.g. 2.5 or 0.750"
                                    : "Enter whole quantity"
                            }
                            keyboardType={
                                isMeasurableUnit(selectedProduct?.unit)
                                    ? "decimal-pad"
                                    : "number-pad"
                            }
                        />

                        {isMeasurableUnit(selectedProduct?.unit) && (
                            <Text style={styles.inputHint}>
                                Decimal quantities are allowed, up to 3
                                decimal places.
                            </Text>
                        )}

                        <Text style={styles.modalLabel}>Reason</Text>

                        <TextInput
                            style={[styles.input, styles.reasonInput]}
                            value={adjustment.reason}
                            onChangeText={(value) =>
                                setAdjustment((current) => ({
                                    ...current,
                                    reason: value,
                                }))
                            }
                            placeholder="Why is stock changing?"
                            multiline
                            textAlignVertical="top"
                        />

                        <View style={styles.modalActions}>
                            <Pressable
                                style={styles.cancelButton}
                                onPress={closeAdjustmentModal}
                                disabled={savingAdjustment}
                            >
                                <Text style={styles.cancelButtonText}>
                                    Cancel
                                </Text>
                            </Pressable>

                            <Pressable
                                style={styles.saveButton}
                                onPress={confirmAdjustment}
                                disabled={savingAdjustment}
                            >
                                {savingAdjustment ? (
                                    <ActivityIndicator
                                        size="small"
                                        color="#ffffff"
                                    />
                                ) : (
                                    <Text style={styles.saveButtonText}>
                                        Update Stock
                                    </Text>
                                )}
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: "#f6f7f9",
    },
    container: {
        flex: 1,
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: 12,
    },
    headerTextContainer: {
        flex: 1,
        marginRight: 12,
    },
    title: {
        fontSize: 28,
        fontWeight: "800",
        color: "#111827",
    },
    businessName: {
        marginTop: 3,
        fontSize: 14,
        fontWeight: "600",
        color: "#6b7280",
    },
    refreshButton: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#ffffff",
        borderWidth: 1,
        borderColor: "#e5e7eb",
    },
    refreshText: {
        fontSize: 25,
        color: "#111827",
    },
    summaryRow: {
        flexDirection: "row",
        paddingHorizontal: 14,
        gap: 10,
        marginBottom: 12,
    },
    summaryCard: {
        flex: 1,
        backgroundColor: "#ffffff",
        borderRadius: 14,
        padding: 12,
        borderWidth: 1,
        borderColor: "#e5e7eb",
    },
    summaryLabel: {
        fontSize: 12,
        color: "#6b7280",
        fontWeight: "600",
    },
    summaryValue: {
        marginTop: 4,
        fontSize: 22,
        fontWeight: "800",
        color: "#111827",
    },
    lowStockValue: {
        color: "#dc2626",
    },
    filterRow: {
        flexDirection: "row",
        paddingHorizontal: 14,
        marginBottom: 12,
        gap: 8,
    },
    filterButton: {
        paddingHorizontal: 18,
        paddingVertical: 9,
        borderRadius: 20,
        backgroundColor: "#e5e7eb",
    },
    selectedFilterButton: {
        backgroundColor: "#111827",
    },
    filterText: {
        fontSize: 13,
        fontWeight: "700",
        color: "#4b5563",
    },
    selectedFilterText: {
        color: "#ffffff",
    },
    listContent: {
        paddingHorizontal: 14,
        paddingBottom: 30,
    },
    productCard: {
        backgroundColor: "#ffffff",
        borderRadius: 16,
        padding: 15,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: "#e5e7eb",
    },
    productTopRow: {
        flexDirection: "row",
        alignItems: "flex-start",
    },
    productIcon: {
        width: 48,
        height: 48,
        borderRadius: 14,
        backgroundColor: "#f3f4f6",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },
    productIconText: {
        fontSize: 23,
    },
    productMain: {
        flex: 1,
        paddingRight: 8,
    },
    productName: {
        fontSize: 17,
        fontWeight: "800",
        color: "#111827",
    },
    productVariant: {
        marginTop: 3,
        fontSize: 13,
        color: "#4b5563",
    },
    productCategory: {
        marginTop: 3,
        fontSize: 12,
        color: "#9ca3af",
    },
    statusBadge: {
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 12,
        backgroundColor: "#f3f4f6",
    },
    statusText: {
        fontSize: 11,
        fontWeight: "800",
    },
    activeStatusText: {
        color: "#15803d",
    },
    archivedStatusText: {
        color: "#6b7280",
    },
    detailsRow: {
        flexDirection: "row",
        marginTop: 15,
        gap: 8,
    },
    detailBox: {
        flex: 1,
        backgroundColor: "#f9fafb",
        borderRadius: 10,
        padding: 9,
    },
    detailLabel: {
        fontSize: 10,
        color: "#6b7280",
        fontWeight: "600",
    },
    detailValue: {
        marginTop: 3,
        fontSize: 13,
        fontWeight: "800",
        color: "#111827",
    },
    warningBox: {
        marginTop: 10,
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: 9,
        backgroundColor: "#fef2f2",
    },
    warningText: {
        color: "#dc2626",
        fontSize: 12,
        fontWeight: "700",
    },
    actionRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        marginTop: 13,
        gap: 7,
    },
    editButton: {
        flexGrow: 1,
        flexBasis: "20%",
        minWidth: 65,
        minHeight: 42,
        borderRadius: 10,
        backgroundColor: "#eff6ff",
        borderWidth: 1,
        borderColor: "#bfdbfe",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 7,
    },
    editButtonText: {
        color: "#1d4ed8",
        fontSize: 12,
        fontWeight: "800",
    },
    adjustButton: {
        flexGrow: 1,
        flexBasis: "20%",
        minWidth: 65,
        minHeight: 42,
        borderRadius: 10,
        backgroundColor: "#111827",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 7,
    },
    adjustButtonText: {
        color: "#ffffff",
        fontSize: 12,
        fontWeight: "800",
    },
    archiveButton: {
        flexGrow: 1,
        flexBasis: "20%",
        minWidth: 65,
        minHeight: 42,
        borderRadius: 10,
        backgroundColor: "#fef2f2",
        borderWidth: 1,
        borderColor: "#fecaca",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 7,
    },
    archiveButtonText: {
        color: "#dc2626",
        fontSize: 12,
        fontWeight: "800",
    },
    restoreButton: {
        flexGrow: 1,
        flexBasis: "20%",
        minWidth: 65,
        minHeight: 42,
        borderRadius: 10,
        backgroundColor: "#f0fdf4",
        borderWidth: 1,
        borderColor: "#bbf7d0",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 7,
    },
    restoreButtonText: {
        color: "#15803d",
        fontSize: 12,
        fontWeight: "800",
    },
    deleteButton: {
        flexGrow: 1,
        flexBasis: "20%",
        minWidth: 65,
        minHeight: 42,
        borderRadius: 10,
        backgroundColor: "#dc2626",
        borderWidth: 1,
        borderColor: "#b91c1c",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 7,
    },
    deleteButtonText: {
        color: "#ffffff",
        fontSize: 12,
        fontWeight: "800",
    },
    loadingContainer: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingBottom: 80,
    },
    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: "#6b7280",
    },
    emptyContainer: {
        flexGrow: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 35,
        paddingBottom: 80,
    },
    emptyIcon: {
        fontSize: 46,
        marginBottom: 12,
    },
    emptyTitle: {
        fontSize: 19,
        fontWeight: "800",
        color: "#111827",
        textAlign: "center",
    },
    emptyText: {
        marginTop: 7,
        fontSize: 14,
        lineHeight: 21,
        color: "#6b7280",
        textAlign: "center",
    },
    centerMessage: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 35,
    },
    centerIcon: {
        fontSize: 48,
        marginBottom: 15,
    },
    centerTitle: {
        fontSize: 21,
        fontWeight: "800",
        color: "#111827",
        textAlign: "center",
    },
    centerText: {
        marginTop: 9,
        fontSize: 14,
        lineHeight: 21,
        color: "#6b7280",
        textAlign: "center",
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.45)",
        justifyContent: "flex-end",
    },
    modalContainer: {
        backgroundColor: "#ffffff",
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 22,
        paddingBottom: 30,
    },
    editModalContainer: {
        backgroundColor: "#ffffff",
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 22,
        paddingBottom: 30,
        maxHeight: "92%",
    },
    editModalHeader: {
        flexDirection: "row",
        alignItems: "center",
        marginBottom: 10,
    },
    editSubtitle: {
        marginTop: 4,
        color: "#6b7280",
        fontSize: 12,
    },
    closeButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#f3f4f6",
    },
    closeButtonText: {
        fontSize: 27,
        color: "#374151",
        lineHeight: 30,
    },
    modalTitle: {
        fontSize: 23,
        fontWeight: "800",
        color: "#111827",
    },
    modalProductName: {
        marginTop: 4,
        fontSize: 14,
        color: "#6b7280",
    },
    currentStockText: {
        marginTop: 6,
        fontSize: 13,
        fontWeight: "700",
        color: "#374151",
    },
    modalLabel: {
        marginTop: 16,
        marginBottom: 7,
        fontSize: 13,
        fontWeight: "700",
        color: "#374151",
    },
    directionRow: {
        flexDirection: "row",
        gap: 8,
    },
    directionButton: {
        flex: 1,
        minHeight: 44,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#d1d5db",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#ffffff",
    },
    selectedAddButton: {
        backgroundColor: "#111827",
        borderColor: "#111827",
    },
    selectedRemoveButton: {
        backgroundColor: "#dc2626",
        borderColor: "#dc2626",
    },
    directionText: {
        fontSize: 12,
        fontWeight: "800",
        color: "#374151",
    },
    selectedDirectionText: {
        color: "#ffffff",
    },
    input: {
        minHeight: 45,
        borderWidth: 1,
        borderColor: "#d1d5db",
        borderRadius: 10,
        paddingHorizontal: 12,
        fontSize: 14,
        color: "#111827",
        backgroundColor: "#ffffff",
    },
    inputHint: {
        marginTop: 6,
        fontSize: 11,
        lineHeight: 16,
        color: "#6b7280",
    },
    reasonInput: {
        minHeight: 85,
        paddingTop: 12,
    },
    modalActions: {
        flexDirection: "row",
        gap: 10,
        marginTop: 22,
        marginBottom: 8,
    },
    cancelButton: {
        flex: 1,
        minHeight: 46,
        borderRadius: 10,
        backgroundColor: "#f3f4f6",
        alignItems: "center",
        justifyContent: "center",
    },
    cancelButtonText: {
        fontSize: 13,
        fontWeight: "800",
        color: "#374151",
    },
    saveButton: {
        flex: 1,
        minHeight: 46,
        borderRadius: 10,
        backgroundColor: "#111827",
        alignItems: "center",
        justifyContent: "center",
    },
    saveButtonText: {
        fontSize: 13,
        fontWeight: "800",
        color: "#ffffff",
    },
});
