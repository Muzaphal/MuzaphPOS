
import React, { useMemo, useState } from 'react';
import {
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { router } from 'expo-router';

import { formatUGX, useCartStore } from '../store/useCartStore';
import { saveSaleToCloud } from '../lib/salesService';
import type { CompletedSale, PaymentMethod } from '../types';
import { useBusinessAuth } from '../lib/AuthContext';

const methods: { label: string; value: PaymentMethod }[] = [
    { label: 'Cash', value: 'cash' },
    { label: 'Card', value: 'card' },
    { label: 'Mobile Money', value: 'mobile_money' },
];

export default function CheckoutScreen() {
    const items = useCartStore((state) => state.items);
    const completeSale = useCartStore((state) => state.completeSale);

    const [method, setMethod] = useState<PaymentMethod>('cash');
    const [receivedText, setReceivedText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const { business } = useBusinessAuth();

    const total = useMemo(
        () =>
            items.reduce(
                (sum, item) =>
                    sum + item.product.price * item.quantity,
                0,
            ),
        [items],
    );

    const received = Number(receivedText);

    const validReceived =
        receivedText.trim() !== '' &&
        Number.isFinite(received) &&
        received >= total;

    const change =
        method === 'cash' && validReceived
            ? received - total
            : 0;

    const finishSale = () => {
        if (isSubmitting) return;

        if (!business?.id) {
            Alert.alert(
                'Business unavailable',
                'No active business is selected. Please sign in to your business again.',
            );
            return;
        }

        if (items.length === 0) {
            Alert.alert(
                'Cart is empty',
                'Add products before checkout.',
            );
            return;
        }

        if (
            method === 'cash' &&
            (!validReceived || !Number.isFinite(received))
        ) {
            Alert.alert(
                'Insufficient payment',
                `Enter at least ${formatUGX(total)} received from the customer.`,
            );
            return;
        }

        Alert.alert(
            'Confirm payment',
            `Business: ${business.name}\nTotal: ${formatUGX(total)}\nMethod: ${methods.find((m) => m.value === method)?.label
            }\n\nConfirm that payment has been received.`,
            [
                {
                    text: 'Cancel',
                    style: 'cancel',
                },
                {
                    text: 'Complete sale',
                    onPress: async () => {
                        if (isSubmitting) return;

                        setIsSubmitting(true);

                        try {
                            const receiptNumber =
                                `MUZ-${Date.now()}-${Math.random()
                                    .toString(36)
                                    .slice(2, 8)
                                    .toUpperCase()}`;

                            const createdAt = new Date().toISOString();

                            const amountReceived =
                                method === 'cash'
                                    ? received
                                    : total;

                            const saleDraft: CompletedSale = {
                                receiptNumber,
                                createdAt,

                                items: items.map((item) => ({
                                    productId: item.product.id,
                                    name: item.product.name,
                                    sku: item.product.sku,
                                    price: item.product.price,
                                    quantity: item.quantity,
                                    lineTotal:
                                        item.product.price *
                                        item.quantity,
                                    variant:
                                        item.product.variant?.trim() || '',
                                    unit:
                                        item.product.unit?.trim() || 'piece',
                                })),

                                subtotal: total,
                                discount: 0,
                                tax: 0,
                                total,

                                paymentMethod: method,
                                amountReceived,

                                change:
                                    method === 'cash'
                                        ? amountReceived - total
                                        : 0,
                            };

                            /*
                             * Save to Supabase first.
                             * Do not clear the cart if cloud saving fails.
                             */
                            await saveSaleToCloud(saleDraft);

                            /*
                             * Reuse the same receipt number locally.
                             */
                            const localSale = completeSale({
                                paymentMethod: method,
                                amountReceived,
                                receiptNumber,
                                createdAt,
                            });

                            if (!localSale) {
                                Alert.alert(
                                    'Sale saved to cloud',
                                    `Receipt ${receiptNumber} was saved in Supabase, but the local cart could not be finalized. Do not submit this sale again. Refresh inventory and recover the receipt before continuing.`,
                                );
                                return;
                            }

                            router.replace('/receipt');
                        } catch (error) {
                            Alert.alert(
                                'Sale not confirmed',
                                error instanceof Error
                                    ? error.message
                                    : 'Could not confirm the sale with Supabase. Check the connection and cloud records before retrying.',
                            );
                        } finally {
                            setIsSubmitting(false);
                        }
                    },
                },
            ],
        );
    };

    return (
        <ScrollView
            style={styles.screen}
            contentContainerStyle={styles.content}
        >
            <Pressable
                onPress={() => router.back()}
                style={styles.back}
            >
                <Text style={styles.backText}>
                    ‹  Back to cart
                </Text>
            </Pressable>

            <Text style={styles.title}>Checkout</Text>

            <Text style={styles.subtitle}>
                {business?.name ?? 'Business POS'}
            </Text>

            {/* Order summary */}
            <View style={styles.card}>
                <Text style={styles.sectionTitle}>
                    Order summary
                </Text>

                {items.map((item) => {
                    const variant =
                        item.product.variant?.trim() || '';

                    const unit =
                        item.product.unit?.trim() || 'piece';

                    return (
                        <View
                            key={item.product.id}
                            style={styles.line}
                        >
                            <View style={styles.itemInfo}>
                                <Text style={styles.itemName}>
                                    {item.product.name}
                                </Text>

                                {!!variant && (
                                    <Text style={styles.variant}>
                                        {variant}
                                    </Text>
                                )}

                                <Text style={styles.muted}>
                                    {item.quantity} {unit}
                                    {' × '}
                                    {formatUGX(item.product.price)}
                                </Text>
                            </View>

                            <Text style={styles.lineTotal}>
                                {formatUGX(
                                    item.product.price *
                                    item.quantity,
                                )}
                            </Text>
                        </View>
                    );
                })}

                <View style={styles.divider} />

                <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>
                        Total due
                    </Text>

                    <Text style={styles.total}>
                        {formatUGX(total)}
                    </Text>
                </View>
            </View>

            {/* Payment method */}
            <View style={styles.card}>
                <Text style={styles.sectionTitle}>
                    Payment method
                </Text>

                <View style={styles.methods}>
                    {methods.map((option) => (
                        <Pressable
                            key={option.value}
                            onPress={() => setMethod(option.value)}
                            style={[
                                styles.method,
                                method === option.value &&
                                styles.methodSelected,
                            ]}
                        >
                            <Text
                                style={[
                                    styles.methodText,
                                    method === option.value &&
                                    styles.methodTextSelected,
                                ]}
                            >
                                {option.label}
                            </Text>
                        </Pressable>
                    ))}
                </View>

                {method === 'cash' ? (
                    <>
                        <Text style={styles.label}>
                            Amount received (UGX)
                        </Text>

                        <TextInput
                            value={receivedText}
                            onChangeText={setReceivedText}
                            keyboardType="decimal-pad"
                            placeholder="Enter cash received"
                            style={styles.input}
                        />

                        <View style={styles.changeBox}>
                            <Text style={styles.changeLabel}>
                                {validReceived
                                    ? 'Change to return'
                                    : 'Balance remaining'}
                            </Text>

                            <Text style={styles.changeAmount}>
                                {formatUGX(
                                    validReceived
                                        ? change
                                        : Math.max(
                                            0,
                                            total -
                                            (Number.isFinite(received)
                                                ? received
                                                : 0),
                                        ),
                                )}
                            </Text>
                        </View>
                    </>
                ) : (
                    <Text style={styles.note}>
                        Before completing this sale, confirm the card
                        or mobile-money payment was actually received.
                        This app does not yet verify payments with a
                        provider.
                    </Text>
                )}
            </View>

            <Pressable
                onPress={finishSale}
                disabled={
                    isSubmitting ||
                    items.length === 0 ||
                    !business?.id ||
                    (method === 'cash' && !validReceived)
                }
                style={[
                    styles.payButton,
                    (
                        isSubmitting ||
                        items.length === 0 ||
                        !business?.id ||
                        (method === 'cash' && !validReceived)
                    ) && styles.payButtonDisabled,
                ]}
            >
                <Text style={styles.payButtonText}>
                    {isSubmitting
                        ? 'Saving sale…'
                        : `Confirm payment · ${formatUGX(total)}`}
                </Text>
            </Pressable>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: '#F4F6FA',
    },

    content: {
        padding: 18,
        paddingBottom: 40,
    },

    back: {
        paddingVertical: 8,
        marginBottom: 8,
    },

    backText: {
        color: '#2346A0',
        fontSize: 16,
        fontWeight: '600',
    },

    title: {
        fontSize: 29,
        fontWeight: '800',
        color: '#111827',
    },

    subtitle: {
        fontSize: 14,
        color: '#6B7280',
        marginTop: 4,
        marginBottom: 20,
    },

    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 16,
        marginBottom: 16,
    },

    sectionTitle: {
        fontSize: 17,
        fontWeight: '800',
        marginBottom: 14,
        color: '#111827',
    },

    line: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 14,
    },

    itemInfo: {
        flex: 1,
        paddingRight: 8,
    },

    itemName: {
        fontWeight: '600',
        color: '#1F2937',
    },

    variant: {
        fontSize: 12,
        color: '#475569',
        marginTop: 3,
    },

    muted: {
        color: '#6B7280',
        marginTop: 4,
        fontSize: 13,
    },

    lineTotal: {
        fontWeight: '700',
        color: '#111827',
    },

    divider: {
        height: 1,
        backgroundColor: '#E5E7EB',
        marginVertical: 6,
    },

    totalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 8,
    },

    totalLabel: {
        fontSize: 16,
        fontWeight: '700',
        color: '#374151',
    },

    total: {
        fontSize: 22,
        fontWeight: '800',
        color: '#173F9A',
    },

    methods: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 20,
    },

    method: {
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#D1D5DB',
    },

    methodSelected: {
        backgroundColor: '#173F9A',
        borderColor: '#173F9A',
    },

    methodText: {
        color: '#374151',
        fontWeight: '600',
    },

    methodTextSelected: {
        color: '#FFFFFF',
    },

    label: {
        color: '#374151',
        fontWeight: '600',
        marginBottom: 8,
    },

    input: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#D1D5DB',
        borderRadius: 10,
        padding: 14,
        fontSize: 17,
        color: '#111827',
    },

    changeBox: {
        marginTop: 14,
        backgroundColor: '#EEF4FF',
        padding: 14,
        borderRadius: 10,
    },

    changeLabel: {
        color: '#374151',
        fontSize: 13,
    },

    changeAmount: {
        color: '#173F9A',
        fontSize: 22,
        fontWeight: '800',
        marginTop: 4,
    },

    note: {
        color: '#92400E',
        lineHeight: 21,
        backgroundColor: '#FFFBEB',
        padding: 12,
        borderRadius: 10,
    },

    payButton: {
        backgroundColor: '#173F9A',
        padding: 17,
        alignItems: 'center',
        borderRadius: 13,
        marginTop: 2,
    },

    payButtonDisabled: {
        opacity: 0.55,
    },

    payButtonText: {
        color: '#FFFFFF',
        fontWeight: '800',
        fontSize: 16,
    },
});
