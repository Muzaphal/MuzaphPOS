
import React, { useState } from 'react';
import {
    Alert,
    Image,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { router } from 'expo-router';
import { formatUGX, useCartStore } from '../store/useCartStore';

const MEASURABLE_UNITS = new Set([
    'kg',
    'g',
    'tonne',
    'litre',
    'ml',
    'metre',
    'cm',
]);

const normalizeUnit = (unit?: string) =>
    unit?.trim().toLowerCase() || 'piece';

const isMeasurable = (unit?: string) =>
    MEASURABLE_UNITS.has(normalizeUnit(unit));

const formatQuantity = (quantity: number) =>
    quantity.toLocaleString('en-US', {
        maximumFractionDigits: 3,
    });

export default function CartScreen() {
    const items = useCartStore((state) => state.items);
    const setQuantity = useCartStore((state) => state.setQuantity);
    const removeFromCart = useCartStore((state) => state.removeFromCart);

    const [quantityDrafts, setQuantityDrafts] = useState<
        Record<string, string>
    >({});

    const subtotal = items.reduce(
        (sum, item) => sum + item.product.price * item.quantity,
        0
    );

    const totalProducts = items.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    const updateQuantity = (
        productId: string,
        quantity: number,
        stock: number,
        unit: string
    ) => {
        if (!Number.isFinite(quantity) || quantity <= 0) {
            Alert.alert(
                'Invalid quantity',
                'Enter a quantity greater than zero.'
            );
            return;
        }

        if (quantity > stock) {
            Alert.alert(
                'Stock limit',
                `Only ${formatQuantity(stock)} ${unit} are currently available.`
            );
            return;
        }

        if (
            Math.abs(quantity * 1000 - Math.round(quantity * 1000)) >
            0.000001
        ) {
            Alert.alert(
                'Invalid precision',
                'Quantities can have a maximum of 3 decimal places.'
            );
            return;
        }

        setQuantity(productId, quantity);

        setQuantityDrafts((previous) => {
            const next = { ...previous };
            delete next[productId];
            return next;
        });
    };

    const changeByStep = (
        productId: string,
        currentQuantity: number,
        direction: -1 | 1,
        stock: number,
        unit: string
    ) => {
        const step = isMeasurable(unit) ? 0.1 : 1;
        const nextQuantity = Math.round(
            (currentQuantity + direction * step) * 1000
        ) / 1000;

        if (nextQuantity <= 0) {
            removeFromCart(productId);

            setQuantityDrafts((previous) => {
                const next = { ...previous };
                delete next[productId];
                return next;
            });

            return;
        }

        if (nextQuantity > stock) {
            Alert.alert(
                'Stock limit',
                `Only ${formatQuantity(stock)} ${unit} are currently available.`
            );
            return;
        }

        setQuantity(productId, nextQuantity);
    };

    return (
        <ScrollView
            style={styles.screen}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
        >
            <Pressable
                onPress={() => router.back()}
                style={styles.back}
            >
                <Text style={styles.backText}>
                    ‹  Continue shopping
                </Text>
            </Pressable>

            <Text style={styles.title}>Shopping cart</Text>

            <Text style={styles.subtitle}>
                {items.length} {items.length === 1 ? 'product' : 'products'}
                {' · '}
                {formatQuantity(totalProducts)} total quantity
            </Text>

            {items.length === 0 ? (
                <View style={styles.empty}>
                    <Text style={styles.emptyTitle}>
                        Your cart is empty
                    </Text>

                    <Text style={styles.muted}>
                        Add products to your cart to start a sale.
                    </Text>

                    <Pressable
                        style={styles.primaryButton}
                        onPress={() => router.replace('/')}
                    >
                        <Text style={styles.primaryText}>
                            Browse products
                        </Text>
                    </Pressable>
                </View>
            ) : (
                <>
                    {items.map(({ product, quantity }) => {
                        const unit = normalizeUnit(product.unit);
                        const variant = product.variant?.trim() || '';
                        const measurable = isMeasurable(unit);

                        return (
                            <View
                                key={product.id}
                                style={styles.productCard}
                            >
                                <Image
                                    source={product.image}
                                    style={styles.image}
                                    resizeMode="contain"
                                />

                                <View style={styles.details}>
                                    <Text style={styles.name}>
                                        {product.name}
                                    </Text>

                                    {!!variant && (
                                        <Text style={styles.variant}>
                                            {variant}
                                        </Text>
                                    )}

                                    <Text style={styles.muted}>
                                        {formatUGX(product.price)} per {unit}
                                    </Text>

                                    <Text style={styles.lineTotal}>
                                        {formatUGX(product.price * quantity)}
                                    </Text>

                                    <Text style={styles.quantityHeading}>
                                        Quantity ({unit})
                                    </Text>

                                    <View style={styles.actions}>
                                        <Pressable
                                            accessibilityLabel={`Decrease ${product.name} quantity`}
                                            style={styles.quantityButton}
                                            onPress={() =>
                                                changeByStep(
                                                    product.id,
                                                    quantity,
                                                    -1,
                                                    product.stock,
                                                    unit
                                                )
                                            }
                                        >
                                            <Text style={styles.quantityButtonText}>
                                                −
                                            </Text>
                                        </Pressable>

                                        <TextInput
                                            style={styles.quantityInput}
                                            value={
                                                quantityDrafts[product.id] ??
                                                formatQuantity(quantity)
                                            }
                                            keyboardType="decimal-pad"
                                            selectTextOnFocus
                                            onChangeText={(value) =>
                                                setQuantityDrafts((previous) => ({
                                                    ...previous,
                                                    [product.id]: value.replace(
                                                        /[^0-9.]/g,
                                                        ''
                                                    ),
                                                }))
                                            }
                                            onEndEditing={() => {
                                                const draft =
                                                    quantityDrafts[product.id];

                                                if (draft === undefined) {
                                                    return;
                                                }

                                                const parsed = Number(draft);

                                                updateQuantity(
                                                    product.id,
                                                    parsed,
                                                    product.stock,
                                                    unit
                                                );
                                            }}
                                            accessibilityLabel={`Quantity of ${product.name}`}
                                        />

                                        <Pressable
                                            accessibilityLabel={`Increase ${product.name} quantity`}
                                            style={styles.quantityButton}
                                            onPress={() =>
                                                changeByStep(
                                                    product.id,
                                                    quantity,
                                                    1,
                                                    product.stock,
                                                    unit
                                                )
                                            }
                                        >
                                            <Text style={styles.quantityButtonText}>
                                                +
                                            </Text>
                                        </Pressable>

                                        <Pressable
                                            style={styles.removeButton}
                                            onPress={() => {
                                                removeFromCart(product.id);

                                                setQuantityDrafts((previous) => {
                                                    const next = { ...previous };
                                                    delete next[product.id];
                                                    return next;
                                                });
                                            }}
                                        >
                                            <Text style={styles.removeText}>
                                                Remove
                                            </Text>
                                        </Pressable>
                                    </View>

                                    <Text style={styles.stockText}>
                                        Available: {formatQuantity(product.stock)} {unit}
                                    </Text>

                                    <Text style={styles.stepHint}>
                                        {measurable
                                            ? 'You can enter up to 3 decimal places.'
                                            : 'Whole-number quantities only.'}
                                    </Text>
                                </View>
                            </View>
                        );
                    })}

                    <View style={styles.summary}>
                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>
                                Subtotal
                            </Text>

                            <Text style={styles.summaryValue}>
                                {formatUGX(subtotal)}
                            </Text>
                        </View>

                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>
                                Tax
                            </Text>

                            <Text style={styles.summaryValue}>
                                {formatUGX(0)}
                            </Text>
                        </View>

                        <View style={styles.divider} />

                        <View style={styles.summaryRow}>
                            <Text style={styles.totalLabel}>
                                Total
                            </Text>

                            <Text style={styles.totalValue}>
                                {formatUGX(subtotal)}
                            </Text>
                        </View>

                        <Pressable
                            style={styles.primaryButton}
                            onPress={() => router.push('/checkout')}
                        >
                            <Text style={styles.primaryText}>
                                Proceed to payment · {formatUGX(subtotal)}
                            </Text>
                        </Pressable>
                    </View>
                </>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: '#F4F6FA',
    },

    content: {
        padding: 16,
        paddingBottom: 36,
    },

    back: {
        paddingVertical: 8,
        marginBottom: 8,
    },

    backText: {
        color: '#2346A0',
        fontWeight: '600',
        fontSize: 16,
    },

    title: {
        fontSize: 28,
        fontWeight: '800',
        color: '#111827',
    },

    subtitle: {
        color: '#6B7280',
        marginTop: 5,
        marginBottom: 18,
    },

    empty: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 24,
        alignItems: 'center',
        marginTop: 16,
    },

    emptyTitle: {
        fontSize: 20,
        fontWeight: '800',
        marginBottom: 8,
    },

    muted: {
        color: '#6B7280',
        marginTop: 4,
        fontSize: 13,
    },

    productCard: {
        flexDirection: 'row',
        gap: 12,
        padding: 12,
        borderRadius: 14,
        backgroundColor: '#FFFFFF',
        marginBottom: 12,
    },

    image: {
        width: 82,
        height: 94,
        backgroundColor: '#F9FAFB',
        borderRadius: 10,
    },

    details: {
        flex: 1,
        minWidth: 0,
    },

    name: {
        fontWeight: '800',
        fontSize: 16,
        color: '#111827',
    },

    variant: {
        color: '#475569',
        fontSize: 12,
        fontWeight: '600',
        marginTop: 3,
    },

    lineTotal: {
        fontWeight: '800',
        fontSize: 16,
        color: '#173F9A',
        marginTop: 7,
    },

    quantityHeading: {
        color: '#374151',
        fontSize: 12,
        fontWeight: '700',
        marginTop: 10,
        marginBottom: 5,
    },

    actions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 3,
        flexWrap: 'wrap',
    },

    quantityButton: {
        width: 34,
        height: 36,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: '#D1D5DB',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FFFFFF',
    },

    quantityButtonText: {
        fontSize: 21,
        fontWeight: '700',
        color: '#111827',
    },

    quantityInput: {
        minWidth: 65,
        height: 36,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 9,
        paddingHorizontal: 8,
        textAlign: 'center',
        fontWeight: '800',
        color: '#111827',
        backgroundColor: '#FFFFFF',
    },

    removeButton: {
        padding: 6,
    },

    removeText: {
        color: '#B42318',
        fontWeight: '600',
        fontSize: 12,
    },

    stockText: {
        color: '#64748B',
        fontSize: 11,
        marginTop: 7,
    },

    stepHint: {
        color: '#64748B',
        fontSize: 10,
        marginTop: 3,
    },

    summary: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 16,
        marginTop: 8,
    },

    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginVertical: 7,
    },

    summaryLabel: {
        color: '#6B7280',
    },

    summaryValue: {
        fontWeight: '600',
        color: '#374151',
    },

    divider: {
        height: 1,
        backgroundColor: '#E5E7EB',
        marginVertical: 8,
    },

    totalLabel: {
        fontSize: 17,
        fontWeight: '800',
    },

    totalValue: {
        fontSize: 19,
        fontWeight: '800',
        color: '#173F9A',
    },

    primaryButton: {
        backgroundColor: '#173F9A',
        padding: 15,
        alignItems: 'center',
        borderRadius: 12,
        marginTop: 16,
    },

    primaryText: {
        color: '#FFFFFF',
        fontWeight: '800',
        textAlign: 'center',
    },
});
