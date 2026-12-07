
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

const STORAGE_KEY = "dar-paint-pos-storage";

export async function exportLocalBackup(): Promise<void> {
    const rawData = await AsyncStorage.getItem(STORAGE_KEY);

    if (!rawData) {
        throw new Error(
            "No saved POS data found under the expected storage key."
        );
    }

    // Validate that the saved value is readable JSON before exporting.
    const parsedData: unknown = JSON.parse(rawData);

    const backup = {
        exportedAt: new Date().toISOString(),
        storageKey: STORAGE_KEY,
        data: parsedData,
    };

    const json = JSON.stringify(backup, null, 2);
    const directory = FileSystem.cacheDirectory;

    if (!directory) {
        throw new Error("The device's temporary file directory is unavailable.");
    }

    const fileUri = `${directory}dar-paint-pos-backup-${Date.now()}.json`;

    await FileSystem.writeAsStringAsync(fileUri, json, {
        encoding: FileSystem.EncodingType.UTF8,
    });

    const canShare = await Sharing.isAvailableAsync();

    if (!canShare) {
        throw new Error(
            `Backup created at ${fileUri}, but sharing is unavailable on this device.`
        );
    }

    await Sharing.shareAsync(fileUri, {
        mimeType: "application/json",
        dialogTitle: "Save your Dar Paint POS backup",
        UTI: "public.json",
    });
}
