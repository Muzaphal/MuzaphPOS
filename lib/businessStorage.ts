import AsyncStorage from "@react-native-async-storage/async-storage";

const LEGACY_STORAGE_KEY = "dar-paint-pos-storage";
const STORAGE_PREFIX = "dar-paint-pos-storage:";

let activeStorageKey: string | null = null;

export function getBusinessStorageKey(businessId: string): string {
    if (!businessId?.trim()) {
        throw new Error("A valid business ID is required for local storage.");
    }

    return `${STORAGE_PREFIX}${businessId}`;
}

export async function prepareBusinessStorage(
    businessId: string
): Promise<string> {
    const businessStorageKey = getBusinessStorageKey(businessId);

    // Preserve existing Dar Paint local data.
    if (businessId === "e303b585-0cc7-4c1a-ae31-319bd820b289") {
        const existingBusinessData =
            await AsyncStorage.getItem(businessStorageKey);

        const legacyData =
            await AsyncStorage.getItem(LEGACY_STORAGE_KEY);

        if (existingBusinessData === null && legacyData !== null) {
            await AsyncStorage.setItem(
                businessStorageKey,
                legacyData
            );
        }
    }

    return businessStorageKey;
}

// Select the storage destination after business authentication.
export function setActiveBusinessStorageKey(
    key: string | null
): void {
    activeStorageKey = key;
}

// Zustand uses this adapter. Its storage destination changes
// according to the authenticated business.
export const businessStorage = {
    getItem: async (_name: string): Promise<string | null> => {
        if (!activeStorageKey) {
            return null;
        }

        return AsyncStorage.getItem(activeStorageKey);
    },

    setItem: async (_name: string, value: string): Promise<void> => {
        if (!activeStorageKey) {
            return;
        }

        await AsyncStorage.setItem(activeStorageKey, value);
    },

    removeItem: async (_name: string): Promise<void> => {
        if (!activeStorageKey) {
            return;
        }

        await AsyncStorage.removeItem(activeStorageKey);
    },
};

export async function clearBusinessStorage(
    businessId: string
): Promise<void> {
    const key = getBusinessStorageKey(businessId);
    await AsyncStorage.removeItem(key);
}