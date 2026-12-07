
import { useCallback, useMemo, useState } from "react";
import {
    View,
    Text,
    FlatList,
    TouchableOpacity,
    StatusBar,
    Alert,
    ActivityIndicator,
    RefreshControl,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { ProductCard } from "../../components/ProductCard";
import { CategoryTabs } from "../../components/CategoryTabs";
import { SearchBar } from "../../components/SearchBar";
import { useCartStore, formatUGX } from "../../store/useCartStore";
import {
    getProducts,
    getProductCategories,
    type ProductCategory,
} from "../../lib/productsService";
import { useBusinessAuth } from "../../lib/AuthContext";
import type { Category, Product } from "../../types";

const GENERIC_PRODUCT_IMAGE = require("../../assets/Ai.png");

function toProduct(
    product: Awaited<ReturnType<typeof getProducts>>[number],
): Product {
    return {
        id: product.id,
        name: product.name,
        variant: product.variant ?? "",
        unit: product.unit ?? "piece",
        category: product.category,
        price: product.price,
        costPrice: product.costPrice,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold,
        sku: product.sku ?? undefined,
        barcode: product.barcode ?? undefined,
        image: GENERIC_PRODUCT_IMAGE,
    };
}

function toCategoryTabs(
    businessCategories: ProductCategory[],
    inventoryProducts: Product[],
): Category[] {
    const categoryNames = new Map<string, Category>();

    for (const category of businessCategories) {
        const cleanName = category.name.trim();
        if (!cleanName) continue;

        categoryNames.set(cleanName.toLowerCase(), {
            id: cleanName,
            name: cleanName,
            icon: category.icon || "pricetag",
        });
    }

    // Keep legacy product categories visible.
    for (const product of inventoryProducts) {
        const cleanName = product.category.trim();
        if (!cleanName) continue;

        const key = cleanName.toLowerCase();

        if (!categoryNames.has(key)) {
            categoryNames.set(key, {
                id: cleanName,
                name: cleanName,
                icon: "pricetag",
            });
        }
    }

    return [
        { id: "all", name: "All", icon: "grid-outline" },
        ...Array.from(categoryNames.values()).sort((a, b) =>
            a.name.localeCompare(b.name),
        ),
    ];
}

function formatQuantity(value: number): string {
    return Number(value.toFixed(3)).toString();
}

export default function HomeScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const cartBottomOffset = insets.bottom + 67;

    const { business, role, isPlatformAdmin } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Business";

    const canManageInventory =
        role === "owner" || role === "manager";

    const products = useCartStore((state) => state.products);
    const setProducts = useCartStore((state) => state.setProducts);
    const addToCart = useCartStore((state) => state.addToCart);
    const cartItems = useCartStore((state) => state.items);

    const [businessCategories, setBusinessCategories] =
        useState<ProductCategory[]>([]);

    const [selectedCategory, setSelectedCategory] =
        useState("all");

    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [categoryLoadError, setCategoryLoadError] =
        useState("");

    // Number of distinct products in the cart, not total quantity.
    // For example, 1.5 kg is one cart line.
    const cartProductCount = cartItems.length;

    const total = cartItems.reduce(
        (sum, item) =>
            sum + item.product.price * item.quantity,
        0,
    );

    const totalQuantity = cartItems.reduce(
        (sum, item) => sum + item.quantity,
        0,
    );

    const loadInventory = useCallback(
        async (showLoader = true) => {
            if (isPlatformAdmin) {
                setProducts([]);
                setBusinessCategories([]);
                setLoading(false);
                setRefreshing(false);
                return;
            }

            if (!businessId) {
                setProducts([]);
                setBusinessCategories([]);
                setLoadError(
                    "No business is currently selected.",
                );
                setLoading(false);
                setRefreshing(false);
                return;
            }

            if (showLoader) setLoading(true);

            setLoadError("");
            setCategoryLoadError("");

            try {
                const cloudProducts = await getProducts(businessId);

                const mappedProducts = cloudProducts.map(toProduct);

                setProducts(mappedProducts);

                // Category loading failure should not prevent checkout.
                try {
                    const loadedCategories =
                        await getProductCategories(businessId);

                    setBusinessCategories(loadedCategories);
                } catch (categoryError) {
                    console.error(
                        "Load POS categories error:",
                        categoryError,
                    );

                    setBusinessCategories([]);

                    setCategoryLoadError(
                        categoryError instanceof Error
                            ? categoryError.message
                            : "Could not load this business's categories.",
                    );
                }
            } catch (error) {
                console.error(
                    "Load POS inventory error:",
                    error,
                );

                setLoadError(
                    error instanceof Error
                        ? error.message
                        : "Unable to load products from the cloud.",
                );
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [businessId, isPlatformAdmin, setProducts],
    );

    useFocusEffect(
        useCallback(() => {
            void loadInventory();
        }, [loadInventory]),
    );

    const categories = useMemo(
        () => toCategoryTabs(businessCategories, products),
        [businessCategories, products],
    );

    const activeCategory = categories.some(
        (category) => category.id === selectedCategory,
    )
        ? selectedCategory
        : "all";

    const filtered = useMemo(() => {
        const searchText = search.trim().toLowerCase();

        return products.filter((product) => {
            const matchCategory =
                activeCategory === "all" ||
                product.category.toLowerCase() ===
                activeCategory.toLowerCase();

            const matchSearch =
                product.name.toLowerCase().includes(searchText) ||
                product.variant.toLowerCase().includes(searchText) ||
                product.category.toLowerCase().includes(searchText) ||
                (product.sku?.toLowerCase().includes(searchText) ??
                    false) ||
                (product.barcode?.toLowerCase().includes(searchText) ??
                    false);

            return matchCategory && matchSearch;
        });
    }, [products, activeCategory, search]);

    const handleAdd = useCallback(
        (product: Product) => {
            const variantText = product.variant
                ? ` (${product.variant})`
                : "";

            const unit = product.unit?.trim() || "piece";

            if (product.stock <= 0) {
                Alert.alert(
                    "Out of stock",
                    `${product.name}${variantText} is currently unavailable.`,
                );
                return;
            }

            const existingItem = cartItems.find(
                (item) => item.product.id === product.id,
            );

            const currentQuantity =
                existingItem?.quantity ?? 0;

            // Each tap adds one unit. Decimal quantities can be
            // adjusted later from the cart screen for measurable units.
            const nextQuantity = currentQuantity + 1;

            if (nextQuantity > product.stock) {
                Alert.alert(
                    "Stock limit reached",
                    `Only ${formatQuantity(product.stock)} ${unit} of ${product.name}${variantText} are available.`,
                );
                return;
            }

            addToCart(product);
        },
        [addToCart, cartItems],
    );

    const refreshInventory = useCallback(() => {
        setRefreshing(true);
        void loadInventory(false);
    }, [loadInventory]);

    if (isPlatformAdmin) {
        return (
            <SafeAreaView
                className="flex-1 bg-gray-50"
                edges={["top", "left", "right"]}
            >
                <StatusBar barStyle="dark-content" />

                <View className="flex-1 items-center justify-center px-6">
                    <Ionicons
                        name="shield-checkmark-outline"
                        size={52}
                        color="#2563EB"
                    />

                    <Text className="mt-4 text-center text-xl font-bold text-gray-900">
                        Platform Administration
                    </Text>

                    <Text className="mt-2 text-center text-sm text-gray-500">
                        Platform administrators manage businesses from the platform administration area.
                    </Text>

                    <TouchableOpacity
                        onPress={() =>
                            router.replace("/platform-admin")
                        }
                        activeOpacity={0.85}
                        className="mt-6 rounded-xl bg-blue-600 px-6 py-3"
                    >
                        <Text className="font-bold text-white">
                            Go to Platform Administration
                        </Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    if (!businessId) {
        return (
            <SafeAreaView
                className="flex-1 bg-gray-50"
                edges={["top", "left", "right"]}
            >
                <StatusBar barStyle="dark-content" />

                <View className="flex-1 items-center justify-center px-6">
                    <Ionicons
                        name="business-outline"
                        size={52}
                        color="#9CA3AF"
                    />

                    <Text className="mt-4 text-center text-xl font-bold text-gray-900">
                        No Business Selected
                    </Text>

                    <Text className="mt-2 text-center text-sm text-gray-500">
                        Your account is not currently connected to an active business.
                    </Text>

                    <TouchableOpacity
                        onPress={() => void loadInventory()}
                        activeOpacity={0.85}
                        className="mt-6 rounded-xl bg-blue-600 px-6 py-3"
                    >
                        <Text className="font-bold text-white">
                            Try Again
                        </Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView
            className="flex-1 bg-gray-50"
            edges={["top", "left", "right"]}
        >
            <StatusBar barStyle="dark-content" />

            <View className="flex-row items-center justify-between px-4 pb-3 pt-3">
                <View className="flex-1 pr-3">
                    <Text
                        className="text-2xl font-bold text-gray-900"
                        numberOfLines={1}
                    >
                        {businessName}
                    </Text>

                    <Text className="mt-1 text-sm text-gray-500">
                        Welcome back,{" "}
                        {role === "owner"
                            ? "Owner"
                            : role === "manager"
                                ? "Manager"
                                : "Cashier"}
                    </Text>
                </View>

                <TouchableOpacity
                    accessibilityLabel="Cashier profile"
                    activeOpacity={0.8}
                    className="h-11 w-11 items-center justify-center rounded-full border border-gray-100 bg-white shadow-sm"
                >
                    <Ionicons
                        name="person-outline"
                        size={22}
                        color="#374151"
                    />
                </TouchableOpacity>
            </View>

            <SearchBar
                value={search}
                onChangeText={setSearch}
            />

            {canManageInventory ? (
                <TouchableOpacity
                    style={{
                        backgroundColor: "#2563EB",
                        padding: 14,
                        borderRadius: 12,
                        marginHorizontal: 16,
                        marginVertical: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                    }}
                    onPress={() => router.push("/add-product")}
                    activeOpacity={0.85}
                >
                    <Ionicons
                        name="add-circle-outline"
                        size={22}
                        color="#FFFFFF"
                    />

                    <Text
                        style={{
                            color: "#FFFFFF",
                            fontWeight: "800",
                            fontSize: 15,
                        }}
                    >
                        Add New Product
                    </Text>
                </TouchableOpacity>
            ) : null}

            <CategoryTabs
                categories={categories}
                selected={activeCategory}
                onSelect={setSelectedCategory}
            />

            {categoryLoadError && !loading ? (
                <View className="mx-4 mb-2 rounded-lg bg-amber-50 px-3 py-2">
                    <Text className="text-xs text-amber-800">
                        Category list could not be loaded. Showing categories already used by your products.
                    </Text>
                </View>
            ) : null}

            {loading ? (
                <View className="flex-1 items-center justify-center px-6">
                    <ActivityIndicator
                        size="large"
                        color="#2563EB"
                    />

                    <Text className="mt-3 text-sm text-gray-500">
                        Loading {businessName} inventory...
                    </Text>
                </View>
            ) : loadError ? (
                <View className="flex-1 items-center justify-center px-6">
                    <Ionicons
                        name="cloud-offline-outline"
                        size={44}
                        color="#DC2626"
                    />

                    <Text className="mt-3 text-center text-lg font-bold text-gray-800">
                        Could not load inventory
                    </Text>

                    <Text className="mt-2 text-center text-sm text-gray-500">
                        {loadError}
                    </Text>

                    <TouchableOpacity
                        onPress={() => void loadInventory()}
                        className="mt-5 rounded-xl bg-blue-600 px-5 py-3"
                    >
                        <Text className="font-bold text-white">
                            Try Again
                        </Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <FlatList
                    data={filtered}
                    numColumns={2}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item }) => (
                        <ProductCard
                            product={item}
                            onPress={handleAdd}
                        />
                    )}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={refreshInventory}
                            tintColor="#2563EB"
                        />
                    }
                    contentContainerStyle={{
                        paddingHorizontal: 10,
                        paddingTop: 6,
                        paddingBottom:
                            cartProductCount > 0
                                ? 180 + insets.bottom
                                : 100 + insets.bottom,
                        flexGrow: 1,
                    }}
                    columnWrapperStyle={
                        filtered.length > 0
                            ? {
                                justifyContent: "space-between",
                            }
                            : undefined
                    }
                    showsVerticalScrollIndicator={false}
                    ListEmptyComponent={
                        <View className="items-center px-6 py-16">
                            <Ionicons
                                name={
                                    products.length === 0
                                        ? "cube-outline"
                                        : "search-outline"
                                }
                                size={42}
                                color="#9CA3AF"
                            />

                            <Text className="mt-3 text-lg font-bold text-gray-700">
                                {products.length === 0
                                    ? "No products in cloud inventory"
                                    : "No products found"}
                            </Text>

                            <Text className="mt-1 text-center text-sm text-gray-500">
                                {products.length === 0
                                    ? "Add a product to start selling. Your cloud inventory is currently empty."
                                    : "Try another product name, description, SKU, barcode, or category."}
                            </Text>
                        </View>
                    }
                />
            )}

            {cartProductCount > 0 ? (
                <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`View cart with ${cartProductCount} products, total quantity ${formatQuantity(totalQuantity)}, total ${formatUGX(total)}`}
                    onPress={() => router.push("/cart")}
                    activeOpacity={0.9}
                    className="absolute left-4 right-4 flex-row items-center justify-between rounded-2xl bg-orange-500 px-5 py-4"
                    style={{
                        bottom: cartBottomOffset,
                        shadowColor: "#000000",
                        shadowOffset: {
                            width: 0,
                            height: 6,
                        },
                        shadowOpacity: 0.2,
                        shadowRadius: 10,
                        elevation: 8,
                    }}
                >
                    <View className="flex-row items-center">
                        <View className="h-9 w-9 items-center justify-center rounded-full bg-white/25">
                            <Ionicons
                                name="cart-outline"
                                size={20}
                                color="#FFFFFF"
                            />

                            <View className="absolute -right-1 -top-1 min-w-4 items-center justify-center rounded-full bg-white px-1">
                                <Text className="text-xs font-bold text-orange-600">
                                    {cartProductCount}
                                </Text>
                            </View>
                        </View>

                        <View className="ml-3">
                            <Text className="font-bold text-white">
                                View Cart
                            </Text>

                            <Text className="text-xs text-white/90">
                                {cartProductCount}{" "}
                                {cartProductCount === 1
                                    ? "product"
                                    : "products"}
                            </Text>
                        </View>
                    </View>

                    <View className="flex-row items-center">
                        <Text className="mr-2 text-base font-extrabold text-white">
                            {formatUGX(total)}
                        </Text>

                        <Ionicons
                            name="arrow-forward-circle"
                            size={25}
                            color="#FFFFFF"
                        />
                    </View>
                </TouchableOpacity>
            ) : null}
        </SafeAreaView>
    );
}
