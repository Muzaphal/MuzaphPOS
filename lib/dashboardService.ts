import { supabase } from "./supabase";

export type CloudDashboardSale = {
    receipt_number: string;
    created_at: string;
    total: number | string;
};

export type CloudDashboardProduct = {
    id: string;
    stock: number;
    cost_price: number | string;
    low_stock_threshold: number;
};

/**
 * Load sales and active inventory for the currently
 * selected business workspace only.
 *
 * IMPORTANT:
 * The business ID is supplied by AuthContext.
 * We do NOT try to guess the business from the
 * authenticated user's email or memberships here.
 *
 * This allows the same owner email to safely work
 * with multiple businesses.
 */
export async function getCloudDashboardData(
    businessId: string,
) {
    const normalizedBusinessId =
        String(businessId ?? "").trim();

    if (!normalizedBusinessId) {
        throw new Error(
            "No business workspace is currently selected.",
        );
    }

    // Confirm there is still an authenticated session.
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error(
            "Please sign in to view your business dashboard.",
        );
    }

    /*
     * Verify that the authenticated user still has
     * active access to THIS business.
     *
     * This prevents the dashboard from querying a
     * business that is not assigned to the current user.
     */
    const { data: membership, error: membershipError } =
        await supabase
            .from("business_users")
            .select("business_id, role, status")
            .eq("business_id", normalizedBusinessId)
            .eq("user_id", user.id)
            .eq("status", "active")
            .maybeSingle();

    if (membershipError) {
        throw new Error(
            `Could not verify your business membership: ${membershipError.message}`,
        );
    }

    if (!membership) {
        throw new Error(
            "You do not have active access to this business.",
        );
    }

    /*
     * Confirm the business itself is active.
     */
    const { data: business, error: businessError } =
        await supabase
            .from("businesses")
            .select("id, name, slug, status")
            .eq("id", normalizedBusinessId)
            .maybeSingle();

    if (businessError) {
        throw new Error(
            `Could not verify the business: ${businessError.message}`,
        );
    }

    if (!business) {
        throw new Error(
            "The selected business could not be found.",
        );
    }

    if (business.status !== "active") {
        throw new Error(
            "This business is currently inactive.",
        );
    }

    /*
     * Load ONLY this business's sales and products.
     */
    const [salesResult, productsResult] =
        await Promise.all([
            supabase
                .from("sales")
                .select(
                    "receipt_number, created_at, total",
                )
                .eq(
                    "business_id",
                    normalizedBusinessId,
                )
                .order("created_at", {
                    ascending: false,
                }),

            supabase
                .from("products")
                .select(
                    "id, stock, cost_price, low_stock_threshold",
                )
                .eq(
                    "business_id",
                    normalizedBusinessId,
                )
                .eq("is_active", true),
        ]);

    if (salesResult.error) {
        throw new Error(
            `Could not load cloud sales: ${salesResult.error.message}`,
        );
    }

    if (productsResult.error) {
        throw new Error(
            `Could not load cloud inventory: ${productsResult.error.message}`,
        );
    }

    return {
        business: {
            id: business.id,
            name: business.name,
            slug: business.slug,
        },

        role: membership.role,

        sales:
            (salesResult.data ??
                []) as CloudDashboardSale[],

        products:
            (productsResult.data ??
                []) as CloudDashboardProduct[],
    };
}