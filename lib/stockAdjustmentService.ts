
import { supabase } from "./supabase";
import { getProducts, type CloudProduct } from "./productsService";

export type StockAdjustmentDirection = "add" | "remove";

export type StockAdjustmentResult = {
    request_id: string;
    product_id: string;
    product_name: string;
    direction: StockAdjustmentDirection;
    quantity: number;
    old_stock: number;
    new_stock: number;
    reason: string;
    replayed: boolean;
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
const MAX_DECIMAL_PLACES = 3;

function makeRequestId(): string {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
        /[xy]/g,
        (char) => {
            const random = Math.floor(Math.random() * 16);

            const value =
                char === "x"
                    ? random
                    : (random & 0x3) | 0x8;

            return value.toString(16);
        },
    );
}

function normalizeUnit(unit?: string | null): string {
    return (unit || "piece").trim().toLowerCase();
}

function hasMaximumThreeDecimals(quantity: number): boolean {
    return (
        Math.abs(
            quantity * 1000 - Math.round(quantity * 1000),
        ) < 0.000001
    );
}

function isValidQuantity(quantity: number, unit: string): boolean {
    if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity > MAX_QUANTITY
    ) {
        return false;
    }

    if (MEASURABLE_UNITS.has(unit)) {
        return hasMaximumThreeDecimals(quantity);
    }

    return Number.isInteger(quantity);
}

/**
 * Adjust stock for a product belonging to the selected business.
 *
 * The product unit is retrieved from Supabase before quantity
 * validation. The database RPC remains responsible for authorization,
 * business status, product ownership and final stock validation.
 */
export async function adjustProductStock(input: {
    businessId: string;
    productId: string;
    direction: StockAdjustmentDirection;
    quantity: number;
    reason: string;
    requestId?: string;
}): Promise<StockAdjustmentResult> {
    const businessId = input.businessId.trim();
    const productId = input.productId.trim();
    const reason = input.reason.trim();

    if (!businessId) {
        throw new Error("No business is selected.");
    }

    if (!productId) {
        throw new Error("Choose a product first.");
    }

    if (
        input.direction !== "add" &&
        input.direction !== "remove"
    ) {
        throw new Error("Choose Add stock or Remove stock.");
    }

    if (
        !Number.isFinite(input.quantity) ||
        input.quantity <= 0 ||
        input.quantity > MAX_QUANTITY
    ) {
        throw new Error(
            "Quantity must be greater than zero and no more than 1,000,000.",
        );
    }

    if (reason.length < 3 || reason.length > 300) {
        throw new Error(
            "Enter a reason between 3 and 300 characters.",
        );
    }

    // Get the authoritative product unit from the selected business.
    const products = await getProducts(businessId);

    const product = products.find(
        (item) => item.id === productId,
    );

    if (!product) {
        throw new Error(
            "Product not found in the selected business.",
        );
    }

    const unit = normalizeUnit(product.unit);
    const isMeasurable = MEASURABLE_UNITS.has(unit);

    if (!isValidQuantity(input.quantity, unit)) {
        if (isMeasurable) {
            throw new Error(
                `Enter a valid ${unit} quantity with no more than 3 decimal places.`,
            );
        }

        throw new Error(
            `This product is measured in ${unit}. Enter a whole-number quantity.`,
        );
    }

    const requestId =
        input.requestId?.trim() || makeRequestId();

    const { data, error } = await supabase.rpc(
        "adjust_business_stock",
        {
            p_business_id: businessId,
            p_request_id: requestId,
            p_product_id: productId,
            p_direction: input.direction,
            p_quantity: input.quantity,
            p_reason: reason,
        },
    );

    if (error) {
        throw new Error(
            error.message || "Stock adjustment failed.",
        );
    }

    if (
        !data ||
        typeof data !== "object" ||
        !("new_stock" in data)
    ) {
        throw new Error(
            "The server did not return a valid stock adjustment result.",
        );
    }

    return data as StockAdjustmentResult;
}

/**
 * Refresh inventory for the selected business.
 */
export async function refreshCloudInventory(
    businessId: string,
): Promise<CloudProduct[]> {
    const normalizedBusinessId = businessId.trim();

    if (!normalizedBusinessId) {
        throw new Error("No business is selected.");
    }

    return getProducts(normalizedBusinessId);
}
