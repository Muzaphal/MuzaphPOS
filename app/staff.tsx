import React, { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { Stack, useRouter } from "expo-router";

import { useBusinessAuth } from "../lib/AuthContext";
import {
    createStaff,
    listStaff,
    updateStaff,
    resetStaffPassword,
    setStaffStatus,
    type StaffMember,
    type StaffRole,
    type StaffStatus,
} from "../lib/staffService";

type EditorMode = "edit" | "password" | null;

export default function StaffScreen() {
    const router = useRouter();

    const {
        business,
        role: currentRole,
        isPlatformAdmin,
    } = useBusinessAuth();

    const businessId = business?.id ?? null;
    const businessName = business?.name ?? "Your business";

    const [checkingAccess, setCheckingAccess] = useState(true);
    const [isOwner, setIsOwner] = useState(false);

    const [staff, setStaff] = useState<StaffMember[]>([]);
    const [loadingStaff, setLoadingStaff] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [workingId, setWorkingId] = useState<string | null>(null);

    // Create form
    const [name, setName] = useState("");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState<StaffRole>("cashier");
    const [saving, setSaving] = useState(false);

    // Edit / password modal
    const [editorMode, setEditorMode] = useState<EditorMode>(null);
    const [selectedStaff, setSelectedStaff] =
        useState<StaffMember | null>(null);
    const [editName, setEditName] = useState("");
    const [editRole, setEditRole] = useState<StaffRole>("cashier");
    const [newPassword, setNewPassword] = useState("");
    const [savingEditor, setSavingEditor] = useState(false);

    /**
     * Load staff for the currently active business.
     *
     * The staffService is responsible for the actual database operation.
     * This screen never supplies or assumes a Dar Paint business ID.
     */
    const loadStaff = useCallback(
        async (showSpinner = true) => {
            if (!businessId || !isOwner) {
                setStaff([]);
                return;
            }

            if (showSpinner) {
                setLoadingStaff(true);
            }

            try {
                const members = await listStaff();
                setStaff(members);
            } catch (error) {
                Alert.alert(
                    "Could not load staff",
                    error instanceof Error
                        ? error.message
                        : "Please try again.",
                );
            } finally {
                setLoadingStaff(false);
                setRefreshing(false);
            }
        },
        [businessId, isOwner],
    );

    /**
     * The active business and role are already resolved by AuthContext.
     *
     * We deliberately do not look for "dar-paint" here.
     */
    useEffect(() => {
        let active = true;

        async function checkOwnerAccess() {
            try {
                if (isPlatformAdmin) {
                    if (active) {
                        setIsOwner(false);
                        setStaff([]);
                    }
                    return;
                }

                const allowed =
                    Boolean(businessId) && currentRole === "owner";

                if (active) {
                    setIsOwner(allowed);
                }

                if (allowed) {
                    await loadStaff();
                } else if (active) {
                    setStaff([]);
                }
            } catch (error) {
                console.error("Owner access check failed:", error);

                if (active) {
                    Alert.alert(
                        "Access check failed",
                        error instanceof Error
                            ? error.message
                            : "We could not verify your account.",
                    );
                    setIsOwner(false);
                }
            } finally {
                if (active) {
                    setCheckingAccess(false);
                }
            }
        }

        setCheckingAccess(true);
        void checkOwnerAccess();

        return () => {
            active = false;
        };
    }, [
        businessId,
        currentRole,
        isPlatformAdmin,
        loadStaff,
    ]);

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        void loadStaff(false);
    }, [loadStaff]);

    async function handleCreateStaff() {
        if (!businessId) {
            Alert.alert(
                "No business selected",
                "Please select an active business before creating a staff account.",
            );
            return;
        }

        if (!isOwner) {
            Alert.alert(
                "Owner access required",
                "Only the active owner of this business can manage staff accounts.",
            );
            return;
        }

        const cleanName = name.trim();
        const cleanUsername = username.trim().toLowerCase();

        if (!cleanName || !cleanUsername || !password) {
            Alert.alert(
                "Missing information",
                "Enter the employee's name, username and temporary password.",
            );
            return;
        }

        if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
            Alert.alert(
                "Invalid username",
                "Use 3–30 lowercase letters, numbers, dots, underscores or hyphens.",
            );
            return;
        }

        if (password.length < 12 || password.length > 128) {
            Alert.alert(
                "Invalid password",
                "Use a password between 12 and 128 characters.",
            );
            return;
        }

        setSaving(true);

        try {
            const employee = await createStaff({
                name: cleanName,
                username: cleanUsername,
                password,
                role,
            });

            setName("");
            setUsername("");
            setPassword("");
            setRole("cashier");

            await loadStaff(false);

            Alert.alert(
                "Staff account created",
                `Name: ${employee.name}\nUsername: ${employee.username}\nRole: ${employee.role}\n\nShare the temporary password securely.`,
            );
        } catch (error) {
            Alert.alert(
                "Could not create account",
                error instanceof Error
                    ? error.message
                    : "An unexpected error occurred.",
            );
        } finally {
            setSaving(false);
        }
    }

    function openEditor(
        member: StaffMember,
        mode: EditorMode,
    ) {
        setSelectedStaff(member);
        setEditName(member.name);
        setEditRole(member.role);
        setNewPassword("");
        setEditorMode(mode);
    }

    function closeEditor() {
        if (savingEditor) return;

        setEditorMode(null);
        setSelectedStaff(null);
        setNewPassword("");
    }

    async function handleSaveEdit() {
        if (!selectedStaff) return;

        if (!businessId || !isOwner) {
            Alert.alert(
                "Owner access required",
                "Only the active owner of this business can manage staff accounts.",
            );
            return;
        }

        const cleanName = editName.trim();

        if (!cleanName) {
            Alert.alert(
                "Name required",
                "Enter the employee's full name.",
            );
            return;
        }

        setSavingEditor(true);

        try {
            await updateStaff(selectedStaff.id, {
                name: cleanName,
                role: editRole,
            });

            setEditorMode(null);
            setSelectedStaff(null);

            await loadStaff(false);

            Alert.alert(
                "Staff updated",
                "The employee details were updated.",
            );
        } catch (error) {
            Alert.alert(
                "Update failed",
                error instanceof Error
                    ? error.message
                    : "Please try again.",
            );
        } finally {
            setSavingEditor(false);
        }
    }

    async function handleResetPassword() {
        if (!selectedStaff) return;

        if (!businessId || !isOwner) {
            Alert.alert(
                "Owner access required",
                "Only the active owner of this business can manage staff accounts.",
            );
            return;
        }

        if (
            newPassword.length < 12 ||
            newPassword.length > 128
        ) {
            Alert.alert(
                "Invalid password",
                "Use a password between 12 and 128 characters.",
            );
            return;
        }

        setSavingEditor(true);

        try {
            await resetStaffPassword(
                selectedStaff.id,
                newPassword,
            );

            setEditorMode(null);
            setSelectedStaff(null);
            setNewPassword("");

            Alert.alert(
                "Password reset",
                `The password for ${selectedStaff.username} has been reset. Share it securely.`,
            );
        } catch (error) {
            Alert.alert(
                "Password reset failed",
                error instanceof Error
                    ? error.message
                    : "Please try again.",
            );
        } finally {
            setSavingEditor(false);
        }
    }

    function confirmStatusChange(
        member: StaffMember,
        nextStatus: StaffStatus,
    ) {
        const messages: Record<StaffStatus, string> = {
            active: "This will reactivate the staff account.",
            inactive:
                "This will deactivate the account. The employee should no longer be allowed to work.",
            terminated:
                "This will terminate the account. Sales and receipts must remain available in your business records. This action cannot be reversed from this screen.",
        };

        Alert.alert(
            `${nextStatus === "active"
                ? "Reactivate"
                : nextStatus === "inactive"
                    ? "Deactivate"
                    : "Terminate"
            } account?`,
            `${member.name}\n\n${messages[nextStatus]}`,
            [
                {
                    text: "Cancel",
                    style: "cancel",
                },
                {
                    text:
                        nextStatus === "active"
                            ? "Reactivate"
                            : nextStatus === "inactive"
                                ? "Deactivate"
                                : "Terminate",
                    style:
                        nextStatus === "terminated"
                            ? "destructive"
                            : "default",
                    onPress: () => {
                        void applyStatusChange(
                            member,
                            nextStatus,
                        );
                    },
                },
            ],
        );
    }

    async function applyStatusChange(
        member: StaffMember,
        nextStatus: StaffStatus,
    ) {
        if (!businessId || !isOwner) {
            Alert.alert(
                "Owner access required",
                "Only the active owner of this business can manage staff accounts.",
            );
            return;
        }

        setWorkingId(member.id);

        try {
            await setStaffStatus(
                member.id,
                nextStatus,
            );

            await loadStaff(false);

            Alert.alert(
                "Account updated",
                `${member.name}'s account is now ${nextStatus}.`,
            );
        } catch (error) {
            Alert.alert(
                "Could not update account",
                error instanceof Error
                    ? error.message
                    : "Please try again.",
            );
        } finally {
            setWorkingId(null);
        }
    }

    const visibleStaff = staff.filter(
        (member) => member.status !== "terminated",
    );

    const activeCount = visibleStaff.filter(
        (member) => member.status === "active",
    ).length;

    const inactiveCount = visibleStaff.filter(
        (member) => member.status === "inactive",
    ).length;

    const terminatedCount = staff.filter(
        (member) => member.status === "terminated",
    ).length;

    if (checkingAccess) {
        return (
            <View style={styles.center}>
                <Stack.Screen
                    options={{ title: "Staff Management" }}
                />

                <ActivityIndicator
                    size="large"
                    color="#0F766E"
                />

                <Text style={styles.muted}>
                    Checking owner access...
                </Text>
            </View>
        );
    }

    if (!isOwner) {
        return (
            <View style={styles.center}>
                <Stack.Screen
                    options={{ title: "Staff Management" }}
                />

                <Text style={styles.deniedTitle}>
                    Owner access required
                </Text>

                <Text style={styles.muted}>
                    Only the active owner of the current business can
                    manage staff accounts.
                </Text>

                <TouchableOpacity
                    style={styles.primaryButton}
                    onPress={() => router.replace("/")}
                >
                    <Text style={styles.primaryButtonText}>
                        Return to dashboard
                    </Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <>
            <Stack.Screen
                options={{ title: "Staff Management" }}
            />

            <KeyboardAvoidingView
                style={styles.screen}
                behavior={
                    Platform.OS === "ios"
                        ? "padding"
                        : undefined
                }
            >
                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            tintColor="#0F766E"
                        />
                    }
                >
                    <Text style={styles.heading}>
                        Staff Management
                    </Text>

                    <Text style={styles.subtitle}>
                        {businessName} · Manage employee accounts and access
                    </Text>

                    <View style={styles.statsRow}>
                        <View style={styles.statCard}>
                            <Text style={styles.statNumber}>
                                {activeCount}
                            </Text>

                            <Text style={styles.statLabel}>
                                Active
                            </Text>
                        </View>

                        <View style={styles.statCard}>
                            <Text style={styles.statNumber}>
                                {inactiveCount}
                            </Text>

                            <Text style={styles.statLabel}>
                                Inactive
                            </Text>
                        </View>

                        <View style={styles.statCard}>
                            <Text style={styles.statNumber}>
                                {terminatedCount}
                            </Text>

                            <Text style={styles.statLabel}>
                                Terminated
                            </Text>
                        </View>
                    </View>

                    <View style={styles.card}>
                        <Text style={styles.sectionTitle}>
                            Create staff account
                        </Text>

                        <Text style={styles.sectionDescription}>
                            Create a separate login for each employee.
                        </Text>

                        <Text style={styles.label}>
                            Employee full name
                        </Text>

                        <TextInput
                            style={styles.input}
                            placeholder="e.g. Muzaphal Isa"
                            value={name}
                            onChangeText={setName}
                            autoCapitalize="words"
                            editable={!saving}
                        />

                        <Text style={styles.label}>
                            Username
                        </Text>

                        <TextInput
                            style={styles.input}
                            placeholder="e.g. muzaphal.isa"
                            value={username}
                            onChangeText={setUsername}
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!saving}
                        />

                        <Text style={styles.hint}>
                            Use 3–30 lowercase letters, numbers, dots,
                            underscores or hyphens.
                        </Text>

                        <Text style={styles.label}>
                            Temporary password
                        </Text>

                        <TextInput
                            style={styles.input}
                            placeholder="At least 12 characters"
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!saving}
                        />

                        <Text style={styles.label}>
                            Employee role
                        </Text>

                        <View style={styles.roleRow}>
                            {(
                                ["cashier", "manager"] as StaffRole[]
                            ).map((item) => (
                                <TouchableOpacity
                                    key={item}
                                    style={[
                                        styles.roleButton,
                                        role === item &&
                                        styles.roleSelected,
                                    ]}
                                    onPress={() =>
                                        setRole(item)
                                    }
                                    disabled={saving}
                                >
                                    <Text
                                        style={[
                                            styles.roleText,
                                            role === item &&
                                            styles.roleTextSelected,
                                        ]}
                                    >
                                        {item === "cashier"
                                            ? "Cashier"
                                            : "Manager"}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <TouchableOpacity
                            style={[
                                styles.primaryButton,
                                saving &&
                                styles.disabledButton,
                            ]}
                            onPress={handleCreateStaff}
                            disabled={saving}
                        >
                            {saving ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Text
                                    style={
                                        styles.primaryButtonText
                                    }
                                >
                                    + Create Staff Account
                                </Text>
                            )}
                        </TouchableOpacity>
                    </View>

                    <View style={styles.staffHeadingRow}>
                        <View style={styles.staffHeadingText}>
                            <Text style={styles.sectionTitle}>
                                Your staff
                            </Text>

                            <Text
                                style={
                                    styles.sectionDescription
                                }
                            >
                                {visibleStaff.length} account
                                {visibleStaff.length === 1
                                    ? ""
                                    : "s"} found
                            </Text>
                        </View>

                        <TouchableOpacity
                            style={styles.refreshButton}
                            onPress={() =>
                                void loadStaff()
                            }
                            disabled={loadingStaff}
                        >
                            <Text style={styles.refreshText}>
                                {loadingStaff
                                    ? "Loading..."
                                    : "Refresh"}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {loadingStaff &&
                        visibleStaff.length === 0 ? (
                        <View style={styles.loadingCard}>
                            <ActivityIndicator
                                size="large"
                                color="#0F766E"
                            />

                            <Text style={styles.muted}>
                                Loading staff accounts...
                            </Text>
                        </View>
                    ) : visibleStaff.length === 0 ? (
                        <View style={styles.emptyCard}>
                            <Text style={styles.emptyTitle}>
                                No staff accounts yet
                            </Text>

                            <Text style={styles.muted}>
                                Create your first cashier or manager
                                account above.
                            </Text>
                        </View>
                    ) : (
                        visibleStaff.map((member) => {
                            const isWorking =
                                workingId === member.id;

                            return (
                                <View
                                    key={member.id}
                                    style={styles.staffCard}
                                >
                                    <View
                                        style={
                                            styles.staffTopRow
                                        }
                                    >
                                        <View
                                            style={
                                                styles.avatar
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.avatarText
                                                }
                                            >
                                                {member.name
                                                    .trim()
                                                    .charAt(0)
                                                    .toUpperCase() ||
                                                    "S"}
                                            </Text>
                                        </View>

                                        <View
                                            style={
                                                styles.staffIdentity
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.staffName
                                                }
                                            >
                                                {member.name}
                                            </Text>

                                            <Text
                                                style={
                                                    styles.usernameText
                                                }
                                            >
                                                @{member.username}
                                            </Text>

                                            <Text
                                                style={
                                                    styles.createdText
                                                }
                                            >
                                                Added{" "}
                                                {formatDate(
                                                    member.created_at,
                                                )}
                                            </Text>
                                        </View>

                                        <View
                                            style={[
                                                styles.statusBadge,
                                                member.status ===
                                                    "active"
                                                    ? styles.activeBadge
                                                    : member.status ===
                                                        "inactive"
                                                        ? styles.inactiveBadge
                                                        : styles.terminatedBadge,
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.statusText,
                                                    member.status ===
                                                        "active"
                                                        ? styles.activeText
                                                        : member.status ===
                                                            "inactive"
                                                            ? styles.inactiveText
                                                            : styles.terminatedText,
                                                ]}
                                            >
                                                {member.status.toUpperCase()}
                                            </Text>
                                        </View>
                                    </View>

                                    <View
                                        style={
                                            styles.staffMetaRow
                                        }
                                    >
                                        <Text
                                            style={
                                                styles.metaLabel
                                            }
                                        >
                                            Role
                                        </Text>

                                        <Text
                                            style={
                                                styles.rolePill
                                            }
                                        >
                                            {member.role.toUpperCase()}
                                        </Text>
                                    </View>

                                    <View
                                        style={
                                            styles.actionGrid
                                        }
                                    >
                                        <TouchableOpacity
                                            style={
                                                styles.secondaryButton
                                            }
                                            onPress={() =>
                                                openEditor(
                                                    member,
                                                    "edit",
                                                )
                                            }
                                            disabled={
                                                isWorking ||
                                                member.status ===
                                                "terminated"
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.secondaryButtonText
                                                }
                                            >
                                                Edit details
                                            </Text>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                            style={
                                                styles.secondaryButton
                                            }
                                            onPress={() =>
                                                openEditor(
                                                    member,
                                                    "password",
                                                )
                                            }
                                            disabled={
                                                isWorking ||
                                                member.status ===
                                                "terminated"
                                            }
                                        >
                                            <Text
                                                style={
                                                    styles.secondaryButtonText
                                                }
                                            >
                                                Reset password
                                            </Text>
                                        </TouchableOpacity>
                                    </View>

                                    {isWorking ? (
                                        <View
                                            style={
                                                styles.workingRow
                                            }
                                        >
                                            <ActivityIndicator
                                                color="#0F766E"
                                            />

                                            <Text
                                                style={
                                                    styles.muted
                                                }
                                            >
                                                Updating account...
                                            </Text>
                                        </View>
                                    ) : member.status ===
                                        "active" ? (
                                        <View
                                            style={
                                                styles.actionGrid
                                            }
                                        >
                                            <TouchableOpacity
                                                style={
                                                    styles.warningButton
                                                }
                                                onPress={() =>
                                                    confirmStatusChange(
                                                        member,
                                                        "inactive",
                                                    )
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.warningButtonText
                                                    }
                                                >
                                                    Deactivate
                                                </Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={
                                                    styles.dangerButton
                                                }
                                                onPress={() =>
                                                    confirmStatusChange(
                                                        member,
                                                        "terminated",
                                                    )
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.dangerButtonText
                                                    }
                                                >
                                                    Terminate
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    ) : member.status ===
                                        "inactive" ? (
                                        <View
                                            style={
                                                styles.actionGrid
                                            }
                                        >
                                            <TouchableOpacity
                                                style={
                                                    styles.successButton
                                                }
                                                onPress={() =>
                                                    confirmStatusChange(
                                                        member,
                                                        "active",
                                                    )
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.successButtonText
                                                    }
                                                >
                                                    Reactivate
                                                </Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={
                                                    styles.dangerButton
                                                }
                                                onPress={() =>
                                                    confirmStatusChange(
                                                        member,
                                                        "terminated",
                                                    )
                                                }
                                            >
                                                <Text
                                                    style={
                                                        styles.dangerButtonText
                                                    }
                                                >
                                                    Terminate
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    ) : (
                                        <Text
                                            style={
                                                styles.terminatedNote
                                            }
                                        >
                                            This account is terminated
                                            and cannot be reactivated
                                            here. Historical sales and
                                            receipts should be retained.
                                        </Text>
                                    )}
                                </View>
                            );
                        })
                    )}

                    <View style={styles.noticeCard}>
                        <Text style={styles.noticeTitle}>
                            Important
                        </Text>

                        <Text style={styles.noticeText}>
                            Terminating a staff account must not delete
                            sales, receipts or other business records.
                            Make sure your database policies and sales
                            records preserve that history. Account status
                            checks must also be enforced by your server
                            and database policies, not only by this screen.
                        </Text>
                    </View>

                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => router.back()}
                    >
                        <Text style={styles.backText}>
                            Go back
                        </Text>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>

            <Modal
                visible={editorMode !== null}
                transparent
                animationType="slide"
                onRequestClose={closeEditor}
            >
                <KeyboardAvoidingView
                    style={styles.modalOverlay}
                    behavior={
                        Platform.OS === "ios"
                            ? "padding"
                            : undefined
                    }
                >
                    <View style={styles.modalCard}>
                        <ScrollView
                            keyboardShouldPersistTaps="handled"
                        >
                            <Text style={styles.modalTitle}>
                                {editorMode === "edit"
                                    ? "Edit staff details"
                                    : "Reset staff password"}
                            </Text>

                            <Text
                                style={
                                    styles.modalSubtitle
                                }
                            >
                                {selectedStaff?.name} · @
                                {selectedStaff?.username}
                            </Text>

                            {editorMode === "edit" ? (
                                <>
                                    <Text
                                        style={
                                            styles.label
                                        }
                                    >
                                        Full name
                                    </Text>

                                    <TextInput
                                        style={
                                            styles.input
                                        }
                                        value={editName}
                                        onChangeText={
                                            setEditName
                                        }
                                        placeholder="Employee full name"
                                        autoCapitalize="words"
                                        editable={
                                            !savingEditor
                                        }
                                    />

                                    <Text
                                        style={
                                            styles.label
                                        }
                                    >
                                        Role
                                    </Text>

                                    <View
                                        style={
                                            styles.roleRow
                                        }
                                    >
                                        {(
                                            [
                                                "cashier",
                                                "manager",
                                            ] as StaffRole[]
                                        ).map((item) => (
                                            <TouchableOpacity
                                                key={item}
                                                style={[
                                                    styles.roleButton,
                                                    editRole ===
                                                    item &&
                                                    styles.roleSelected,
                                                ]}
                                                onPress={() =>
                                                    setEditRole(
                                                        item,
                                                    )
                                                }
                                                disabled={
                                                    savingEditor
                                                }
                                            >
                                                <Text
                                                    style={[
                                                        styles.roleText,
                                                        editRole ===
                                                        item &&
                                                        styles.roleTextSelected,
                                                    ]}
                                                >
                                                    {item ===
                                                        "cashier"
                                                        ? "Cashier"
                                                        : "Manager"}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>

                                    <TouchableOpacity
                                        style={
                                            styles.primaryButton
                                        }
                                        onPress={
                                            handleSaveEdit
                                        }
                                        disabled={
                                            savingEditor
                                        }
                                    >
                                        {savingEditor ? (
                                            <ActivityIndicator color="#FFFFFF" />
                                        ) : (
                                            <Text
                                                style={
                                                    styles.primaryButtonText
                                                }
                                            >
                                                Save changes
                                            </Text>
                                        )}
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <>
                                    <Text
                                        style={
                                            styles.label
                                        }
                                    >
                                        New password
                                    </Text>

                                    <TextInput
                                        style={
                                            styles.input
                                        }
                                        value={
                                            newPassword
                                        }
                                        onChangeText={
                                            setNewPassword
                                        }
                                        placeholder="At least 12 characters"
                                        secureTextEntry
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        editable={
                                            !savingEditor
                                        }
                                    />

                                    <Text
                                        style={
                                            styles.hint
                                        }
                                    >
                                        Use a new password between
                                        12 and 128 characters. Share it
                                        with the employee securely.
                                    </Text>

                                    <TouchableOpacity
                                        style={
                                            styles.primaryButton
                                        }
                                        onPress={
                                            handleResetPassword
                                        }
                                        disabled={
                                            savingEditor
                                        }
                                    >
                                        {savingEditor ? (
                                            <ActivityIndicator color="#FFFFFF" />
                                        ) : (
                                            <Text
                                                style={
                                                    styles.primaryButtonText
                                                }
                                            >
                                                Reset password
                                            </Text>
                                        )}
                                    </TouchableOpacity>
                                </>
                            )}

                            <TouchableOpacity
                                style={
                                    styles.cancelButton
                                }
                                onPress={closeEditor}
                                disabled={
                                    savingEditor
                                }
                            >
                                <Text
                                    style={
                                        styles.cancelButtonText
                                    }
                                >
                                    Cancel
                                </Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </>
    );
}

function formatDate(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "date unavailable";
    }

    return date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: "#F3F6FA",
    },

    content: {
        padding: 18,
        paddingBottom: 44,
    },

    center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        backgroundColor: "#F3F6FA",
    },

    heading: {
        fontSize: 27,
        fontWeight: "800",
        color: "#14213D",
    },

    subtitle: {
        color: "#64748B",
        marginTop: 6,
        marginBottom: 20,
        lineHeight: 21,
    },

    statsRow: {
        flexDirection: "row",
        gap: 9,
        marginBottom: 20,
    },

    statCard: {
        flex: 1,
        paddingVertical: 15,
        paddingHorizontal: 8,
        backgroundColor: "#FFFFFF",
        borderRadius: 13,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        alignItems: "center",
    },

    statNumber: {
        fontSize: 24,
        fontWeight: "800",
        color: "#14213D",
    },

    statLabel: {
        fontSize: 12,
        color: "#64748B",
        marginTop: 3,
    },

    card: {
        backgroundColor: "#FFFFFF",
        padding: 18,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#E2E8F0",
        marginBottom: 25,
    },

    sectionTitle: {
        fontSize: 19,
        fontWeight: "800",
        color: "#14213D",
    },

    sectionDescription: {
        color: "#64748B",
        marginTop: 5,
        marginBottom: 8,
        lineHeight: 19,
        fontSize: 13,
    },

    label: {
        fontSize: 14,
        fontWeight: "700",
        color: "#334155",
        marginBottom: 8,
        marginTop: 14,
    },

    input: {
        backgroundColor: "#F8FAFC",
        borderColor: "#CBD5E1",
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 13,
        paddingVertical: 12,
        fontSize: 16,
        color: "#0F172A",
    },

    hint: {
        marginTop: 8,
        lineHeight: 19,
        color: "#64748B",
        fontSize: 12,
    },

    roleRow: {
        flexDirection: "row",
        gap: 10,
    },

    roleButton: {
        flex: 1,
        padding: 13,
        alignItems: "center",
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        backgroundColor: "#FFFFFF",
    },

    roleSelected: {
        backgroundColor: "#0F766E",
        borderColor: "#0F766E",
    },

    roleText: {
        color: "#334155",
        fontWeight: "700",
    },

    roleTextSelected: {
        color: "#FFFFFF",
    },

    primaryButton: {
        backgroundColor: "#0F766E",
        padding: 15,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        marginTop: 22,
        minHeight: 49,
    },

    disabledButton: {
        opacity: 0.65,
    },

    primaryButtonText: {
        color: "#FFFFFF",
        fontWeight: "800",
        fontSize: 15,
    },

    staffHeadingRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 12,
    },

    staffHeadingText: {
        flex: 1,
    },

    refreshButton: {
        paddingHorizontal: 13,
        paddingVertical: 9,
        borderRadius: 9,
        backgroundColor: "#DFF4F0",
    },

    refreshText: {
        color: "#0F766E",
        fontWeight: "800",
    },

    staffCard: {
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "#E2E8F0",
        borderRadius: 15,
        padding: 15,
        marginBottom: 13,
    },

    staffTopRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
    },

    avatar: {
        width: 43,
        height: 43,
        borderRadius: 14,
        backgroundColor: "#CCFBF1",
        alignItems: "center",
        justifyContent: "center",
    },

    avatarText: {
        color: "#0F766E",
        fontSize: 18,
        fontWeight: "800",
    },

    staffIdentity: {
        flex: 1,
    },

    staffName: {
        fontSize: 16,
        fontWeight: "800",
        color: "#14213D",
    },

    usernameText: {
        color: "#475569",
        marginTop: 3,
        fontSize: 13,
    },

    createdText: {
        color: "#94A3B8",
        marginTop: 5,
        fontSize: 11,
    },

    statusBadge: {
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 20,
        alignSelf: "flex-start",
    },

    activeBadge: {
        backgroundColor: "#DCFCE7",
    },

    inactiveBadge: {
        backgroundColor: "#FEF3C7",
    },

    terminatedBadge: {
        backgroundColor: "#FEE2E2",
    },

    statusText: {
        fontSize: 9,
        fontWeight: "900",
    },

    activeText: {
        color: "#166534",
    },

    inactiveText: {
        color: "#92400E",
    },

    terminatedText: {
        color: "#991B1B",
    },

    staffMetaRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: 15,
        marginBottom: 13,
    },

    metaLabel: {
        color: "#64748B",
        fontSize: 13,
    },

    rolePill: {
        overflow: "hidden",
        backgroundColor: "#EFF6FF",
        color: "#1D4ED8",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 7,
        fontSize: 11,
        fontWeight: "800",
    },

    actionGrid: {
        flexDirection: "row",
        gap: 9,
        marginTop: 9,
    },

    secondaryButton: {
        flex: 1,
        borderWidth: 1,
        borderColor: "#CBD5E1",
        backgroundColor: "#FFFFFF",
        paddingVertical: 11,
        paddingHorizontal: 6,
        borderRadius: 9,
        alignItems: "center",
    },

    secondaryButtonText: {
        color: "#334155",
        fontWeight: "700",
        fontSize: 12,
    },

    warningButton: {
        flex: 1,
        backgroundColor: "#FEF3C7",
        paddingVertical: 11,
        borderRadius: 9,
        alignItems: "center",
    },

    warningButtonText: {
        color: "#92400E",
        fontWeight: "800",
        fontSize: 12,
    },

    dangerButton: {
        flex: 1,
        backgroundColor: "#FEE2E2",
        paddingVertical: 11,
        borderRadius: 9,
        alignItems: "center",
    },

    dangerButtonText: {
        color: "#991B1B",
        fontWeight: "800",
        fontSize: 12,
    },

    successButton: {
        flex: 1,
        backgroundColor: "#DCFCE7",
        paddingVertical: 11,
        borderRadius: 9,
        alignItems: "center",
    },

    successButtonText: {
        color: "#166534",
        fontWeight: "800",
        fontSize: 12,
    },

    terminatedNote: {
        marginTop: 12,
        color: "#991B1B",
        fontSize: 12,
        lineHeight: 18,
    },

    workingRow: {
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
        marginTop: 14,
    },

    loadingCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 15,
        padding: 24,
        alignItems: "center",
    },

    emptyCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 15,
        padding: 24,
        alignItems: "center",
        borderWidth: 1,
        borderColor: "#E2E8F0",
    },

    emptyTitle: {
        color: "#14213D",
        fontSize: 16,
        fontWeight: "800",
    },

    noticeCard: {
        backgroundColor: "#FFF7ED",
        borderColor: "#FED7AA",
        borderWidth: 1,
        borderRadius: 12,
        padding: 14,
        marginTop: 10,
    },

    noticeTitle: {
        fontWeight: "800",
        color: "#9A3412",
        marginBottom: 5,
    },

    noticeText: {
        color: "#9A3412",
        fontSize: 12,
        lineHeight: 19,
    },

    backButton: {
        alignSelf: "center",
        padding: 14,
        marginTop: 8,
    },

    backText: {
        color: "#0F766E",
        fontWeight: "700",
    },

    muted: {
        color: "#64748B",
        textAlign: "center",
        marginTop: 10,
        lineHeight: 19,
    },

    deniedTitle: {
        fontSize: 21,
        fontWeight: "800",
        color: "#B91C1B",
        marginBottom: 10,
    },

    modalOverlay: {
        flex: 1,
        justifyContent: "center",
        padding: 20,
        backgroundColor: "rgba(15, 23, 42, 0.55)",
    },

    modalCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 18,
        padding: 20,
        maxHeight: "90%",
    },

    modalTitle: {
        fontSize: 21,
        fontWeight: "800",
        color: "#14213D",
    },

    modalSubtitle: {
        color: "#64748B",
        marginTop: 6,
        lineHeight: 20,
    },

    cancelButton: {
        alignItems: "center",
        padding: 14,
        marginTop: 6,
    },

    cancelButtonText: {
        color: "#475569",
        fontWeight: "800",
    },
});