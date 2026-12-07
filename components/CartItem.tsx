
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { CartItem as CartItemType } from '../types';
import { formatUGX } from '../store/useCartStore';

interface Props {
    item: CartItemType;
    onUpdateQuantity: (id: string, quantity: number) => void;
    onRemove: (id: string) => void;
}

export function CartItem({
    item,
    onUpdateQuantity,
    onRemove,
}: Props) {
    const product = item.product;

    return (
        <View className="mb-2 flex-row items-center rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
            <View className="h-12 w-12 items-center justify-center rounded-lg bg-orange-50">
                {product.image ? (
                    <Text
                        className="text-center text-xs font-bold text-orange-700"
                        numberOfLines={2}
                    >
                        {product.name.slice(0, 3).toUpperCase()}
                    </Text>
                ) : (
                    <Ionicons
                        name="cube-outline"
                        size={24}
                        color="#C2410C"
                    />
                )}
            </View>

            <View className="ml-3 flex-1">
                <Text
                    className="text-sm font-semibold text-gray-800"
                    numberOfLines={2}
                >
                    {product.name}
                </Text>

                <Text className="mt-0.5 font-bold text-orange-600">
                    {formatUGX(product.price)}
                </Text>

                <Text className="mt-0.5 text-xs text-gray-500">
                    {product.variant}
                </Text>
            </View>

            <View className="flex-row items-center rounded-full bg-gray-50">
                <TouchableOpacity
                    onPress={() =>
                        onUpdateQuantity(
                            product.id,
                            item.quantity - 1
                        )
                    }
                    className="h-8 w-8 items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${product.name} quantity`}
                >
                    <Ionicons
                        name="remove"
                        size={16}
                        color="#374151"
                    />
                </TouchableOpacity>

                <Text className="w-8 text-center font-semibold text-gray-800">
                    {item.quantity}
                </Text>

                <TouchableOpacity
                    onPress={() =>
                        onUpdateQuantity(
                            product.id,
                            item.quantity + 1
                        )
                    }
                    className="h-8 w-8 items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${product.name} quantity`}
                >
                    <Ionicons
                        name="add"
                        size={16}
                        color="#374151"
                    />
                </TouchableOpacity>
            </View>

            <TouchableOpacity
                onPress={() => onRemove(product.id)}
                className="ml-2 h-8 w-8 items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={`Remove ${product.name} from cart`}
            >
                <Ionicons
                    name="trash-outline"
                    size={18}
                    color="#EF4444"
                />
            </TouchableOpacity>
        </View>
    );
}
