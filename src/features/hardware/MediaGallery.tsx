import { Download, Maximize2 } from "lucide-solid";
import { For, Show } from "solid-js";
import { CROP_TYPES } from "../../lib/catalog";
import { locale, t, type TranslationKey } from "../../lib/i18n";
import { useViewFormat } from "./hooks";
import {
    type CatalogPlan,
    type CatalogStill,
    type CatalogSystem,
    type CatalogVideo,
    clock,
    mediaUrl,
    pickStills,
    pickVideo,
    type VideoKind,
} from "./media";

const VIDEO_KINDS: VideoKind[] = ["ad", "assembly", "turntable"];

/** Videos, láminas y fotos del sistema elegido, más la unidad de control que comparten los cuatro. */
export function MediaGallery(props: {
    system: CatalogSystem;
    control: { plan: CatalogPlan | null; stills: CatalogStill[] };
}) {
    const format = useViewFormat();
    const videos = () =>
        VIDEO_KINDS.map((kind) =>
            pickVideo(props.system.videos, kind, format(), locale()),
        ).filter((video): video is CatalogVideo => video !== undefined);
    const name = () => props.system.name[locale()];

    return (
        <div class="flex flex-col gap-16">
            <Show when={videos().length > 0}>
                <section aria-labelledby="hw-videos">
                    <h3 id="hw-videos" class="reveal text-2xl font-bold">
                        {t("hardware.media.videos")}
                    </h3>
                    <ul
                        class="mt-6 grid gap-6"
                        classList={{
                            "md:grid-cols-2": format() === "desktop",
                            "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3":
                                format() === "mobile",
                        }}
                    >
                        <For each={videos()}>
                            {(video, index) => (
                                <li
                                    class="reveal"
                                    classList={{
                                        "md:col-span-2":
                                            format() === "desktop" &&
                                            index() === 0,
                                    }}
                                >
                                    <VideoCard video={video} />
                                </li>
                            )}
                        </For>
                    </ul>
                </section>
            </Show>

            <Show when={props.system.plan}>
                {(plan) => (
                    <section aria-labelledby="hw-plans">
                        <h3 id="hw-plans" class="reveal text-2xl font-bold">
                            {t("hardware.media.plans")}
                        </h3>
                        <PlanSheets plan={plan()} />
                    </section>
                )}
            </Show>

            <Show when={props.system.stills.length > 0}>
                <section aria-labelledby="hw-photos">
                    <h3 id="hw-photos" class="reveal text-2xl font-bold">
                        {t("hardware.media.photos")}
                    </h3>
                    <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <For each={pickStills(props.system.stills, format())}>
                            {(still) => (
                                <li class="reveal">
                                    <Photo
                                        still={still}
                                        alt={
                                            still.detail
                                                ? t(
                                                      "hardware.media.photoDetail",
                                                      {
                                                          system: name(),
                                                          detail: t(
                                                              `hardware.detail.${still.detail}` as TranslationKey,
                                                          ),
                                                      },
                                                  )
                                                : t("hardware.media.photoAlt", {
                                                      system: name(),
                                                      crop: still.crop
                                                          ? CROP_TYPES[
                                                                still.crop
                                                            ].label
                                                          : "",
                                                  })
                                        }
                                    />
                                </li>
                            )}
                        </For>
                    </ul>
                </section>
            </Show>

            <Show when={props.control.stills.length > 0 || props.control.plan}>
                <section aria-labelledby="hw-control" class="grid gap-6">
                    <div class="reveal max-w-2xl">
                        <h3 id="hw-control" class="text-2xl font-bold">
                            {t("hardware.media.controlTitle")}
                        </h3>
                        <p class="mt-2 text-muted">
                            {t("hardware.media.controlBody")}
                        </p>
                    </div>
                    <ul class="grid gap-4 sm:grid-cols-2">
                        <For each={props.control.stills}>
                            {(still) => (
                                <li class="reveal">
                                    <Photo
                                        still={still}
                                        alt={t(
                                            `hardware.media.control.${still.view ?? "closed"}` as TranslationKey,
                                        )}
                                    />
                                </li>
                            )}
                        </For>
                    </ul>
                    <Show when={props.control.plan}>
                        {(plan) => <PlanSheets plan={plan()} />}
                    </Show>
                </section>
            </Show>
        </div>
    );
}

function VideoCard(props: { video: CatalogVideo }) {
    const [width, height] = props.video.size;
    const title = () =>
        t(`hardware.media.kind.${props.video.kind}` as TranslationKey);
    // loading="lazy" en <video> difiere también el póster; donde no se admite, preload="none" evita bajar el video.
    const lazy = { loading: "lazy" } as Record<string, string>;
    return (
        <figure>
            <video
                {...lazy}
                controls
                playsinline
                preload="none"
                width={width}
                height={height}
                poster={mediaUrl(props.video.poster)}
                aria-label={title()}
                class="h-auto w-full rounded-2xl bg-leaf-950"
                classList={{
                    "mx-auto max-h-[80svh] w-auto": height > width,
                }}
            >
                <source src={mediaUrl(props.video.file)} type="video/mp4" />
            </video>
            <figcaption class="mt-3 flex items-baseline justify-between gap-4">
                <span class="font-semibold">{title()}</span>
                <span class="text-sm tabular-nums text-muted">
                    {t("hardware.media.duration", {
                        time: clock(props.video.duration),
                    })}
                </span>
            </figcaption>
        </figure>
    );
}

function PlanSheets(props: { plan: CatalogPlan }) {
    return (
        <div class="mt-6 grid gap-4">
            <ul class="grid gap-4 md:grid-cols-2">
                <For each={props.plan.pages}>
                    {(page, index) => (
                        <li class="reveal">
                            <a
                                href={mediaUrl(page.file)}
                                target="_blank"
                                rel="noopener"
                                class="group block overflow-hidden rounded-2xl border border-line bg-white"
                            >
                                <img
                                    src={mediaUrl(page.file)}
                                    width={page.size[0]}
                                    height={page.size[1]}
                                    loading="lazy"
                                    decoding="async"
                                    alt={t("hardware.media.planPage", {
                                        sheet: props.plan.sheet,
                                        page: index() + 1,
                                    })}
                                    class="h-auto w-full"
                                />
                            </a>
                        </li>
                    )}
                </For>
            </ul>
            <a
                href={mediaUrl(props.plan.pdf)}
                download=""
                class="reveal inline-flex h-11 w-fit items-center gap-2 rounded-xl bg-leaf-700 px-5 font-semibold text-white transition-colors hover:bg-leaf-800"
            >
                <Download size={18} aria-hidden="true" />
                {t("hardware.media.planPdf", { sheet: props.plan.sheet })}
            </a>
        </div>
    );
}

function Photo(props: { still: CatalogStill; alt: string }) {
    return (
        <figure class="relative">
            <img
                src={mediaUrl(props.still.file)}
                width={props.still.size[0]}
                height={props.still.size[1]}
                loading="lazy"
                decoding="async"
                alt={props.alt}
                class="h-auto w-full rounded-2xl bg-surface"
            />
            <a
                href={mediaUrl(props.still.original)}
                target="_blank"
                rel="noopener"
                aria-label={`${t("hardware.media.openOriginal")}: ${props.alt}`}
                class="touch-target absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-leaf-950/80 text-white transition-colors hover:bg-leaf-950"
            >
                <Maximize2 size={16} aria-hidden="true" />
            </a>
        </figure>
    );
}
