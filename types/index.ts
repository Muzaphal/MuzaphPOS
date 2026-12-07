
import type { ImageSourcePropType } from 'react-native';

/**
 * Product category loaded from the selected business's
 * product_categories table in Supabase.
 */
export type Category = {
    id: string;
    name: string;
    icon: string;
};

/**
 * Shared product model for all business industries.
 *
 * Examples:
 * - Paint: Silk Vinyl, 20 litres
 * - Supermarket: Sugar, 1 kg
 * - Pharmacy: Paracetamol, 10 tablets
 * - Hardware: Cement, 50 kg
 * - Clothing: T-shirt, Large
 */
export type Product = {
    id: string;
    name: string;

    // Kept as a string for compatibility with existing POS and cart code.
    // Use an empty string when a product has no variant.
    variant: string;

    category: string;

    price: number;
    costPrice: number;

    stock: number;
    lowStockThreshold: number;

    // Unit of measurement, e.g. piece, kg, litre, box, packet.
    // Optional for compatibility with older product records.
    unit?: string;

    sku?: string;
    barcode?: string;

    // Local or remote product image.
    image: ImageSourcePropType;
};

/**
 * Shopping cart item.
 */
export type CartItem = {
    product: Product;
    quantity: number;
};

/**
 * Supported payment methods.
 */
export type PaymentMethod =
    | 'cash'
    | 'card'
    | 'mobile_money';

/**
 * Individual item recorded in a completed sale.
 */
export type SaleItem = {
    productId: string;
    name: string;
    sku?: string;
    price: number;
    quantity: number;
    lineTotal: number;

    // Empty string when the product has no variant.
    variant: string;

    // Optional unit for compatibility with existing sales data.
    unit?: string;
};

/**
 * Completed sale and receipt information.
 */
export type CompletedSale = {
    receiptNumber: string;
    createdAt: string;
    items: SaleItem[];

    subtotal: number;
    discount: number;
    tax: number;
    total: number;

    paymentMethod: PaymentMethod;
    amountReceived: number;
    change: number;
};
