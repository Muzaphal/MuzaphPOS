
import { supabase } from "./supabase";

export type CloudProduct = {
    id: string;
    name: string;
    variant: string;
    category: string;
    unit: string;
    price: number;
    costPrice: number;
    stock: number;
    lowStockThreshold: number;
    sku?: string | null;
    barcode?: string | null;
    imageKey?: string | null;
    isActive: boolean;
};

export type ProductCategory = {
    id: string;
    businessId: string;
    name: string;
    icon: string;
    isActive: boolean;
};

type DatabaseProduct = {
    id: string;
    name: string;
    variant: string | null;
    category: string;
    unit: string | null;
    price: number | string;
    cost_price: number | string;
    stock: number | string;
    low_stock_threshold: number | string;
    sku: string | null;
    barcode: string | null;
    image_key: string | null;
    is_active: boolean;
};

type DatabaseCategory = {
    id: string;
    business_id: string;
    name: string;
    icon: string;
    is_active: boolean;
};

export type NewCloudProduct = {
    id: string;
    name: string;
    variant?: string;
    category: string;
    unit?: string;
    price: number;
    costPrice: number;
    stock: number;
    lowStockThreshold: number;
    sku?: string;
    barcode?: string;
    imageKey?: string;
};

export type UpdateCloudProduct =
    Partial<Omit<NewCloudProduct, "id">>;

const PRODUCT_COLUMNS =
    "id, name, variant, category, unit, price, cost_price, stock, low_stock_threshold, sku, barcode, image_key, is_active";

const MAX_QUANTITY = 1_000_000;
const MAX_DECIMAL_PLACES = 3;

const MEASURABLE_UNITS = new Set([
    "kg",
    "g",
    "tonne",
    "litre",
    "ml",
    "metre",
    "cm",
]);

function normalizeUnit(unit?: string | null): string {
    return (unit || "piece").trim().toLowerCase();
}

function validateStockValue(
    value: number,
    unit: string,
    label: string,
): void {
    if (
        !Number.isFinite(value) ||
        value < 0 ||
        value > MAX_QUANTITY
    ) {
        throw new Error(
            `${label} must be between 0 and ${MAX_QUANTITY}.`,
        );
    }

    if (MEASURABLE_UNITS.has(normalizeUnit(unit))) {
        const scaled = value * 1000;

        if (
            Math.abs(scaled - Math.round(scaled)) > 0.000001
        ) {
            throw new Error(
                `${label} can have a maximum of ${MAX_DECIMAL_PLACES} decimal places.`,
            );
        }
    } else if (!Number.isInteger(value)) {
        throw new Error(
            `${label} must be a whole number for ${unit || "this unit"}.`,
        );
    }
}

/**
 * Verify that the signed-in user has active access
 * to the selected business.
 */
async function verifyBusinessAccess(
    businessId: string,
): Promise<string> {
    const normalizedBusinessId = String(businessId ?? "").trim();

    if (!normalizedBusinessId) {
        throw new Error(
            "No business workspace is currently selected.",
        );
    }

    const {
        data: userResult,
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !userResult.user) {
        throw new Error(
            "Please sign in before accessing inventory.",
        );
    }

    const { data: membership, error: membershipError } =
        await supabase
            .from("business_users")
            .select("business_id, role, status")
            .eq("business_id", normalizedBusinessId)
            .eq("user_id", userResult.user.id)
            .eq("status", "active")
            .maybeSingle();

    if (membershipError) {
        throw new Error(
            `Could not verify your business membership: ${membershipError.message}`,
        );
    }

    if (!membership) {
        throw new Error(
            "You do not have active access to this business.",
        );
    }

    const { data: business, error: businessError } =
        await supabase
            .from("businesses")
            .select("id, name, slug, status")
            .eq("id", normalizedBusinessId)
            .maybeSingle();

    if (businessError) {
        throw new Error(
            `Could not verify the business: ${businessError.message}`,
        );
    }

    if (!business) {
        throw new Error(
            "The selected business could not be found.",
        );
    }

    if (business.status !== "active") {
        throw new Error(
            "This business is currently inactive.",
        );
    }

    return normalizedBusinessId;
}

function mapProduct(product: DatabaseProduct): CloudProduct {
    return {
        id: product.id,
        name: product.name,
        variant: product.variant ?? "",
        category: product.category,
        unit: product.unit || "piece",
        price: Number(product.price),
        costPrice: Number(product.cost_price),
        stock: Number(product.stock),
        lowStockThreshold: Number(product.low_stock_threshold),
        sku: product.sku,
        barcode: product.barcode,
        imageKey: product.image_key,
        isActive: product.is_active,
    };
}

function mapCategory(
    category: DatabaseCategory,
): ProductCategory {
    return {
        id: category.id,
        businessId: category.business_id,
        name: category.name,
        icon: category.icon,
        isActive: category.is_active,
    };
}

function validateProduct(
    product: {
        name?: string;
        variant?: string;
        category?: string;
        unit?: string;
        price?: number;
        costPrice?: number;
        stock?: number;
        lowStockThreshold?: number;
    },
    unitForStock = product.unit || "piece",
): void {
    if (
        product.name !== undefined &&
        !product.name.trim()
    ) {
        throw new Error("Product name is required.");
    }

    if (
        product.variant !== undefined &&
        product.variant.length > 0 &&
        !product.variant.trim()
    ) {
        throw new Error(
            "Enter a valid product variant or leave it blank.",
        );
    }

    if (
        product.category !== undefined &&
        !product.category.trim()
    ) {
        throw new Error("Product category is required.");
    }

    if (
        product.unit !== undefined &&
        !product.unit.trim()
    ) {
        throw new Error("Select a stock unit.");
    }

    if (
        product.price !== undefined &&
        (
            !Number.isFinite(product.price) ||
            product.price <= 0
        )
    ) {
        throw new Error(
            "Selling price must be greater than zero.",
        );
    }

    if (
        product.costPrice !== undefined &&
        (
            !Number.isFinite(product.costPrice) ||
            product.costPrice < 0
        )
    ) {
        throw new Error(
            "Cost price cannot be negative.",
        );
    }

    if (product.stock !== undefined) {
        validateStockValue(
            product.stock,
            unitForStock,
            "Stock",
        );
    }

    if (product.lowStockThreshold !== undefined) {
        validateStockValue(
            product.lowStockThreshold,
            unitForStock,
            "Low-stock threshold",
        );
    }
}

function normalizeError(message: string): Error {
    if (
        /product_categories_business_name_unique/i.test(message)
    ) {
        return new Error(
            "That category already exists in this business.",
        );
    }

    if (
        /products_business_name_category_variant_key|products_name_category_variant_key|duplicatekey|unique constraint/i.test(
            message,
        )
    ) {
        return new Error(
            "A product with the same name, category and variant already exists in this business.",
        );
    }

    if (
        /row-level security|permission denied|not allowed|unauthorized/i.test(
            message,
        )
    ) {
        return new Error(
            "Your account does not have permission to perform this inventory action.",
        );
    }

    return new Error(message);
}

/** Get active categories belonging only to the selected business. */
export async function getProductCategories(
    businessId: string,
): Promise<ProductCategory[]> {
    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase
        .from("product_categories")
        .select("id, business_id, name, icon, is_active")
        .eq("business_id", activeBusinessId)
        .eq("is_active", true)
        .order("name", { ascending: true });

    if (error) {
        throw new Error(
            `Could not load product categories: ${error.message}`,
        );
    }

    return ((data ?? []) as DatabaseCategory[]).map(mapCategory);
}

/** Add a category to the selected business. */
export async function createProductCategory(
    businessId: string,
    name: string,
): Promise<ProductCategory> {
    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) {
        throw new Error("Enter a category name.");
    }

    if (cleanName.length > 60) {
        throw new Error(
            "Category names must be 60 characters or fewer.",
        );
    }

    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase
        .from("product_categories")
        .insert({
            business_id: activeBusinessId,
            name: cleanName,
            icon: "pricetag",
            is_active: true,
        })
        .select("id, business_id, name, icon, is_active")
        .single();

    if (error) {
        throw normalizeError(error.message);
    }

    return mapCategory(data as DatabaseCategory);
}

/** Active products used by checkout. */
export async function getProducts(
    businessId: string,
): Promise<CloudProduct[]> {
    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("business_id", activeBusinessId)
        .eq("is_active", true)
        .order("name", { ascending: true });

    if (error) {
        throw new Error(
            `Could not load products: ${error.message}`,
        );
    }

    return ((data ?? []) as DatabaseProduct[]).map(mapProduct);
}

/** Active and archived products for inventory management. */
export async function getAllProducts(
    businessId: string,
): Promise<CloudProduct[]> {
    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("business_id", activeBusinessId)
        .order("name", { ascending: true });

    if (error) {
        throw new Error(
            `Could not load inventory: ${error.message}`,
        );
    }

    return ((data ?? []) as DatabaseProduct[]).map(mapProduct);
}

/** Create a product inside the selected business. */
export async function createProduct(
    businessId: string,
    product: NewCloudProduct,
): Promise<void> {
    const unit = product.unit?.trim() || "piece";

    validateProduct(product, unit);

    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { error } = await supabase
        .from("products")
        .insert({
            id: product.id.trim(),
            business_id: activeBusinessId,
            name: product.name.trim(),
            variant: product.variant?.trim() || "",
            category: product.category.trim(),
            unit,
            price: product.price,
            cost_price: product.costPrice,
            stock: product.stock,
            low_stock_threshold: product.lowStockThreshold,
            sku: product.sku?.trim() || null,
            barcode: product.barcode?.trim() || null,
            image_key: product.imageKey?.trim() || null,
            is_active: true,
        });

    if (error) {
        throw normalizeError(error.message);
    }
}

/**
 * Update a product belonging to the selected business.
 * Validates the final stock values using the resulting unit.
 */
export async function updateProduct(
    businessId: string,
    productId: string,
    changes: UpdateCloudProduct,
): Promise<void> {
    if (!productId.trim()) {
        throw new Error("Product ID is required.");
    }

    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data: existing, error: existingError } =
        await supabase
            .from("products")
            .select(PRODUCT_COLUMNS)
            .eq("id", productId)
            .eq("business_id", activeBusinessId)
            .maybeSingle();

    if (existingError) {
        throw new Error(
            `Could not load the existing product: ${existingError.message}`,
        );
    }

    if (!existing) {
        throw new Error(
            "The product could not be found in this business.",
        );
    }

    const current = existing as DatabaseProduct;

    const resultingUnit =
        changes.unit?.trim() || current.unit || "piece";

    const resultingValues = {
        name: changes.name ?? current.name,
        variant: changes.variant ?? current.variant ?? "",
        category: changes.category ?? current.category,
        unit: resultingUnit,
        price:
            changes.price !== undefined
                ? changes.price
                : Number(current.price),
        costPrice:
            changes.costPrice !== undefined
                ? changes.costPrice
                : Number(current.cost_price),
        stock:
            changes.stock !== undefined
                ? changes.stock
                : Number(current.stock),
        lowStockThreshold:
            changes.lowStockThreshold !== undefined
                ? changes.lowStockThreshold
                : Number(current.low_stock_threshold),
    };

    validateProduct(resultingValues, resultingUnit);

    const update: Record<string, unknown> = {};

    if (changes.name !== undefined) {
        update.name = changes.name.trim();
    }

    if (changes.variant !== undefined) {
        update.variant = changes.variant.trim();
    }

    if (changes.category !== undefined) {
        update.category = changes.category.trim();
    }

    if (changes.unit !== undefined) {
        update.unit = resultingUnit;
    }

    if (changes.price !== undefined) {
        update.price = changes.price;
    }

    if (changes.costPrice !== undefined) {
        update.cost_price = changes.costPrice;
    }

    if (changes.stock !== undefined) {
        update.stock = changes.stock;
    }

    if (changes.lowStockThreshold !== undefined) {
        update.low_stock_threshold =
            changes.lowStockThreshold;
    }

    if (changes.sku !== undefined) {
        update.sku = changes.sku.trim() || null;
    }

    if (changes.barcode !== undefined) {
        update.barcode = changes.barcode.trim() || null;
    }

    if (changes.imageKey !== undefined) {
        update.image_key = changes.imageKey.trim() || null;
    }

    if (Object.keys(update).length === 0) {
        throw new Error(
            "No product changes were provided.",
        );
    }

    const { data, error } = await supabase
        .from("products")
        .update({
            ...update,
            updated_at: new Date().toISOString(),
        })
        .eq("id", productId)
        .eq("business_id", activeBusinessId)
        .select("id");

    if (error) {
        throw normalizeError(error.message);
    }

    if (!data?.length) {
        throw new Error(
            "The product was not updated. It may not exist, or your account may not have permission.",
        );
    }
}

/**
 * Permanently delete a product while preserving:
 * - Historical sale items and receipts.
 * - Historical stock movements.
 * - Stock adjustment requests.
 *
 * The database function unlinks historical product references
 * by setting product_id to NULL before deleting the product.
 */
export async function deleteProduct(
    businessId: string,
    productId: string,
): Promise<void> {
    if (!productId.trim()) {
        throw new Error("Product ID is required.");
    }

    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase.rpc(
        "delete_business_product",
        {
            p_business_id: activeBusinessId,
            p_product_id: productId.trim(),
        },
    );

    if (error) {
        throw normalizeError(error.message);
    }

    const result = data as {
        success?: boolean;
        deleted?: boolean;
        product_id?: string;
        product_name?: string;
        preserved_sale_items?: number;
        preserved_stock_movements?: number;
        preserved_adjustment_requests?: number;
        message?: string;
    } | null;

    if (
        result?.success !== true ||
        result?.deleted !== true
    ) {
        throw new Error(
            result?.message ||
            "The product could not be permanently deleted.",
        );
    }
}

/** Archive a product without deleting its history. */
export async function archiveProduct(
    businessId: string,
    productId: string,
): Promise<void> {
    await setProductActiveState(
        businessId,
        productId,
        false,
    );
}

/** Restore an archived product. */
export async function restoreProduct(
    businessId: string,
    productId: string,
): Promise<void> {
    await setProductActiveState(
        businessId,
        productId,
        true,
    );
}

async function setProductActiveState(
    businessId: string,
    productId: string,
    isActive: boolean,
): Promise<void> {
    if (!productId.trim()) {
        throw new Error("Product ID is required.");
    }

    const activeBusinessId =
        await verifyBusinessAccess(businessId);

    const { data, error } = await supabase
        .from("products")
        .update({
            is_active: isActive,
            updated_at: new Date().toISOString(),
        })
        .eq("id", productId)
        .eq("business_id", activeBusinessId)
        .select("id");

    if (error) {
        throw normalizeError(error.message);
    }

    if (!data?.length) {
        throw new Error(
            `The product was not ${isActive ? "restored" : "archived"}. It may not exist, or your account may not have permission.`,
        );
    }
}
