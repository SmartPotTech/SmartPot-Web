import {
    Download,
    GraduationCap,
    KeyRound,
    LogOut,
    Save,
    Trash2,
} from "lucide-solid";
import { createEffect, createSignal, Show } from "solid-js";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { PreferenceSelectors } from "../../components/ui/PreferenceControls";
import { TextField } from "../../components/ui/Field";
import { Alert } from "../../components/ui/Feedback";
import { usePageMeta } from "../../hooks/usePageMeta";
import { ApiError } from "../../lib/api/client";
import {
    connectionApi,
    cropApi,
    notificationApi,
    userApi,
} from "../../lib/api/services";
import { formatDateTime } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useAuth } from "../auth/AuthContext";
import { validateName, validatePassword } from "../auth/validation";
import { McpConnections } from "./McpConnections";
import { NotificationChannels } from "./NotificationChannels";

type Message = { tone: "success" | "danger"; text: string } | null;

export function ProfilePage() {
    usePageMeta(() => t("profile.title"));
    const auth = useAuth();
    const [name, setName] = createSignal(auth.user?.name ?? "");
    const [lastName, setLastName] = createSignal(auth.user?.lastName ?? "");
    const [profileMessage, setProfileMessage] = createSignal<Message>(null);
    const [current, setCurrent] = createSignal("");
    const [next, setNext] = createSignal("");
    const [passwordMessage, setPasswordMessage] = createSignal<Message>(null);
    const [busy, setBusy] = createSignal<string | null>(null);
    const [confirmDelete, setConfirmDelete] = createSignal(false);
    const [deleteError, setDeleteError] = createSignal<string | null>(null);
    const [downloading, setDownloading] = createSignal(false);
    const [cropCount, setCropCount] = createSignal(0);

    createEffect(() => {
        if (confirmDelete()) {
            cropApi
                ?.list?.()
                ?.then((c) => setCropCount(c?.length ?? 0))
                ?.catch(() => undefined);
        }
    });

    async function downloadAccountBackup() {
        setDownloading(true);
        try {
            const [userData, cropsData, connectionsData, notificationsData] =
                await Promise.all([
                    userApi.me().catch(() => auth.user),
                    cropApi.list().catch(() => []),
                    connectionApi.list().catch(() => []),
                    notificationApi.list(false).catch(() => []),
                ]);
            const backup = {
                exportedAt: new Date().toISOString(),
                user: userData,
                crops: cropsData,
                connections: connectionsData,
                notifications: notificationsData,
            };
            const blob = new Blob([JSON.stringify(backup, null, 2)], {
                type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `smartpot_account_${auth.user?.id || "backup"}.json`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } finally {
            setDownloading(false);
        }
    }

    async function saveProfile(event: SubmitEvent) {
        event.preventDefault();
        const invalid =
            validateName(name(), t("auth.firstNameNoun"), 40) ??
            validateName(lastName(), t("auth.lastNameNoun"), 60);
        if (invalid) {
            setProfileMessage({ tone: "danger", text: invalid });
            return;
        }
        setBusy("profile");
        try {
            auth.updateUser(
                await userApi.update({
                    name: name().trim(),
                    lastName: lastName().trim(),
                }),
            );
            setProfileMessage({ tone: "success", text: t("profile.updated") });
        } catch (caught) {
            setProfileMessage({
                tone: "danger",
                text:
                    caught instanceof ApiError
                        ? caught.message
                        : t("profile.saveFailed"),
            });
        } finally {
            setBusy(null);
        }
    }

    async function changePassword(event: SubmitEvent) {
        event.preventDefault();
        const invalid = validatePassword(next());
        if (!current() || invalid) {
            setPasswordMessage({
                tone: "danger",
                text: invalid ?? t("profile.currentRequired"),
            });
            return;
        }
        setBusy("password");
        try {
            await userApi.changePassword(current(), next());
            setCurrent("");
            setNext("");
            setPasswordMessage({
                tone: "success",
                text: t("profile.passwordUpdated"),
            });
        } catch (caught) {
            setPasswordMessage({
                tone: "danger",
                text:
                    caught instanceof ApiError
                        ? caught.message
                        : t("profile.changeFailed"),
            });
        } finally {
            setBusy(null);
        }
    }

    async function deleteAccount() {
        setBusy("delete");
        setDeleteError(null);
        try {
            await userApi.remove();
            auth.signOut("auth.accountDeleted");
        } catch (caught) {
            setBusy(null);
            setConfirmDelete(false);
            setDeleteError(
                caught instanceof ApiError
                    ? caught.message
                    : t("profile.deleteFailed"),
            );
        }
    }

    return (
        <div class="mx-auto max-w-2xl space-y-6">
            <div>
                <h1 class="text-3xl font-bold">{t("profile.title")}</h1>
                <p class="text-sm text-muted">
                    {t("profile.memberSince", {
                        email: auth.user?.email ?? "",
                        date: formatDateTime(auth.user?.createdAt),
                    })}
                </p>
            </div>

            <form onSubmit={saveProfile} class="card space-y-4 p-5" noValidate>
                <h2 class="text-lg font-semibold">
                    {t("profile.personalData")}
                </h2>
                <Show when={profileMessage()}>
                    {(msg) => <Alert tone={msg().tone}>{msg().text}</Alert>}
                </Show>
                <div class="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label={t("auth.firstName")}
                        value={name()}
                        onChange={(event) => setName(event.currentTarget.value)}
                    />
                    <TextField
                        label={t("auth.lastName")}
                        value={lastName()}
                        onChange={(event) =>
                            setLastName(event.currentTarget.value)
                        }
                    />
                </div>
                <Button
                    type="submit"
                    icon={<Save size={16} />}
                    loading={busy() === "profile"}
                >
                    {t("common.save")}
                </Button>
            </form>

            <section
                class="card space-y-4 p-5"
                aria-labelledby="preferences-title"
            >
                <div>
                    <h2 id="preferences-title" class="text-lg font-semibold">
                        {t("profile.preferences")}
                    </h2>
                    <p class="text-sm text-muted">
                        {t("profile.preferencesHint")}
                    </p>
                </div>
                <PreferenceSelectors />
            </section>

            <NotificationChannels />

            <McpConnections />

            <form
                onSubmit={changePassword}
                class="card space-y-4 p-5"
                noValidate
            >
                <h2 class="text-lg font-semibold">
                    {t("profile.changePassword")}
                </h2>
                <Show when={passwordMessage()}>
                    {(msg) => <Alert tone={msg().tone}>{msg().text}</Alert>}
                </Show>
                <TextField
                    label={t("profile.currentPassword")}
                    type="password"
                    autocomplete="current-password"
                    value={current()}
                    onChange={(event) => setCurrent(event.currentTarget.value)}
                />
                <TextField
                    label={t("profile.newPassword")}
                    type="password"
                    autocomplete="new-password"
                    value={next()}
                    hint={t("auth.passwordHint")}
                    onChange={(event) => setNext(event.currentTarget.value)}
                />
                <Button
                    type="submit"
                    icon={<KeyRound size={16} />}
                    loading={busy() === "password"}
                >
                    {t("profile.changePassword")}
                </Button>
            </form>

            <section class="card flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                    <h2 class="flex items-center gap-2 text-lg font-semibold">
                        <GraduationCap size={18} class="text-accent" />{" "}
                        {t("nav.learning")}
                    </h2>
                    <p class="text-sm text-muted">
                        {t("profile.learningHint")}
                    </p>
                </div>
                <a href="/app/learning">
                    <Button
                        variant="secondary"
                        icon={<GraduationCap size={16} />}
                    >
                        {t("profile.viewLearning")}
                    </Button>
                </a>
            </section>

            <section class="card flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                    <h2 class="text-lg font-semibold">
                        {t("profile.session")}
                    </h2>
                    <p class="text-sm text-muted">{t("profile.sessionHint")}</p>
                </div>
                <Button
                    variant="secondary"
                    icon={<LogOut size={16} />}
                    onClick={() => auth.signOut()}
                >
                    {t("nav.signOut")}
                </Button>
            </section>

            <section class="card border-danger-500/30 p-5">
                <h2 class="text-lg font-semibold text-danger-fg">
                    {t("profile.deleteAccount")}
                </h2>
                <p class="mt-1 text-sm text-muted">{t("profile.deleteHint")}</p>
                <Show when={deleteError()}>
                    <div class="mt-3">
                        <Alert tone="danger">{deleteError()}</Alert>
                    </div>
                </Show>
                <Button
                    variant="danger"
                    class="mt-4"
                    icon={<Trash2 size={16} />}
                    onClick={() => {
                        setDeleteError(null);
                        setConfirmDelete(true);
                    }}
                >
                    {t("profile.deleteMine")}
                </Button>
            </section>

            <Dialog
                open={confirmDelete()}
                title={t("profile.deleteTitle")}
                onClose={() => setConfirmDelete(false)}
                footer={
                    <>
                        <Button
                            variant="secondary"
                            onClick={() => setConfirmDelete(false)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            variant="danger"
                            loading={busy() === "delete"}
                            onClick={() => void deleteAccount()}
                        >
                            {t("profile.deleteConfirm")}
                        </Button>
                    </>
                }
            >
                <p class="mb-3 text-sm text-muted">{t("profile.deleteBody")}</p>

                <div class="mb-4 rounded-xl border border-danger-500/30 bg-danger-100/60 p-3.5 space-y-2 dark:bg-danger-100/40">
                    <p class="text-xs font-semibold text-danger-fg uppercase tracking-wide">
                        {t("profile.cascadeTitle")}
                    </p>
                    <ul class="list-disc list-inside space-y-1 text-xs text-muted">
                        <li>
                            {t("profile.cascadeCrops", { count: cropCount() })}
                        </li>
                        <li>{t("profile.cascadeReadings")}</li>
                        <li>{t("profile.cascadeCommands")}</li>
                        <li>{t("profile.cascadeNotifications")}</li>
                        <li>{t("profile.cascadeTelegram")}</li>
                        <li>{t("profile.cascadeMcp")}</li>
                    </ul>
                    <div class="pt-1">
                        <Button
                            variant="secondary"
                            size="sm"
                            icon={<Download size={14} />}
                            loading={downloading()}
                            onClick={() => void downloadAccountBackup()}
                        >
                            {downloading()
                                ? t("profile.downloadingBackup")
                                : t("profile.downloadBackup")}
                        </Button>
                    </div>
                </div>
            </Dialog>
        </div>
    );
}
