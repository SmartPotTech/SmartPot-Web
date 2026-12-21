import {
    createEffect,
    createResource,
    createSignal,
    For,
    onCleanup,
    onMount,
    Show,
} from "solid-js";
import { formatNumber } from "../../lib/format";
import { locale, t, type TranslationKey } from "../../lib/i18n";
import { useNear, useReducedMotion, useViewFormat } from "./hooks";
import {
    actAt,
    type CatalogSystem,
    chapterAt,
    fetchJson,
    frameAt,
    framePair,
    loadOrder,
    mediaUrl,
    nearestLoaded,
    type ScrollSequence,
    springStep,
    stickyProgress,
    systemUrl,
} from "./media";

// Alto de la barra fija de la página (h-16): el escenario se pega justo debajo.
const HEADER = 64;
// Descargas simultáneas: suficientes para llenar la red sin acaparar las del resto de la página.
const PARALLEL = 6;
// Recorrido de scroll por cuadro, en svh: la historia completa dura unas cinco pantallas.
const TRAVEL_PER_FRAME = 3;
// Rigidez con la que la animación sigue al scroll (1/s): alcanza al dedo en algo menos de un segundo y, al soltar,
// sigue un poco y frena despacio, como si la arrastrara con peso.
const FOLLOW = 6;

/**
 * Historia del comercial ligada al scroll: el escenario queda fijo mientras la sección pasa y la animación sigue al
 * scroll con inercia, fundiendo cada cuadro con el siguiente en el lienzo. No secuestra el scroll (la página baja como siempre) y, con menos movimiento, se
 * reemplaza por un cuadro fijo por capítulo con su texto.
 */
export function ScrollStory(props: { system: CatalogSystem }) {
    const reduced = useReducedMotion();
    const format = useViewFormat();
    const { ref, near } = useNear();
    const path = () => {
        if (!near()) return undefined;
        const scroll = props.system.scroll;
        return scroll[format()] ?? scroll.desktop ?? scroll.mobile;
    };
    const [sequence] = createResource(path, (source) =>
        fetchJson<ScrollSequence>(mediaUrl(source)),
    );

    return (
        <div ref={ref}>
            <Show
                when={
                    Object.keys(props.system.scroll).length > 0 &&
                    !sequence.error
                }
                fallback={
                    <p class="mx-auto max-w-6xl px-4 text-muted md:px-6">
                        {t("hardware.story.unavailable")}
                    </p>
                }
            >
                <Show
                    when={sequence()}
                    keyed
                    fallback={<div class="h-[60svh]" />}
                >
                    {(data) => (
                        <Show
                            when={!reduced()}
                            fallback={<StillChapters data={data} />}
                        >
                            <Sequence data={data} />
                        </Show>
                    )}
                </Show>
            </Show>
        </div>
    );
}

function waitForImage(image: HTMLImageElement): Promise<void> {
    if (typeof image.decode === "function") return image.decode();
    return new Promise((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("image"));
    });
}

/** Dibuja un cuadro cubriendo el escenario sin deformarlo: el producto va centrado, así que el recorte cae en el fondo. */
function cover(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    width: number,
    height: number,
) {
    const scale = Math.max(
        width / image.naturalWidth,
        height / image.naturalHeight,
    );
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

function Sequence(props: { data: ScrollSequence }) {
    let section: HTMLElement | undefined;
    let canvas: HTMLCanvasElement | undefined;
    const count = props.data.frames.length;
    const images: HTMLImageElement[] = [];
    const ready = new Uint8Array(count);
    const [loaded, setLoaded] = createSignal(0);
    const [frame, setFrame] = createSignal(0);
    let cancelled = false;
    let raf = 0;

    // Descarga por saltos (un cuadro de cada ocho, luego los intermedios) con pocas peticiones a la vez.
    const order = loadOrder(count);
    let cursor = 0;
    const next = () => {
        if (cancelled || cursor >= order.length) return;
        const index = order[cursor++] ?? 0;
        const file = props.data.frames[index]?.file;
        if (!file) return next();
        const image = new Image();
        image.decoding = "async";
        image.src = systemUrl(props.data.code, file);
        waitForImage(image)
            .then(() => {
                if (cancelled) return;
                images[index] = image;
                ready[index] = 1;
                setLoaded((value) => value + 1);
            })
            .catch(() => undefined)
            .finally(next);
    };

    // Posición que se ve (fraccionaria, en cuadros) y su velocidad; el objetivo es el cuadro que pide el scroll.
    let position = 0;
    let velocity = 0;
    let target = 0;
    let last = 0;

    const draw = () => {
        if (!canvas?.isConnected) return;
        const pair = framePair(position, count);
        const base = nearestLoaded(pair.from, (i) => ready[i] === 1, count);
        const image = images[base];
        if (!image) return;
        let context: CanvasRenderingContext2D | null;
        try {
            context = canvas.getContext("2d");
        } catch {
            return;
        }
        if (!context) return;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const width = Math.round(canvas.clientWidth * ratio);
        const height = Math.round(canvas.clientHeight * ratio);
        if (width === 0 || height === 0) return;
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        context.globalAlpha = 1;
        cover(context, image, width, height);
        // Entre dos cuadros se funde el siguiente, así el movimiento no avanza a saltos de un cuadro.
        const following = images[pair.to];
        if (
            pair.mix > 0.01 &&
            base === pair.from &&
            ready[pair.to] === 1 &&
            following
        ) {
            context.globalAlpha = pair.mix;
            cover(context, following, width, height);
            context.globalAlpha = 1;
        }
    };

    const targetFrame = () => {
        if (!section) return target;
        const rect = section.getBoundingClientRect();
        const progress = stickyProgress(
            rect.top - HEADER,
            rect.height,
            window.innerHeight - HEADER,
        );
        return frameAt(progress, count);
    };

    // Un solo bucle por cuadro de pantalla mientras la animación se mueve; quieta, no gasta batería.
    const tick = (now: number) => {
        raf = 0;
        target = targetFrame();
        // Tras una pausa (sin scroll o con la pestaña oculta) el primer paso no arrastra el tiempo acumulado.
        const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
        last = now;
        [position, velocity] = springStep(
            position,
            velocity,
            target,
            dt,
            FOLLOW,
        );
        const settled =
            Math.abs(position - target) < 0.002 && Math.abs(velocity) < 0.02;
        if (settled) {
            position = target;
            velocity = 0;
            last = 0;
        }
        setFrame(Math.round(position));
        draw();
        if (!settled) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
        if (!raf) raf = requestAnimationFrame(tick);
    };

    onMount(() => {
        for (let lane = 0; lane < PARALLEL; lane++) next();
        // Al llegar (o al recargar a mitad de la sección) empieza en su cuadro, sin recorrer los anteriores.
        target = targetFrame();
        position = target;
        setFrame(target);
        draw();
        window.addEventListener("scroll", wake, { passive: true });
        window.addEventListener("resize", wake, { passive: true });
    });
    onCleanup(() => {
        cancelled = true;
        if (raf) cancelAnimationFrame(raf);
        window.removeEventListener("scroll", wake);
        window.removeEventListener("resize", wake);
    });

    // Cada cuadro que llega se dibuja si es el que se está mostrando o uno más cercano que el anterior.
    createEffect(() => {
        loaded();
        draw();
    });

    const activeAct = () => actAt(frame(), props.data.acts);
    const activeChapter = () => chapterAt(frame(), props.data.chapters);

    /** Lleva el scroll al comienzo de un capítulo; con menos movimiento, sin desplazamiento suave. */
    const goTo = (from: number) => {
        if (!section) return;
        const rect = section.getBoundingClientRect();
        const travel = rect.height - (window.innerHeight - HEADER);
        const progress = count > 1 ? from / (count - 1) : 0;
        const top = rect.top + window.scrollY - HEADER + progress * travel + 1;
        const smooth =
            typeof window.matchMedia === "function" &&
            !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    };

    return (
        <section
            ref={(element) => {
                section = element;
            }}
            aria-label={t("hardware.story.title")}
            class="relative"
            style={{ height: `calc(100svh + ${count * TRAVEL_PER_FRAME}svh)` }}
        >
            {/* Para lectores de pantalla, la historia es una lista ordenada; el lienzo y los rótulos son decorativos. */}
            <ol class="sr-only">
                <For each={props.data.acts}>
                    {(act) => (
                        <li>
                            {act[locale()].title}: {act[locale()].text}
                        </li>
                    )}
                </For>
            </ol>
            <div class="sticky top-16 h-[calc(100svh-4rem)] overflow-hidden bg-leaf-950">
                <canvas
                    ref={(element) => {
                        canvas = element;
                    }}
                    aria-hidden="true"
                    class="absolute inset-0 h-full w-full"
                />
                <div
                    aria-hidden="true"
                    class="pointer-events-none absolute inset-x-0 bottom-0 px-4 pb-8 md:px-10 md:pb-12"
                >
                    <div class="relative mx-auto max-w-6xl">
                        <For each={props.data.acts}>
                            {(act, index) => (
                                <div
                                    class="absolute bottom-0 left-0 max-w-md rounded-2xl bg-leaf-950/90 p-5 text-white transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] md:p-6"
                                    classList={{
                                        "opacity-100": activeAct() === index(),
                                        "translate-y-3 opacity-0":
                                            activeAct() !== index(),
                                    }}
                                >
                                    <p class="font-display text-2xl font-bold md:text-3xl">
                                        {act[locale()].title}
                                    </p>
                                    <p class="mt-2 text-leaf-100">
                                        {act[locale()].text}
                                    </p>
                                </div>
                            )}
                        </For>
                    </div>
                </div>
                <nav
                    aria-label={t("hardware.story.chapters")}
                    class="absolute top-1/2 right-3 hidden -translate-y-1/2 md:block"
                >
                    <ol class="flex flex-col gap-1">
                        <For each={props.data.chapters}>
                            {(chapter, index) => (
                                <li>
                                    <button
                                        type="button"
                                        onClick={() => goTo(chapter.from)}
                                        aria-current={
                                            activeChapter() === index()
                                                ? "step"
                                                : undefined
                                        }
                                        class="group flex items-center justify-end gap-2 rounded-lg px-2 py-1.5 text-right text-xs font-semibold text-leaf-100 transition-colors hover:text-white"
                                    >
                                        <span class="opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-[current=step]:opacity-100">
                                            {t(
                                                `hardware.story.chapter.${chapter.id}` as TranslationKey,
                                            )}
                                        </span>
                                        <span
                                            aria-hidden="true"
                                            class="h-2 w-2 rounded-full bg-leaf-100/40 group-aria-[current=step]:bg-leaf-500"
                                        />
                                    </button>
                                </li>
                            )}
                        </For>
                    </ol>
                </nav>
                <Show when={loaded() < count}>
                    <div class="absolute top-4 left-4 flex items-center gap-3 rounded-xl bg-leaf-950/90 px-3 py-2 text-xs text-leaf-100">
                        <span>
                            {t("hardware.story.loading", {
                                loaded: formatNumber(loaded(), 0),
                                total: formatNumber(count, 0),
                            })}
                        </span>
                        <progress
                            class="h-1.5 w-24 accent-leaf-500"
                            max={count}
                            value={loaded()}
                        />
                    </div>
                </Show>
            </div>
        </section>
    );
}

/** Versión quieta: un cuadro por capítulo, en el centro de su rótulo, con el texto al pie. */
function StillChapters(props: { data: ScrollSequence }) {
    const [width, height] = props.data.size;
    return (
        <ol class="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-2 md:px-6">
            <For each={props.data.acts}>
                {(act) => {
                    const middle = Math.round((act.from + act.to) / 2);
                    const file = () => props.data.frames[middle]?.file ?? "";
                    return (
                        <li>
                            <figure>
                                <img
                                    src={systemUrl(props.data.code, file())}
                                    width={width}
                                    height={height}
                                    loading="lazy"
                                    decoding="async"
                                    alt=""
                                    class="h-auto w-full rounded-2xl bg-leaf-950"
                                />
                                <figcaption class="mt-3">
                                    <span class="block font-display text-xl font-bold">
                                        {act[locale()].title}
                                    </span>
                                    <span class="text-muted">
                                        {act[locale()].text}
                                    </span>
                                </figcaption>
                            </figure>
                        </li>
                    );
                }}
            </For>
        </ol>
    );
}
