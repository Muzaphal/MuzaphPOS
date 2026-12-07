
import { supabase } from "./supabase";
import type { CompletedSale } from "../types";

export async function saveSaleToCloud(sale: CompletedSale) {
    const { data, error } = await supabase.rpc("complete_pos_sale", {
        p_receipt_number: sale.receiptNumber,
        p_subtotal: sale.subtotal,
        p_discount: sale.discount,
        p_tax: sale.tax,
        p_total: sale.total,
        p_payment_method: sale.paymentMethod,
        p_amount_received: sale.amountReceived,
        p_change_amount: sale.change,

        p_items: sale.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            sku: item.sku ?? null,
            variant: item.variant ?? "",
            unit: item.unit ?? "piece",
            price: item.price,
            quantity: item.quantity,
            lineTotal: item.lineTotal,
        })),
    });

    if (error) {
        console.error("Cloud checkout error:", error);

        throw new Error(
            `Cloud checkout failed: ${error.message}`
        );
    }

    return data;
}
