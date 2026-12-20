import { useSearchParams } from "@solidjs/router";
import { createResource, For, type JSX, Show } from "solid-js";
import { Button } from "../../components/ui/Button";
import { usePageMeta } from "../../hooks/usePageMeta";
import { CROP_FORMS, CROP_TYPES } from "../../lib/catalog";
import { locale, t } from "../../lib/i18n";
import { MediaGallery } from "./MediaGallery";
import { ModeViewer } from "./ModeViewer";
import {
    type Catalog,
    type CatalogSystem,
    fetchJson,
    mediaConfigured,
    mediaUrl,
} from "./media";
import { ScrollStory } from "./ScrollStory";

export function HardwarePage() {
    usePageMeta(() => t("hardware.metaTitle"), {
        description: () => t("hardware.description"),
    });
    const configured = mediaConfigured();
    const [catalog, { refetch }] = createResource(
        () => configured || undefined,
        () => fetchJson<Catalog>(mediaUrl("web/catalog.json")),
    );

    return (
        <Show
            when={configured}
            fallback={<Notice text={t("hardware.notConfigured")} />}
        >
            <Show
                when={!catalog.error}
                fallback={
                    <Notice text={t("hardware.loadFailed")}>
                        <Button variant="secondary" onClick={() => refetch()}>
                            {t("common.retry")}
                        </Button>
                    </Notice>
                }
            >
                <Show
                    when={catalog()}
                    fallback={
                        <div
                            class="min-h-[60svh] bg-leaf-950"
                            aria-busy="true"
                        />
                    }
                >
                    {(data) => <Hardware catalog={data()} />}
                </Show>
            </Show>
        </Show>
    );
}

function Notice(props: { text: string; children?: JSX.Element }) {
    return (
        <section class="bg-leaf-950 text-white">
            <div class="mx-auto flex min-h-[50svh] max-w-6xl flex-col justify-end gap-6 px-4 pt-14 pb-12 md:px-6">
                <h1 class="text-4xl font-bold md:text-5xl">
                    {t("hardware.heroTitle")}
                </h1>
                <p role="status" class="max-w-[52ch] text-lg text-leaf-100">
                    {props.text}
                </p>
                <Show when={props.children}>
                    <div class="w-fit">{props.children}</div>
                </Show>
            </div>
        </section>
    );
}

function Hardware(props: { catalog: Catalog }) {
    const [params, setParams] = useSearchParams<{ system?: string }>();
    const system = (): CatalogSystem => {
        const wanted = params.system?.toLowerCase();
        return (
            props.catalog.systems.find((item) => item.key === wanted) ??
            (props.catalog.systems[0] as CatalogSystem)
        );
    };
    const hero = () => {
        const current = system();
        const spin = current.crops
            .map((crop) => current.spin[crop])
            .find(Boolean);
        return spin
            ? {
                  src: mediaUrl(`${spin.dir}/00.webp`),
                  width: spin.size[0],
                  height: spin.size[1],
              }
            : undefined;
    };

    return (
        <>
            {/* Portada: texto y selector a un lado, el sistema al otro. El código del sistema y la foto se mueven a
                distinto ritmo al bajar (paralaje solo con CSS, quieto si se prefiere menos movimiento). */}
            <section class="hw-hero relative overflow-clip bg-leaf-950 text-white">
                <p
                    aria-hidden="true"
                    translate="no"
                    class="hw-layer hw-layer-back pointer-events-none absolute -bottom-6 left-0 font-display text-[22vw] leading-none font-bold whitespace-nowrap text-leaf-900 select-none md:text-[16vw]"
                >
                    {system().code}
                </p>
                <div class="relative mx-auto grid max-w-6xl gap-8 px-4 pt-14 pb-12 md:grid-cols-12 md:px-6 md:pb-20">
                    <div class="md:col-span-6 md:pt-6">
                        <p class="text-sm font-semibold tracking-wide text-leaf-500 uppercase">
                            {t("hardware.eyebrow")}
                        </p>
                        <h1 class="mt-3 max-w-[16ch] text-4xl leading-[1.05] font-bold text-balance md:text-5xl">
                            {t("hardware.heroTitle")}
                        </h1>
                        <p class="mt-6 max-w-[46ch] text-lg text-leaf-100">
                            {t("hardware.heroBody")}
                        </p>
                        <p class="mt-3 max-w-[46ch] text-sm text-leaf-100/90">
                            {t("hardware.renderNote")}
                        </p>
                        <fieldset class="mt-8">
                            <legend class="text-sm font-semibold text-leaf-100">
                                {t("hardware.pickSystem")}
                            </legend>
                            <div class="mt-3 grid grid-cols-2 gap-2">
                                <For each={props.catalog.systems}>
                                    {(item) => (
                                        <label
                                            class="cursor-pointer rounded-xl border px-3 py-3 transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-leaf-300"
                                            classList={{
                                                "border-leaf-500 bg-leaf-900":
                                                    system().code === item.code,
                                                "border-leaf-800 hover:border-leaf-600":
                                                    system().code !== item.code,
                                            }}
                                        >
                                            <input
                                                type="radio"
                                                name="hw-system"
                                                value={item.key}
                                                checked={
                                                    system().code === item.code
                                                }
                                                onChange={() =>
                                                    setParams(
                                                        { system: item.key },
                                                        { replace: true },
                                                    )
                                                }
                                                class="sr-only"
                                            />
                                            <span class="block font-semibold">
                                                {CROP_FORMS[item.form].label}
                                            </span>
                                            <span class="mt-0.5 block text-sm text-leaf-100">
                                                {item.crops
                                                    .map(
                                                        (crop) =>
                                                            CROP_TYPES[crop]
                                                                .label,
                                                    )
                                                    .join(", ")}
                                            </span>
                                        </label>
                                    )}
                                </For>
                            </div>
                        </fieldset>
                    </div>
                    <div class="flex items-end justify-center md:col-span-6">
                        <Show when={hero()} keyed>
                            {(image) => (
                                <img
                                    src={image.src}
                                    width={image.width}
                                    height={image.height}
                                    alt={system().name[locale()]}
                                    fetchpriority="high"
                                    class="hw-layer hw-layer-front h-auto max-h-[70svh] w-full max-w-[34rem] object-contain"
                                />
                            )}
                        </Show>
                    </div>
                </div>
            </section>

            <section
                aria-labelledby="hw-story"
                class="bg-leaf-950 pt-6 text-white"
            >
                <div class="mx-auto max-w-6xl px-4 pb-10 md:px-6">
                    <h2
                        id="hw-story"
                        class="reveal text-3xl font-bold md:text-4xl"
                    >
                        {t("hardware.story.title")}
                    </h2>
                    <p class="reveal mt-4 max-w-[56ch] text-leaf-100">
                        {t("hardware.story.lead")}
                    </p>
                </div>
                <ScrollStory system={system()} />
            </section>

            <section aria-labelledby="hw-viewer" class="py-20 md:py-28">
                <div class="mx-auto max-w-6xl px-4 md:px-6">
                    <h2
                        id="hw-viewer"
                        class="reveal text-3xl font-bold md:text-4xl"
                    >
                        {t("hardware.viewer.title")}
                    </h2>
                    <p class="reveal mt-4 max-w-[56ch] text-muted">
                        {t("hardware.viewer.lead")}
                    </p>
                    <div class="mt-10">
                        <ModeViewer system={system()} />
                    </div>
                </div>
            </section>

            <Show when={props.catalog.lineup}>
                {(lineup) => (
                    <section class="hw-hero relative overflow-clip bg-surface">
                        <img
                            src={mediaUrl(lineup().file)}
                            width={lineup().size[0]}
                            height={lineup().size[1]}
                            loading="lazy"
                            decoding="async"
                            alt={t("hardware.media.lineup")}
                            class="hw-layer hw-layer-slow h-auto w-full"
                        />
                    </section>
                )}
            </Show>

            <section aria-labelledby="hw-media" class="py-20 md:py-28">
                <div class="mx-auto max-w-6xl px-4 md:px-6">
                    <h2
                        id="hw-media"
                        class="reveal text-3xl font-bold md:text-4xl"
                    >
                        {t("hardware.media.title")}
                    </h2>
                    <p class="reveal mt-4 max-w-[56ch] text-muted">
                        {t("hardware.media.lead", {
                            system: system().name[locale()],
                        })}
                    </p>
                    <div class="mt-10">
                        <MediaGallery
                            system={system()}
                            control={props.catalog.control}
                        />
                    </div>
                </div>
            </section>
        </>
    );
}

export default HardwarePage;
