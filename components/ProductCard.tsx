
import {
    Image,
    TouchableOpacity,
    Text,
    View,
    StyleSheet,
} from 'react-native';

import type { Product } from '../types';

interface Props {
    product: Product;
    onPress: (product: Product) => void;
}

const formatUGX = (amount: number) =>
    `UGX ${Math.round(amount).toLocaleString('en-UG')}`;

export function ProductCard({ product, onPress }: Props) {
    const isOutOfStock = product.stock <= 0;

    const variant = product.variant?.trim() || '';
    const unit = product.unit?.trim() || '';

    const productDescription = [variant, unit]
        .filter(Boolean)
        .join(' · ');

    const stockDescription = unit
        ? `${product.stock} ${unit} in stock`
        : `${product.stock} in stock`;

    const accessibilityDescription = [
        product.name,
        variant,
        unit,
        formatUGX(product.price),
        isOutOfStock ? 'Out of stock' : stockDescription,
    ]
        .filter(Boolean)
        .join(', ');

    return (
        <TouchableOpacity
            onPress={() => onPress(product)}
            disabled={isOutOfStock}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={accessibilityDescription}
            style={[
                styles.card,
                isOutOfStock && styles.disabledCard,
            ]}
        >
            {/* Product image */}
            <View style={styles.imageContainer}>
                <Image
                    source={product.image}
                    style={styles.productImage}
                    resizeMode="contain"
                    accessibilityLabel={product.name}
                />

                {/* Variant and unit badge */}
                {!!productDescription && (
                    <View style={styles.variantBadge}>
                        <Text
                            style={styles.variantText}
                            numberOfLines={1}
                        >
                            {productDescription}
                        </Text>
                    </View>
                )}

                {/* Stock indicator */}
                <View
                    style={[
                        styles.stockBadge,
                        isOutOfStock
                            ? styles.outOfStockBadge
                            : styles.inStockBadge,
                    ]}
                >
                    <View
                        style={[
                            styles.stockDot,
                            {
                                backgroundColor: isOutOfStock
                                    ? '#DC2626'
                                    : '#16A34A',
                            },
                        ]}
                    />

                    <Text
                        style={[
                            styles.stockText,
                            {
                                color: isOutOfStock
                                    ? '#B91C1C'
                                    : '#166534',
                            },
                        ]}
                    >
                        {isOutOfStock
                            ? 'Out of stock'
                            : stockDescription}
                    </Text>
                </View>
            </View>

            {/* Product information */}
            <View style={styles.details}>
                <Text
                    style={styles.productName}
                    numberOfLines={2}
                >
                    {product.name}
                </Text>

                <Text
                    style={styles.category}
                    numberOfLines={1}
                >
                    {product.category}
                </Text>

                <View style={styles.bottomRow}>
                    <View style={styles.priceContainer}>
                        <Text style={styles.priceLabel}>
                            Selling price
                        </Text>

                        <Text
                            style={styles.price}
                            adjustsFontSizeToFit
                            numberOfLines={1}
                        >
                            {formatUGX(product.price)}
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.addButton,
                            isOutOfStock && styles.disabledAddButton,
                        ]}
                    >
                        <Text style={styles.addButtonText}>
                            +
                        </Text>
                    </View>
                </View>
            </View>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    card: {
        flex: 1,
        minWidth: 0,
        margin: 6,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#E5EAF1',
        overflow: 'hidden',
        elevation: 2,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 5,
    },

    disabledCard: {
        opacity: 0.65,
    },

    imageContainer: {
        height: 145,
        backgroundColor: '#F8FAFC',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 10,
        position: 'relative',
    },

    productImage: {
        width: '100%',
        height: '100%',
    },

    variantBadge: {
        position: 'absolute',
        left: 8,
        top: 8,
        maxWidth: '75%',
        backgroundColor: '#DCFCE7',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 9,
        elevation: 3,
    },

    variantText: {
        color: '#166534',
        fontSize: 12,
        fontWeight: '900',
        letterSpacing: 0.3,
    },

    stockBadge: {
        position: 'absolute',
        top: 8,
        right: 8,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 20,
        maxWidth: '55%',
    },

    inStockBadge: {
        backgroundColor: '#DCFCE7',
    },

    outOfStockBadge: {
        backgroundColor: '#FEE2E2',
    },

    stockDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        marginRight: 5,
    },

    stockText: {
        fontSize: 10,
        fontWeight: '700',
    },

    details: {
        paddingHorizontal: 12,
        paddingTop: 11,
        paddingBottom: 12,
    },

    productName: {
        fontSize: 15,
        fontWeight: '700',
        color: '#172554',
        lineHeight: 20,
        minHeight: 40,
    },

    category: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 7,
    },

    bottomRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        marginTop: 12,
    },

    priceContainer: {
        flex: 1,
        minWidth: 0,
    },

    priceLabel: {
        fontSize: 10,
        color: '#64748B',
        marginBottom: 3,
    },

    price: {
        fontSize: 15,
        fontWeight: '800',
        color: '#1D4ED8',
    },

    addButton: {
        width: 34,
        height: 34,
        marginLeft: 5,
        borderRadius: 10,
        backgroundColor: '#1D4ED8',
        alignItems: 'center',
        justifyContent: 'center',
    },

    disabledAddButton: {
        backgroundColor: '#94A3B8',
    },

    addButtonText: {
        fontSize: 25,
        lineHeight: 29,
        color: '#FFFFFF',
        fontWeight: '500',
    },
});
