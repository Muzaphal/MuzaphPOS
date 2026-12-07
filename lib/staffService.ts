import { supabase } from "./supabase";

export type StaffRole = "manager" | "cashier";
export type StaffStatus = "active" | "inactive" | "terminated";

export type CreateStaffInput = {
    name: string;
    username: string;
    password: string;
    role: StaffRole;
};

export type CreatedStaff = {
    id: string;
    name: string;
    username: string;
    role: StaffRole;
};

export type StaffMember = {
    id: string;
    name: string;
    username: string;
    role: StaffRole;
    status: StaffStatus;
    created_at: string;
};

type ServiceResponse<T> = {
    success?: boolean;
    error?: string;
    message?: string;
    employee?: T;
    employees?: T[];
};

/**
 * Staff accounts use an internal email identity because Supabase Auth
 * requires unique email identities.
 *
 * The real business owner/user never sees this email.
 *
 * IMPORTANT:
 * The business ID is included so the backend can create a completely
 * separate staff identity for each MUZAPH business.
 */
export function usernameToStaffEmail(
    username: string,
    businessId: string,
): string {
    const cleanUsername = username.trim().toLowerCase();
    const cleanBusinessId = businessId.trim();

    return `${cleanUsername}-${cleanBusinessId}@staff.muzaph.internal`;
}

/**
 * Get the currently authenticated user's active business.
 *
 * This prevents staff operations from accidentally falling back to
 * Dar Paint or another hard-coded tenant.
 */
async function getActiveBusinessId(): Promise<string> {
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error(
            "Please sign in again before managing staff.",
        );
    }

    const { data: memberships, error: membershipError } =
        await supabase
            .from("business_users")
            .select("business_id, role, status")
            .eq("user_id", user.id)
            .eq("status", "active");

    if (membershipError) {
        throw new Error(
            `Could not verify your business membership: ${membershipError.message}`,
        );
    }

    const activeMemberships = (memberships ?? []).filter(
        (membership) =>
            Boolean(membership.business_id) &&
            membership.status === "active",
    );

    if (activeMemberships.length === 0) {
        throw new Error(
            "Your account has no active business membership.",
        );
    }

    /**
     * The AuthContext already selects the active business in the app.
     *
     * For staffService, we use the first active membership only as a
     * safety fallback. The backend must still verify the business and
     * owner permissions from the authenticated session.
     */
    if (activeMemberships.length > 1) {
        throw new Error(
            "Multiple active businesses were found. Please select a business workspace before managing staff.",
        );
    }

    return activeMemberships[0].business_id;
}

async function callStaffService<T>(
    payload: Record<string, unknown>,
): Promise<ServiceResponse<T>> {
    const {
        data: { session },
        error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session) {
        throw new Error(
            "Please sign in again before managing staff.",
        );
    }

    const businessId = await getActiveBusinessId();

    const requestBody = {
        ...payload,
        businessId,
    };

    const { data, error } =
        await supabase.functions.invoke(
            "bright-worker",
            {
                body: requestBody,
            },
        );

    if (error) {
        const response = (
            error as {
                context?: Response;
            }
        ).context;

        if (
            response &&
            typeof response.json === "function"
        ) {
            try {
                const body = await response.json();

                if (
                    typeof body?.error === "string"
                ) {
                    throw new Error(body.error);
                }
            } catch (parseError) {
                if (
                    parseError instanceof Error &&
                    parseError.message !==
                    "Unexpected end of JSON input"
                ) {
                    throw parseError;
                }
            }
        }

        throw new Error(
            error.message ||
            "Unable to contact the staff service.",
        );
    }

    if (
        !data ||
        typeof data !== "object"
    ) {
        throw new Error(
            "The staff service returned an invalid response.",
        );
    }

    if (typeof data.error === "string") {
        throw new Error(data.error);
    }

    return data as ServiceResponse<T>;
}

export async function createStaff(
    input: CreateStaffInput,
): Promise<CreatedStaff> {
    const name = input.name.trim();
    const username =
        input.username.trim().toLowerCase();

    if (!name || name.length > 100) {
        throw new Error(
            "Enter a name between 1 and 100 characters.",
        );
    }

    if (
        !/^[a-z0-9._-]{3,30}$/.test(username)
    ) {
        throw new Error(
            "Username must be 3–30 characters using lowercase letters, numbers, dots, underscores or hyphens.",
        );
    }

    if (
        input.password.length < 12 ||
        input.password.length > 128
    ) {
        throw new Error(
            "Password must be between 12 and 128 characters.",
        );
    }

    const businessId =
        await getActiveBusinessId();

    const result =
        await callStaffService<CreatedStaff>({
            action: "create",
            businessId,
            name,
            username,
            email: usernameToStaffEmail(
                username,
                businessId,
            ),
            password: input.password,
            role: input.role,
        });

    if (
        !result.success ||
        !result.employee
    ) {
        throw new Error(
            result.error ||
            "Could not create the staff account.",
        );
    }

    return result.employee;
}

export async function listStaff(): Promise<
    StaffMember[]
> {
    const businessId =
        await getActiveBusinessId();

    const result =
        await callStaffService<StaffMember>({
            action: "list",
            businessId,
        });

    if (
        !result.success ||
        !Array.isArray(result.employees)
    ) {
        throw new Error(
            result.error ||
            "Could not load staff.",
        );
    }

    return result.employees;
}

export async function updateStaff(
    userId: string,
    input: {
        name?: string;
        role?: StaffRole;
    },
): Promise<void> {
    const name = input.name?.trim();

    if (
        name !== undefined &&
        (!name || name.length > 100)
    ) {
        throw new Error(
            "Name must be between 1 and 100 characters.",
        );
    }

    if (
        input.role !== undefined &&
        input.role !== "manager" &&
        input.role !== "cashier"
    ) {
        throw new Error(
            "Choose manager or cashier.",
        );
    }

    if (
        name === undefined &&
        input.role === undefined
    ) {
        throw new Error(
            "Provide a name or role to update.",
        );
    }

    const businessId =
        await getActiveBusinessId();

    const result =
        await callStaffService<never>({
            action: "update",
            businessId,
            userId,
            ...(name !== undefined
                ? { name }
                : {}),
            ...(input.role !== undefined
                ? { role: input.role }
                : {}),
        });

    if (!result.success) {
        throw new Error(
            result.error ||
            "Could not update staff details.",
        );
    }
}

export async function resetStaffPassword(
    userId: string,
    password: string,
): Promise<void> {
    if (
        password.length < 12 ||
        password.length > 128
    ) {
        throw new Error(
            "Password must be between 12 and 128 characters.",
        );
    }

    const businessId =
        await getActiveBusinessId();

    const result =
        await callStaffService<never>({
            action: "reset_password",
            businessId,
            userId,
            password,
        });

    if (!result.success) {
        throw new Error(
            result.error ||
            "Could not reset the password.",
        );
    }
}

export async function setStaffStatus(
    userId: string,
    status: StaffStatus,
): Promise<void> {
    const businessId =
        await getActiveBusinessId();

    const result =
        await callStaffService<never>({
            action: "set_status",
            businessId,
            userId,
            status,
        });

    if (!result.success) {
        throw new Error(
            result.error ||
            "Could not change staff status.",
        );
    }
}