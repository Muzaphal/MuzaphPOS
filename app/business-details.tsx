import React from "react";
import {
    ActivityIndicator,
    Alert,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../lib/supabase";

type BusinessDetails = {
    id: string;
    name: string;
    slug: string;
    status: string;
    created_at: string;
};

type OwnerDetails = {
    email: string | null;
    status: string | null;
    role: string | null;
};

export default function BusinessDetailsScreen() {
    const router = useRouter();
    const { businessId } = useLocalSearchParams<{
        businessId?: string;
    }>();

    const [business, setBusiness] =
        React.useState<BusinessDetails | null>(null);

    const [owner, setOwner] =
        React.useState<OwnerDetails | null>(null);

    const [loading, setLoading] = React.useState(true);

    React.useEffect(() => {
        void loadBusiness();
    }, [businessId]);

    async function loadBusiness() {
        if (!businessId) {
            Alert.alert("Error", "Business ID is missing.");
            router.replace("/platform-admin");
            return;
        }

        setLoading(true);

        try {
            const { data, error } = await supabase.rpc(
                "get_platform_business_details"
            );

            console.log("DETAILS PARAM:", businessId);
            console.log("DETAILS RPC ERROR:", error);
            console.log("DETAILS RPC DATA:", JSON.stringify(data, null, 2));

            if (error) {
                throw error;
            }

            const businesses = (data ?? []) as {
                business_id: string;
                business_name: string;
                business_slug: string;
                business_created_at: string;
                business_status: string;
                owner_email: string | null;
                owner_membership_status: string | null;
            }[];

            console.log("LOOKING FOR BUSINESS:", businessId);

            const selectedBusiness = businesses.find(
                (item) => item.business_id === businessId
            );

            if (!selectedBusiness) {
                throw new Error(
                    "Business could not be found in the platform records."
                );
            }

            setBusiness({
                id: selectedBusiness.business_id,
                name: selectedBusiness.business_name,
                slug: selectedBusiness.business_slug,
                status: selectedBusiness.business_status,
                created_at: selectedBusiness.business_created_at,
            });

            setOwner({
                email: selectedBusiness.owner_email,
                status: selectedBusiness.owner_membership_status,
                role: "owner",
            });
        } catch (error) {
            console.error("Business details error:", error);

            Alert.alert(
                "Unable to load business",
                error instanceof Error
                    ? error.message
                    : "Something went wrong.",
                [
                    {
                        text: "OK",
                        onPress: () => router.replace("/platform-admin"),
                    },
                ]
            );
        } finally {
            setLoading(false);
        }
    }

    if (loading) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loading}>
                    <ActivityIndicator
                        size="large"
                        color="#7C3AED"
                    />
                    <Text style={styles.loadingText}>
                        Loading business...
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    if (!business) {
        return null;
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => router.back()}
                >
                    <Ionicons
                        name="arrow-back"
                        size={23}
                        color="#0F172A"
                    />
                </TouchableOpacity>

                <View>
                    <Text style={styles.headerTitle}>
                        Business Details
                    </Text>

                    <Text style={styles.headerSubtitle}>
                        Platform management
                    </Text>
                </View>
            </View>

            <ScrollView
                contentContainerStyle={styles.content}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.businessHero}>
                    <View style={styles.businessIcon}>
                        <Ionicons
                            name="business-outline"
                            size={32}
                            color="#7C3AED"
                        />
                    </View>

                    <Text style={styles.businessName}>
                        {business.name}
                    </Text>

                    <Text style={styles.businessSlug}>
                        {business.slug}
                    </Text>

                    <View
                        style={[
                            styles.statusBadge,
                            business.status === "active"
                                ? styles.activeBadge
                                : styles.inactiveBadge,
                        ]}
                    >
                        <Text
                            style={[
                                styles.statusText,
                                business.status === "active"
                                    ? styles.activeText
                                    : styles.inactiveText,
                            ]}
                        >
                            {business.status.toUpperCase()}
                        </Text>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>
                        Business Information
                    </Text>

                    <DetailRow
                        label="Business ID"
                        value={business.id}
                    />

                    <DetailRow
                        label="Business name"
                        value={business.name}
                    />

                    <DetailRow
                        label="Slug"
                        value={business.slug}
                    />

                    <DetailRow
                        label="Registered"
                        value={
                            business.created_at
                                ? new Date(
                                    business.created_at
                                ).toLocaleString()
                                : "Not available"
                        }
                    />

                    <DetailRow
                        label="Status"
                        value={business.status}
                    />
                </View>

                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>
                        Business Owner
                    </Text>

                    <DetailRow
                        label="Role"
                        value={owner?.role ?? "No owner"}
                    />

                    <DetailRow
                        label="Membership"
                        value={owner?.status ?? "Not available"}
                    />
                </View>

                <View style={styles.securityNotice}>
                    <Ionicons
                        name="shield-checkmark-outline"
                        size={23}
                        color="#2563EB"
                    />

                    <View style={styles.securityTextContainer}>
                        <Text style={styles.securityTitle}>
                            Tenant privacy protected
                        </Text>

                        <Text style={styles.securityText}>
                            Platform administration does not automatically
                            enter this business's POS or access its private
                            operational workspace.
                        </Text>
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

function DetailRow({
    label,
    value,
}: {
    label: string;
    value: string;
}) {
    return (
        <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{label}</Text>

            <Text
                selectable
                style={styles.detailValue}
            >
                {value}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: "#F8FAFC",
    },

    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 18,
        paddingVertical: 15,
        backgroundColor: "#FFFFFF",
        borderBottomWidth: 1,
        borderBottomColor: "#E2E8F0",
    },

    backButton: {
        width: 42,
        height: 42,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 10,
    },

    headerTitle: {
        fontSize: 20,
        fontWeight: "800",
        color: "#0F172A",
    },

    headerSubtitle: {
        marginTop: 2,
        fontSize: 13,
        color: "#64748B",
    },

    content: {
        padding: 18,
        paddingBottom: 40,
    },

    loading: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },

    loadingText: {
        marginTop: 12,
        color: "#64748B",
        fontSize: 14,
    },

    businessHero: {
        alignItems: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 18,
        padding: 24,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: "#E2E8F0",
    },

    businessIcon: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: "#F3E8FF",
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 12,
    },

    businessName: {
        fontSize: 24,
        fontWeight: "800",
        color: "#0F172A",
        textAlign: "center",
    },

    businessSlug: {
        marginTop: 5,
        fontSize: 14,
        color: "#64748B",
    },

    statusBadge: {
        marginTop: 14,
        paddingHorizontal: 13,
        paddingVertical: 6,
        borderRadius: 999,
    },

    activeBadge: {
        backgroundColor: "#DCFCE7",
    },

    inactiveBadge: {
        backgroundColor: "#FEE2E2",
    },

    statusText: {
        fontSize: 12,
        fontWeight: "800",
    },

    activeText: {
        color: "#166534",
    },

    inactiveText: {
        color: "#991B1B",
    },

    card: {
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        padding: 18,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: "#E2E8F0",
    },

    sectionTitle: {
        fontSize: 16,
        fontWeight: "800",
        color: "#0F172A",
        marginBottom: 14,
    },

    detailRow: {
        paddingVertical: 11,
        borderBottomWidth: 1,
        borderBottomColor: "#F1F5F9",
    },

    detailLabel: {
        fontSize: 12,
        fontWeight: "700",
        color: "#64748B",
        marginBottom: 4,
    },

    detailValue: {
        fontSize: 14,
        color: "#0F172A",
    },

    securityNotice: {
        flexDirection: "row",
        backgroundColor: "#EFF6FF",
        borderRadius: 15,
        padding: 16,
        borderWidth: 1,
        borderColor: "#BFDBFE",
    },

    securityTextContainer: {
        flex: 1,
        marginLeft: 12,
    },

    securityTitle: {
        fontSize: 14,
        fontWeight: "800",
        color: "#1E3A8A",
        marginBottom: 4,
    },

    securityText: {
        fontSize: 13,
        lineHeight: 19,
        color: "#1E40AF",
    },
});