import { View, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface Props {
    value: string;
    onChangeText: (text: string) => void;
}

export function SearchBar({ value, onChangeText }: Props) {
    return (
        <View className="flex-row items-center bg-white rounded-xl px-4 py-3 mx-3 shadow-sm border border-gray-100">
            <Ionicons name="search" size={20} color="#9ca3af" />
            <TextInput
                className="flex-1 ml-3 text-gray-800 text-base"
                placeholder="Search products..."
                placeholderTextColor="#9ca3af"
                value={value}
                onChangeText={onChangeText}
            />
        </View>
    );
}