import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useBusinessAuth } from "../../lib/AuthContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function TabLayout() {
    const { role } = useBusinessAuth();
    const insets = useSafeAreaInsets();

    const normalizedRole = role?.toLowerCase();
    const isCashier = normalizedRole === "cashier";

    /*
     * Keep the MUZAPH navigation above the phone's own
     * Android/iOS system navigation area.
     */
    const systemBottomInset = Math.max(insets.bottom, 8);

    /*
     * Height of the MUZAPH tab bar.
     */
    const tabBarHeight = 64;

    /*
     * Move the tab bar slightly closer to the bottom.
     *
     * Smaller value = lower tab bar.
     * Larger value = higher tab bar.
     */
    const tabBarBottom = systemBottomInset + 1;

    return (
        <Tabs
            screenOptions={{
                headerShown: false,

                tabBarActiveTintColor: "#1D4ED8",
                tabBarInactiveTintColor: "#64748B",

                /*
                 * Floating MUZAPH navigation.
                 *
                 * The bottom spacing keeps it above the
                 * phone's Android/iOS system navigation area.
                 */
                tabBarStyle: {
                    position: "absolute",

                    left: 12,
                    right: 12,
                    bottom: tabBarBottom,

                    height: tabBarHeight,

                    backgroundColor: "#FFFFFF",

                    borderTopWidth: 1,
                    borderTopColor: "#E2E8F0",

                    borderRadius: 18,

                    elevation: 8,

                    shadowOpacity: 0.08,
                    shadowRadius: 6,
                    shadowOffset: {
                        width: 0,
                        height: -2,
                    },

                    paddingTop: 6,
                    paddingBottom: 6,
                },

                tabBarLabelStyle: {
                    fontSize: 11,
                    fontWeight: "600",
                    marginBottom: 0,
                },

                tabBarItemStyle: {
                    paddingVertical: 0,
                },
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: "Home",

                    tabBarIcon: ({ color, size }) => (
                        <Ionicons
                            name="home-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="pos"
                options={{
                    title: "POS",

                    tabBarIcon: ({ color, size }) => (
                        <Ionicons
                            name="cart-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="sales"
                options={{
                    title: "Sales",

                    tabBarIcon: ({ color, size }) => (
                        <Ionicons
                            name="receipt-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="credits"
                options={{
                    title: "Credits",

                    href: isCashier
                        ? null
                        : undefined,

                    tabBarIcon: ({ color, size }) => (
                        <Ionicons
                            name="people-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />

            <Tabs.Screen
                name="expenses"
                options={{
                    title: "Expenses",

                    href: isCashier
                        ? null
                        : undefined,

                    tabBarIcon: ({ color, size }) => (
                        <Ionicons
                            name="wallet-outline"
                            size={size}
                            color={color}
                        />
                    ),
                }}
            />
        </Tabs>
    );
}