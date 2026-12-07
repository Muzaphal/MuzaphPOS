
import { ScrollView, TouchableOpacity, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category } from '../types';

interface Props {
    categories: Category[];
    selected: string;
    onSelect: (id: string) => void;
}

export function CategoryTabs({
    categories,
    selected,
    onSelect,
}: Props) {
    return (
        <View className="bg-white py-3">
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                    paddingHorizontal: 16,
                    paddingVertical: 4,
                    alignItems: 'center',
                }}
            >
                {categories.map((cat) => {
                    const isActive = selected === cat.id;

                    return (
                        <TouchableOpacity
                            key={cat.id}
                            onPress={() => onSelect(cat.id)}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`${cat.name} category`}
                            accessibilityState={{ selected: isActive }}
                            style={{
                                minHeight: 46,
                                minWidth: 94,
                                paddingHorizontal: 16,
                                marginRight: 10,
                                borderRadius: 14,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: isActive ? '#1D4ED8' : '#F8FAFC',
                                borderWidth: 1,
                                borderColor: isActive ? '#1D4ED8' : '#E2E8F0',
                            }}
                        >
                            <Ionicons
                                name={cat.icon as any}
                                size={19}
                                color={isActive ? '#FFFFFF' : '#334155'}
                            />

                            <Text
                                numberOfLines={1}
                                style={{
                                    marginLeft: 8,
                                    fontSize: 14,
                                    fontWeight: isActive ? '700' : '600',
                                    color: isActive ? '#FFFFFF' : '#334155',
                                }}
                            >
                                {cat.name}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>
        </View>
    );
}
