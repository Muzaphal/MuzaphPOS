
import { createContext, useContext } from "react";

// Business-level roles.
export type BusinessRole =
    | "owner"
    | "admin"
    | "manager"
    | "cashier";

// A business workspace the signed-in user can access.
export type BusinessInfo = {
    id: string;
    name: string;
    slug: string;
};

// Authentication and business workspace context.
type AuthContextValue = {
    // Role in the currently selected business.
    role: BusinessRole | null;

    // Currently selected business workspace.
    business: BusinessInfo | null;

    // All business workspaces assigned to this user.
    businesses: BusinessInfo[];

    // Platform permissions are independent of business roles.
    isPlatformAdmin: boolean;

    // Switch to another assigned business workspace.
    switchBusiness: (businessId: string) => Promise<void>;

    // Recheck authentication, memberships and permissions.
    refreshRole: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue>({
    role: null,
    business: null,
    businesses: [],
    isPlatformAdmin: false,

    switchBusiness: async () => {
        throw new Error("Business switching is not available yet.");
    },

    refreshRole: async () => { },
});

export function useBusinessAuth() {
    return useContext(AuthContext);
}
