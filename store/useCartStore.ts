
import { create } from 'zustand';
import {
    persist,
    createJSONStorage,
} from 'zustand/middleware';
import { products as initialProducts } from '../data/products';
import { businessStorage } from '../lib/businessStorage';

import type {
    CartItem,
    CompletedSale,
    PaymentMethod,
    Product,
    SaleItem,
} from '../types';

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type CheckoutInput = {
    paymentMethod: PaymentMethod;
    amountReceived: number;
    receiptNumber?: string;
    createdAt?: string;
};

type ProductChanges = Partial<
    Omit<Product, 'id' | 'stock'>
>;

export type CustomerCredit = {
    id: string;
    customerName: string;
    balance: number;
    createdAt: string;
};

type CartState = {
    products: Product[];
    items: CartItem[];

    lastSale: CompletedSale | null;
    salesHistory: CompletedSale[];

    credits: CustomerCredit[];

    addToCart: (product: Product) => void;
    setQuantity: (productId: string, quantity: number) => void;
    removeFromCart: (productId: string) => void;
    clearCart: () => void;

    completeSale: (input: CheckoutInput) => CompletedSale | null;

    removeLocalSalesByReceiptNumbers: (
        receiptNumbers: string[]
    ) => number;

    receiveStock: (productId: string, quantity: number) => boolean;

    setProducts: (products: Product[]) => void;

    addProduct: (product: Product) => boolean;
    updateProduct: (
        productId: string,
        changes: ProductChanges
    ) => boolean;
    deleteProduct: (productId: string) => boolean;

    addCredit: (
        customerName: string,
        balance: number
    ) => boolean;

    recordCreditPayment: (
        creditId: string,
        amount: number
    ) => boolean;
};

// --------------------------------------------------
// QUANTITY RULES
// --------------------------------------------------

const MEASURABLE_UNITS = new Set([
    'kg',
    'g',
    'tonne',
    'litre',
    'ml',
    'metre',
    'cm',
]);

const COUNTABLE_UNITS = new Set([
    'piece',
    'bottle',
    'can',
    'packet',
    'sachet',
    'box',
    'carton',
    'pack',
    'pair',
    'dozen',
    'roll',
    'bag',
    'bunch',
    'set',
]);

const MAX_QUANTITY = 1_000_000;

const normalizeUnit = (unit?: string): string =>
    unit?.trim().toLowerCase() || 'piece';

const roundQuantity = (value: number): number =>
    Math.round((value + Number.EPSILON) * 1000) / 1000;

const hasMaximumThreeDecimals = (value: number): boolean =>
    Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001;

const isValidQuantityForUnit = (
    value: number,
    unit?: string
): boolean => {
    if (
        !Number.isFinite(value) ||
        value <= 0 ||
        value > MAX_QUANTITY ||
        !hasMaximumThreeDecimals(value)
    ) {
        return false;
    }

    const normalizedUnit = normalizeUnit(unit);

    if (MEASURABLE_UNITS.has(normalizedUnit)) {
        return true;
    }

    // Countable and unrecognized units require whole quantities.
    return Number.isInteger(value);
};

const isValidStockForUnit = (
    value: number,
    unit?: string
): boolean => {
    if (
        !Number.isFinite(value) ||
        value < 0 ||
        !hasMaximumThreeDecimals(value)
    ) {
        return false;
    }

    if (MEASURABLE_UNITS.has(normalizeUnit(unit))) {
        return true;
    }

    return Number.isInteger(value);
};

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

export const formatUGX = (amount: number): string =>
    `UGX ${Math.round(amount).toLocaleString('en-UG')}`;

const normalize = (value: string): string =>
    value.trim().toLowerCase().replace(/\s+/g, ' ');

const isValidMoney = (value: number): boolean =>
    Number.isFinite(value) && value >= 0;

const makeId = (prefix: string): string =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const getProductDisplayName = (product: Product): string => {
    const variant = product.variant?.trim();

    return variant
        ? `${product.name} (${variant})`
        : product.name;
};

// --------------------------------------------------
// ZUSTAND STORE
// --------------------------------------------------

export const useCartStore = create<CartState>()(
    persist(
        (set, get) => ({
            products: initialProducts,
            items: [],
            lastSale: null,
            salesHistory: [],
            credits: [],

            // ------------------------------------------
            // SYNCHRONIZE CLOUD INVENTORY
            // ------------------------------------------

            setProducts: (products) => {
                set((state) => {
                    const productsById = new Map(
                        products.map((product) => [
                            product.id,
                            product,
                        ])
                    );

                    return {
                        products,
                        items: state.items
                            .filter((item) =>
                                productsById.has(item.product.id)
                            )
                            .map((item) => {
                                const currentProduct = productsById.get(
                                    item.product.id
                                )!;

                                return {
                                    ...item,
                                    product: currentProduct,
                                };
                            }),
                    };
                });
            },

            // ------------------------------------------
            // ADD PRODUCT TO CART
            // ------------------------------------------

            addToCart: (product) => {
                const state = get();

                const currentProduct = state.products.find(
                    (item) => item.id === product.id
                );

                if (
                    !currentProduct ||
                    currentProduct.stock <= 0
                ) {
                    return;
                }

                const existingItem = state.items.find(
                    (item) =>
                        item.product.id === currentProduct.id
                );

                const currentQuantity = existingItem?.quantity ?? 0;
                const newQuantity = roundQuantity(
                    currentQuantity + 1
                );

                if (
                    !isValidQuantityForUnit(
                        newQuantity,
                        currentProduct.unit
                    ) ||
                    newQuantity > currentProduct.stock
                ) {
                    return;
                }

                if (existingItem) {
                    set({
                        items: state.items.map((item) =>
                            item.product.id === currentProduct.id
                                ? {
                                    ...item,
                                    product: currentProduct,
                                    quantity: newQuantity,
                                }
                                : item
                        ),
                    });

                    return;
                }

                set({
                    items: [
                        ...state.items,
                        {
                            product: currentProduct,
                            quantity: 1,
                        },
                    ],
                });
            },

            // ------------------------------------------
            // CHANGE CART QUANTITY
            // ------------------------------------------

            setQuantity: (productId, quantity) => {
                if (quantity <= 0) {
                    get().removeFromCart(productId);
                    return;
                }

                const state = get();

                const product = state.products.find(
                    (item) => item.id === productId
                );

                if (
                    !product ||
                    !isValidQuantityForUnit(quantity, product.unit) ||
                    quantity > product.stock
                ) {
                    return;
                }

                const cleanQuantity = roundQuantity(quantity);

                set({
                    items: state.items.map((item) =>
                        item.product.id === productId
                            ? {
                                ...item,
                                product,
                                quantity: cleanQuantity,
                            }
                            : item
                    ),
                });
            },

            // ------------------------------------------
            // REMOVE CART ITEM
            // ------------------------------------------

            removeFromCart: (productId) => {
                set((state) => ({
                    items: state.items.filter(
                        (item) => item.product.id !== productId
                    ),
                }));
            },

            // ------------------------------------------
            // CLEAR CART
            // ------------------------------------------

            clearCart: () => {
                set({ items: [] });
            },

            // ------------------------------------------
            // COMPLETE SALE
            // ------------------------------------------

            completeSale: (input) => {
                const { paymentMethod, amountReceived } = input;
                const state = get();

                if (state.items.length === 0) {
                    return null;
                }

                // Validate quantities against the current products.
                for (const item of state.items) {
                    const product = state.products.find(
                        (entry) => entry.id === item.product.id
                    );

                    if (
                        !product ||
                        !isValidQuantityForUnit(
                            item.quantity,
                            product.unit
                        ) ||
                        item.quantity > product.stock ||
                        !isValidMoney(product.price)
                    ) {
                        return null;
                    }
                }

                const subtotal = state.items.reduce(
                    (sum, item) => {
                        const product = state.products.find(
                            (entry) =>
                                entry.id === item.product.id
                        );

                        if (!product) {
                            return sum;
                        }

                        return (
                            sum +
                            product.price * item.quantity
                        );
                    },
                    0
                );

                if (!Number.isFinite(subtotal)) {
                    return null;
                }

                const discount = 0;
                const tax = 0;
                const total = subtotal - discount + tax;

                const received =
                    paymentMethod === 'cash'
                        ? amountReceived
                        : total;

                if (
                    !Number.isFinite(received) ||
                    received < total ||
                    received < 0
                ) {
                    return null;
                }

                const saleItems: SaleItem[] = state.items.map(
                    (item) => {
                        const product = state.products.find(
                            (entry) =>
                                entry.id === item.product.id
                        )!;

                        return {
                            productId: product.id,
                            name: getProductDisplayName(product),
                            sku: product.sku,
                            price: product.price,
                            quantity: item.quantity,
                            lineTotal:
                                product.price * item.quantity,
                            variant: product.variant?.trim() || '',
                            unit: normalizeUnit(product.unit),
                        };
                    }
                );

                const sale: CompletedSale = {
                    receiptNumber:
                        input.receiptNumber ??
                        `MUZ-${Date.now()}-${Math.random()
                            .toString(36)
                            .slice(2, 8)}`,

                    createdAt:
                        input.createdAt ??
                        new Date().toISOString(),

                    items: saleItems,
                    subtotal,
                    discount,
                    tax,
                    total,
                    paymentMethod,
                    amountReceived: received,
                    change: Math.max(0, received - total),
                };

                // Aggregate sold quantities by product.
                const soldQuantities = new Map<string, number>();

                for (const item of state.items) {
                    const productId = item.product.id;

                    soldQuantities.set(
                        productId,
                        roundQuantity(
                            (soldQuantities.get(productId) ?? 0) +
                            item.quantity
                        )
                    );
                }

                const updatedProducts = state.products.map(
                    (product) => ({
                        ...product,
                        stock: roundQuantity(
                            product.stock -
                            (soldQuantities.get(product.id) ?? 0)
                        ),
                    })
                );

                set({
                    products: updatedProducts,
                    items: [],
                    lastSale: sale,
                    salesHistory: [
                        ...state.salesHistory,
                        sale,
                    ],
                });

                return sale;
            },

            // ------------------------------------------
            // REMOVE SPECIFIC LOCAL DEMO SALES
            // ------------------------------------------

            removeLocalSalesByReceiptNumbers: (
                receiptNumbers
            ) => {
                const receiptSet = new Set(receiptNumbers);
                let removedCount = 0;

                set((state) => {
                    const salesHistory =
                        state.salesHistory.filter((sale) => {
                            if (
                                receiptSet.has(sale.receiptNumber)
                            ) {
                                removedCount += 1;
                                return false;
                            }

                            return true;
                        });

                    const lastSale =
                        state.lastSale &&
                            receiptSet.has(
                                state.lastSale.receiptNumber
                            )
                            ? null
                            : state.lastSale;

                    return {
                        salesHistory,
                        lastSale,
                    };
                });

                return removedCount;
            },

            // ------------------------------------------
            // RECEIVE STOCK
            // ------------------------------------------

            receiveStock: (productId, quantity) => {
                const state = get();

                const existing = state.products.find(
                    (product) => product.id === productId
                );

                if (
                    !existing ||
                    !isValidQuantityForUnit(
                        quantity,
                        existing.unit
                    )
                ) {
                    return false;
                }

                const newStock = roundQuantity(
                    existing.stock + quantity
                );

                if (
                    !Number.isFinite(newStock) ||
                    !isValidStockForUnit(
                        newStock,
                        existing.unit
                    )
                ) {
                    return false;
                }

                const updatedProducts = state.products.map(
                    (product) =>
                        product.id === productId
                            ? {
                                ...product,
                                stock: newStock,
                            }
                            : product
                );

                set({
                    products: updatedProducts,
                    items: state.items.map((item) => {
                        const product = updatedProducts.find(
                            (entry) =>
                                entry.id === item.product.id
                        );

                        return product
                            ? { ...item, product }
                            : item;
                    }),
                });

                return true;
            },

            // ------------------------------------------
            // CREATE PRODUCT
            // ------------------------------------------

            addProduct: (product) => {
                const state = get();
                const unit = normalizeUnit(product.unit);
                const variant = product.variant?.trim() || '';

                if (
                    !product.id?.trim() ||
                    !product.name?.trim() ||
                    !product.category?.trim() ||
                    !isValidMoney(product.price) ||
                    !isValidMoney(product.costPrice) ||
                    !isValidStockForUnit(product.stock, unit) ||
                    !isValidStockForUnit(
                        product.lowStockThreshold,
                        unit
                    )
                ) {
                    return false;
                }

                if (
                    state.products.some(
                        (item) => item.id === product.id
                    )
                ) {
                    return false;
                }

                const duplicate = state.products.some(
                    (item) =>
                        normalize(item.name) ===
                        normalize(product.name) &&
                        normalize(item.category) ===
                        normalize(product.category) &&
                        normalize(item.variant || '') ===
                        normalize(variant)
                );

                if (duplicate) {
                    return false;
                }

                const cleanProduct: Product = {
                    ...product,
                    id: product.id.trim(),
                    name: product.name.trim(),
                    category: product.category.trim(),
                    variant,
                    unit,
                    stock: roundQuantity(product.stock),
                    lowStockThreshold: roundQuantity(
                        product.lowStockThreshold
                    ),
                };

                set({
                    products: [
                        ...state.products,
                        cleanProduct,
                    ],
                });

                return true;
            },

            // ------------------------------------------
            // UPDATE PRODUCT
            // ------------------------------------------

            updateProduct: (productId, changes) => {
                const state = get();

                const existing = state.products.find(
                    (product) => product.id === productId
                );

                if (!existing) {
                    return false;
                }

                const updatedUnit = normalizeUnit(
                    changes.unit ?? existing.unit
                );

                const updatedProduct: Product = {
                    ...existing,
                    ...changes,
                    id: existing.id,
                    stock: existing.stock,
                    name:
                        changes.name?.trim() ??
                        existing.name,
                    category:
                        changes.category?.trim() ??
                        existing.category,
                    variant:
                        changes.variant?.trim() ??
                        existing.variant?.trim() ??
                        '',
                    unit: updatedUnit,
                };

                if (
                    !updatedProduct.name ||
                    !updatedProduct.category ||
                    !isValidMoney(updatedProduct.price) ||
                    !isValidMoney(updatedProduct.costPrice) ||
                    !isValidStockForUnit(
                        updatedProduct.stock,
                        updatedUnit
                    ) ||
                    !isValidStockForUnit(
                        updatedProduct.lowStockThreshold,
                        updatedUnit
                    )
                ) {
                    return false;
                }

                const duplicate = state.products.some(
                    (product) =>
                        product.id !== productId &&
                        normalize(product.name) ===
                        normalize(updatedProduct.name) &&
                        normalize(product.category) ===
                        normalize(updatedProduct.category) &&
                        normalize(product.variant || '') ===
                        normalize(updatedProduct.variant || '')
                );

                if (duplicate) {
                    return false;
                }

                const updatedProducts = state.products.map(
                    (product) =>
                        product.id === productId
                            ? updatedProduct
                            : product
                );

                set({
                    products: updatedProducts,
                    items: state.items.map((item) => {
                        const product = updatedProducts.find(
                            (entry) =>
                                entry.id === item.product.id
                        );

                        return product
                            ? { ...item, product }
                            : item;
                    }),
                });

                return true;
            },

            // ------------------------------------------
            // DELETE PRODUCT
            // ------------------------------------------

            deleteProduct: (productId) => {
                const state = get();

                const exists = state.products.some(
                    (product) => product.id === productId
                );

                if (!exists) {
                    return false;
                }

                if (
                    state.items.some(
                        (item) => item.product.id === productId
                    )
                ) {
                    return false;
                }

                set({
                    products: state.products.filter(
                        (product) => product.id !== productId
                    ),
                });

                return true;
            },

            // ------------------------------------------
            // ADD CUSTOMER CREDIT
            // ------------------------------------------

            addCredit: (customerName, balance) => {
                const name = customerName.trim();

                if (
                    !name ||
                    !Number.isFinite(balance) ||
                    balance <= 0
                ) {
                    return false;
                }

                const credit: CustomerCredit = {
                    id: makeId('CREDIT'),
                    customerName: name,
                    balance,
                    createdAt: new Date().toISOString(),
                };

                set((state) => ({
                    credits: [
                        ...state.credits,
                        credit,
                    ],
                }));

                return true;
            },

            // ------------------------------------------
            // RECORD CREDIT PAYMENT
            // ------------------------------------------

            recordCreditPayment: (creditId, amount) => {
                if (
                    !Number.isFinite(amount) ||
                    amount <= 0
                ) {
                    return false;
                }

                const credit = get().credits.find(
                    (item) => item.id === creditId
                );

                if (!credit || amount > credit.balance) {
                    return false;
                }

                const remainingBalance = Math.max(
                    0,
                    credit.balance - amount
                );

                set((state) => ({
                    credits: state.credits.map((item) =>
                        item.id === creditId
                            ? {
                                ...item,
                                balance: remainingBalance,
                            }
                            : item
                    ),
                }));

                return true;
            },
        }),
        {
            // The adapter selects the actual business-specific key.
            name: 'dar-paint-pos-storage',

            storage: createJSONStorage(
                () => businessStorage
            ),

            // Authentication must select the business before hydration.
            skipHydration: true,

            partialize: (state) => ({
                products: state.products,
                items: state.items,
                lastSale: state.lastSale,
                salesHistory: state.salesHistory,
                credits: state.credits,
            }),
        }
    )
);

// --------------------------------------------------
// RESET STORE WHEN CHANGING BUSINESS OR SIGNING OUT
// --------------------------------------------------

export function resetCartStoreForBusiness(): void {
    useCartStore.setState({
        products: [],
        items: [],
        lastSale: null,
        salesHistory: [],
        credits: [],
    });
}
