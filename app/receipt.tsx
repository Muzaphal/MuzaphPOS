
import React from "react";
import {
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { router } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
    formatUGX,
    useCartStore,
} from "../store/useCartStore";

import { useBusinessAuth } from "../lib/AuthContext";

const escapeHtml = (value: string) =>
    value.replace(/[&<>"']/g, (char) => {
        const entities: Record<string, string> = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[char];
    });

const formatQuantity = (quantity: number) =>
    Number(quantity.toFixed(3)).toString();

export default function ReceiptScreen() {
    const sale = useCartStore((state) => state.lastSale);
    const { business } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Business";

    const createHtml = () => {
        if (!sale || !businessId) {
            return "";
        }

        const rows = sale.items
            .map((item) => {
                const unit = item.unit?.trim() || "piece";
                const variant = item.variant?.trim() || "";

                return `
                    <tr>
                        <td>
                            ${escapeHtml(item.name)}
                            ${variant ? `<br/><small>${escapeHtml(variant)}</small>` : ""}
                        </td>
                        <td>${formatQuantity(item.quantity)} ${escapeHtml(unit)}</td>
                        <td>${formatUGX(item.price)}</td>
                        <td>${formatUGX(item.lineTotal)}</td>
                    </tr>
                `;
            })
            .join("");

        return `
            <!DOCTYPE html>
            <html>
                <head>
                    <meta name="viewport" content="width=device-width, initial-scale=1" />
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                            padding: 24px;
                            color: #111827;
                        }

                        h1 {
                            font-size: 22px;
                            margin-bottom: 4px;
                        }

                        .muted {
                            color: #6B7280;
                            font-size: 12px;
                        }

                        .center {
                            text-align: center;
                        }

                        .rule {
                            border-top: 1px dashed #9CA3AF;
                            margin: 16px 0;
                        }

                        table {
                            width: 100%;
                            border-collapse: collapse;
                            font-size: 11px;
                        }

                        th, td {
                            text-align: left;
                            padding: 8px 3px;
                            border-bottom: 1px solid #E5E7EB;
                        }

                        .totals {
                            margin-top: 16px;
                            margin-left: auto;
                            width: 100%;
                        }

                        .totals div {
                            display: flex;
                            justify-content: space-between;
                            margin: 8px 0;
                        }

                        .grand {
                            font-size: 18px;
                            font-weight: bold;
                        }
                    </style>
                </head>

                <body>
                    <div class="center">
                        <h1>${escapeHtml(businessName)}</h1>
                        <div class="muted">Sales receipt</div>
                    </div>

                    <div class="rule"></div>

                    <p>
                        <b>Receipt:</b> ${escapeHtml(sale.receiptNumber)}
                        <br/>
                        <b>Date:</b> ${escapeHtml(new Date(sale.createdAt).toLocaleString())}
                        <br/>
                        <b>Payment:</b> ${escapeHtml(sale.paymentMethod.replace("_", " ").toUpperCase())}
                    </p>

                    <table>
                        <thead>
                            <tr>
                                <th>Item</th>
                                <th>Qty</th>
                                <th>Price</th>
                                <th>Total</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${rows}
                        </tbody>
                    </table>

                    <div class="totals">
                        <div>
                            <span>Subtotal</span>
                            <span>${formatUGX(sale.subtotal)}</span>
                        </div>

                        <div>
                            <span>Discount</span>
                            <span>${formatUGX(sale.discount)}</span>
                        </div>

                        <div>
                            <span>Tax</span>
                            <span>${formatUGX(sale.tax)}</span>
                        </div>

                        <div class="grand">
                            <span>Total</span>
                            <span>${formatUGX(sale.total)}</span>
                        </div>

                        <div>
                            <span>Received</span>
                            <span>${formatUGX(sale.amountReceived)}</span>
                        </div>

                        <div>
                            <span>Change</span>
                            <span>${formatUGX(sale.change)}</span>
                        </div>
                    </div>

                    <div class="rule"></div>

                    <p class="center">
                        Thank you for shopping with ${escapeHtml(businessName)}.
                    </p>
                </body>
            </html>
        `;
    };

    const printReceipt = async () => {
        if (!sale || !businessId) {
            Alert.alert(
                "Receipt unavailable",
                "A completed sale and active business are required.",
            );
            return;
        }

        try {
            const html = createHtml();

            if (!html) {
                Alert.alert("Receipt unavailable", "Unable to generate the receipt.");
                return;
            }

            await Print.printAsync({ html });
        } catch {
            Alert.alert("Print unavailable", "Unable to open the print dialog.");
        }
    };

    const sharePdf = async () => {
        if (!sale || !businessId) {
            Alert.alert(
                "Receipt unavailable",
                "A completed sale and active business are required.",
            );
            return;
        }

        try {
            const html = createHtml();

            if (!html) {
                Alert.alert("PDF failed", "Unable to generate the receipt PDF.");
                return;
            }

            const file = await Print.printToFileAsync({ html });

            const available = await Sharing.isAvailableAsync();

            if (!available) {
                Alert.alert(
                    "Sharing unavailable",
                    "PDF sharing is not supported on this device.",
                );
                return;
            }

            await Sharing.shareAsync(file.uri, {
                mimeType: "application/pdf",
                dialogTitle: `Share ${businessName} receipt`,
                UTI: "com.adobe.pdf",
            });
        } catch {
            Alert.alert("PDF failed", "Unable to create or share the receipt PDF.");
        }
    };

    if (!sale || !businessId) {
        return (
            <View style={styles.empty}>
                <Text style={styles.title}>
                    {!sale ? "No receipt available" : "Business not selected"}
                </Text>

                <Text style={styles.muted}>
                    {!sale
                        ? "Complete a sale first. Receipts are currently kept in app memory."
                        : "The active business could not be identified, so this receipt cannot be generated."}
                </Text>

                <Pressable
                    style={styles.button}
                    onPress={() => router.replace("/")}
                >
                    <Text style={styles.buttonText}>
                        Return to products
                    </Text>
                </Pressable>
            </View>
        );
    }

    return (
        <ScrollView
            style={styles.screen}
            contentContainerStyle={styles.content}
        >
            <View style={styles.success}>
                <Text style={styles.check}>✓</Text>

                <Text style={styles.successTitle}>
                    Sale completed
                </Text>

                <Text style={styles.muted}>
                    Receipt #{sale.receiptNumber}
                </Text>
            </View>

            <View style={styles.paper}>
                <Text style={styles.brand}>{businessName}</Text>

                <Text style={styles.subtitle}>SALES RECEIPT</Text>

                <Text style={styles.muted}>
                    {new Date(sale.createdAt).toLocaleString()}
                </Text>

                <Text style={styles.muted}>
                    Receipt: {sale.receiptNumber}
                </Text>

                <View style={styles.divider} />

                {sale.items.map((item, index) => {
                    const unit = item.unit?.trim() || "piece";
                    const variant = item.variant?.trim() || "";

                    return (
                        <View
                            key={`${item.productId}-${index}`}
                            style={styles.line}
                        >
                            <View style={styles.itemInfo}>
                                <Text style={styles.itemName}>
                                    {item.name}
                                </Text>

                                {!!variant && (
                                    <Text style={styles.variant}>
                                        {variant}
                                    </Text>
                                )}

                                <Text style={styles.muted}>
                                    {formatQuantity(item.quantity)} {unit}
                                    {" × "}
                                    {formatUGX(item.price)}
                                </Text>
                            </View>

                            <Text style={styles.lineTotal}>
                                {formatUGX(item.lineTotal)}
                            </Text>
                        </View>
                    );
                })}

                <View style={styles.divider} />

                <View style={styles.row}>
                    <Text>Subtotal</Text>
                    <Text>{formatUGX(sale.subtotal)}</Text>
                </View>

                <View style={styles.row}>
                    <Text>Discount</Text>
                    <Text>{formatUGX(sale.discount)}</Text>
                </View>

                <View style={styles.row}>
                    <Text>Tax</Text>
                    <Text>{formatUGX(sale.tax)}</Text>
                </View>

                <View style={styles.row}>
                    <Text style={styles.totalLabel}>TOTAL</Text>
                    <Text style={styles.total}>
                        {formatUGX(sale.total)}
                    </Text>
                </View>

                <View style={styles.row}>
                    <Text>Payment</Text>
                    <Text>
                        {sale.paymentMethod.replace("_", " ").toUpperCase()}
                    </Text>
                </View>

                <View style={styles.row}>
                    <Text>Received</Text>
                    <Text>{formatUGX(sale.amountReceived)}</Text>
                </View>

                <View style={styles.row}>
                    <Text>Change</Text>
                    <Text>{formatUGX(sale.change)}</Text>
                </View>

                <Text style={styles.thanks}>
                    Thank you for shopping with us!
                </Text>
            </View>

            <Pressable
                style={styles.button}
                onPress={printReceipt}
            >
                <Text style={styles.buttonText}>Print receipt</Text>
            </Pressable>

            <Pressable
                style={styles.secondaryButton}
                onPress={sharePdf}
            >
                <Text style={styles.secondaryText}>
                    Export / share PDF
                </Text>
            </Pressable>

            <Pressable
                style={styles.newSale}
                onPress={() => router.replace("/")}
            >
                <Text style={styles.newSaleText}>
                    Start a new sale
                </Text>
            </Pressable>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: "#F4F6FA",
    },
    content: {
        padding: 16,
        paddingBottom: 40,
    },
    success: {
        alignItems: "center",
        marginVertical: 16,
    },
    check: {
        width: 52,
        height: 52,
        lineHeight: 52,
        textAlign: "center",
        overflow: "hidden",
        borderRadius: 26,
        backgroundColor: "#DCFCE7",
        color: "#15803D",
        fontSize: 29,
        fontWeight: "800",
    },
    successTitle: {
        fontSize: 24,
        fontWeight: "800",
        marginTop: 10,
        color: "#111827",
    },
    paper: {
        backgroundColor: "#FFFFFF",
        padding: 20,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#E5E7EB",
    },
    brand: {
        textAlign: "center",
        fontSize: 20,
        fontWeight: "900",
        color: "#173F9A",
    },
    subtitle: {
        textAlign: "center",
        fontWeight: "700",
        marginTop: 5,
        marginBottom: 10,
    },
    muted: {
        color: "#6B7280",
        fontSize: 12,
        marginTop: 5,
    },
    divider: {
        borderTopWidth: 1,
        borderStyle: "dashed",
        borderColor: "#D1D5DB",
        marginVertical: 15,
    },
    line: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginVertical: 8,
        gap: 10,
    },
    itemInfo: {
        flex: 1,
    },
    itemName: {
        fontWeight: "700",
        color: "#111827",
    },
    variant: {
        color: "#475569",
        fontSize: 12,
        marginTop: 3,
    },
    lineTotal: {
        fontWeight: "700",
        color: "#111827",
    },
    row: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginVertical: 7,
        gap: 10,
    },
    totalLabel: {
        fontSize: 16,
        fontWeight: "800",
    },
    total: {
        fontSize: 18,
        fontWeight: "900",
        color: "#173F9A",
    },
    thanks: {
        textAlign: "center",
        marginTop: 22,
        fontWeight: "600",
    },
    button: {
        backgroundColor: "#173F9A",
        padding: 16,
        borderRadius: 12,
        alignItems: "center",
        marginTop: 16,
    },
    buttonText: {
        color: "#FFFFFF",
        fontWeight: "800",
    },
    secondaryButton: {
        borderWidth: 1,
        borderColor: "#173F9A",
        padding: 15,
        borderRadius: 12,
        alignItems: "center",
        marginTop: 10,
    },
    secondaryText: {
        color: "#173F9A",
        fontWeight: "800",
    },
    newSale: {
        padding: 16,
        alignItems: "center",
    },
    newSaleText: {
        fontWeight: "700",
        color: "#374151",
    },
    empty: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        padding: 24,
        backgroundColor: "#F4F6FA",
    },
    title: {
        fontSize: 23,
        fontWeight: "800",
        textAlign: "center",
    },
});
