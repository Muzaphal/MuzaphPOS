
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const backupPath = "./dar-paint-pos-backup.json";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseKey) {
    throw new Error(
        "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local"
    );
}

if (!fs.existsSync(backupPath)) {
    throw new Error(`Backup file not found: ${backupPath}`);
}

const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
const sales = backup?.data?.state?.salesHistory;

if (!Array.isArray(sales)) {
    throw new Error(
        "Could not find an array at data.state.salesHistory. No data imported."
    );
}

if (sales.length === 0) {
    throw new Error("salesHistory is empty. No data imported.");
}

const seen = new Set();

for (const sale of sales) {
    if (
        !sale ||
        typeof sale.receiptNumber !== "string" ||
        !sale.receiptNumber.trim() ||
        !sale.createdAt ||
        !Array.isArray(sale.items) ||
        !Number.isFinite(Number(sale.total))
    ) {
        throw new Error(
            "A sale is missing required fields. No data imported."
        );
    }

    if (seen.has(sale.receiptNumber)) {
        throw new Error(
            `Duplicate receipt in backup: ${sale.receiptNumber}. No data imported.`
        );
    }

    seen.add(sale.receiptNumber);

    if (Number.isNaN(Date.parse(sale.createdAt))) {
        throw new Error(
            `Invalid date for receipt ${sale.receiptNumber}. No data imported.`
        );
    }
}

const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
    },
});

const rows = sales.map((sale) => ({
    receipt_number: sale.receiptNumber,
    created_at: sale.createdAt,
    subtotal: Number(sale.subtotal ?? 0),
    discount: Number(sale.discount ?? 0),
    tax: Number(sale.tax ?? 0),
    total: Number(sale.total),
    payment_method: sale.paymentMethod ?? null,
    amount_received: Number(sale.amountReceived ?? 0),
    change_amount: Number(sale.change ?? 0),
    items: sale.items,
    raw_data: sale,
    imported_from_local: true,
}));

console.log(`Backup contains ${rows.length} sales.`);
console.log(
    `Backup sales total: UGX ${rows.reduce(
        (sum, sale) => sum + sale.total,
        0
    ).toLocaleString("en-UG")}`
);

const { error } = await supabase
    .from("sales")
    .upsert(rows, {
        onConflict: "receipt_number",
        ignoreDuplicates: true,
    });

if (error) {
    throw new Error(`Supabase import failed: ${error.message}`);
}

// Read back the matching receipts to verify the import.
// Existing receipts are not duplicated because receipt_number is unique.
const receiptNumbers = rows.map((sale) => sale.receipt_number);
const verified = [];

for (let i = 0; i < receiptNumbers.length; i += 100) {
    const batch = receiptNumbers.slice(i, i + 100);

    const { data, error: readError } = await supabase
        .from("sales")
        .select("receipt_number,total")
        .in("receipt_number", batch);

    if (readError) {
        throw new Error(`Verification failed: ${readError.message}`);
    }

    verified.push(...(data ?? []));
}

const expectedTotal = rows.reduce((sum, sale) => sum + sale.total, 0);
const verifiedTotal = verified.reduce(
    (sum, sale) => sum + Number(sale.total),
    0
);

console.log("\nImport verification");
console.log(`Sales in backup: ${rows.length}`);
console.log(`Matching receipts in Supabase: ${verified.length}`);
console.log(`Backup total: UGX ${expectedTotal.toLocaleString("en-UG")}`);
console.log(
    `Verified total for matching receipts: UGX ${verifiedTotal.toLocaleString("en-UG")}`
);

if (verified.length !== rows.length) {
    throw new Error(
        "Not all receipts were found in Supabase. Check the results before continuing."
    );
}

console.log(
    "\nAll backup receipts are present in Supabase. Existing receipts were not duplicated."
);
