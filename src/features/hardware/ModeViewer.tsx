import {
    createEffect,
    createMemo,
    createResource,
    createSignal,
    createUniqueId,
    For,
    on,
    onCleanup,
    Show,
} from "solid-js";
import { ACTUATORS, METRICS } from "../../lib/catalog";
import { locale, t, type TranslationKey } from "../../lib/i18n";
import { useNear } from "./hooks";
import {
    type CatalogSystem,
    fetchJson,
    groupParts,
    type Manifest,
    type ModeSequence,
    mediaUrl,
    PART_KINDS,
    type Part,
    type PartKind,
    spinFrame,
    systemUrl,
    VIEW_MODES,
    type ViewMode,
} from "./media";

// Color de cada tipo de pieza: entradas en verde, control y datos en azul, salidas en ámbar, estructura neutra.
const KIND_DOT: Record<PartKind, string> = {
    sensor: "bg-leaf-500",
    controller: "bg-water-500",
    actuator: "bg-sun-500",
    structure: "bg-clay-500",
};

/** Visor de giro de 360° con tres vistas y puntos por pieza; sin visor publicado, solo la lista de piezas. */
export function ModeViewer(props: { system: CatalogSystem }) {
    const { ref, near } = useNear();
    const [modes] = createResource(
        () => (near() && props.system.modes ? props.system.modes : undefined),
        (path) => fetchJson<ModeSequence>(mediaUrl(path)),
    );
    // Sin visor (o si falla) la lista de piezas sale del manifiesto del sistema.
    const [manifest] = createResource(
        () =>
            near() && (!props.system.modes || modes.error)
                ? props.system.manifest
                : undefined,
        (path) => fetchJson<Manifest>(mediaUrl(path)),
    );

    return (
        <div ref={ref}>
            <Show
                when={modes()}
                keyed
                fallback={
                    <div class="grid gap-8 md:grid-cols-12">
                        <p class="text-muted md:col-span-7">
                            <Show
                                when={!props.system.modes || modes.error}
                                fallback={
                                    <span class="block aspect-[4/5] rounded-2xl bg-surface" />
                                }
                            >
                                {t("hardware.viewer.unavailable")}
                            </Show>
                        </p>
                        <Show when={manifest()}>
                            {(data) => (
                                <PartList
                                    parts={data().parts}
                                    selected={undefined}
                                    onSelect={() => undefined}
                                />
                            )}
                        </Show>
                    </div>
                }
            >
                {(data) => (
                    <Viewer data={data} name={props.system.name[locale()]} />
                )}
            </Show>
        </div>
    );
}

function Viewer(props: { data: ModeSequence; name: string }) {
    const group = createUniqueId();
    const count = props.data.frames;
    const [width, height] = props.data.size;
    const [mode, setMode] = createSignal<ViewMode>("solid");
    const [index, setIndex] = createSignal(0);
    const [selected, setSelected] = createSignal<string>();
    const parts = new Map(props.data.parts.map((part) => [part.id, part]));
    const frame = () => props.data.modes[mode()]?.[index()];
    const degrees = () => Math.round(frame()?.yaw ?? 0);
    const selectedLabel = () => {
        const id = selected();
        return id ? parts.get(id)?.label.en : undefined;
    };

    // Precarga: primero la vista abierta y después las otras dos, para que cambiar de vista no deje huecos.
    const cache = new Map<string, HTMLImageElement>();
    let cancelled = false;
    onCleanup(() => {
        cancelled = true;
    });
    createEffect(
        on(mode, (current) => {
            const queue = [
                current,
                ...VIEW_MODES.filter((item) => item !== current),
            ].flatMap((item) =>
                (props.data.modes[item] ?? []).map((entry) => entry.file),
            );
            const step = () => {
                const file = queue.shift();
                if (cancelled || !file) return;
                if (cache.has(file)) return step();
                const image = new Image();
                image.decoding = "async";
                image.onload = image.onerror = step;
                image.src = systemUrl(props.data.code, file);
                cache.set(file, image);
            };
            for (let lane = 0; lane < 4; lane++) step();
        }),
    );

    // Arrastre: una vuelta completa por cada ancho del visor. En pantallas táctiles el scroll vertical sigue libre.
    let stage: HTMLDivElement | undefined;
    let drag: { x: number; start: number } | undefined;
    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        if ((event.target as Element).closest("button")) return;
        drag = { x: event.clientX, start: index() };
        stage?.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
        if (!drag || !stage) return;
        setIndex(
            spinFrame(
                drag.start,
                event.clientX - drag.x,
                stage.clientWidth,
                count,
            ),
        );
    };
    const onPointerEnd = () => {
        drag = undefined;
    };

    const spots = createMemo(() =>
        (frame()?.hotspots ?? []).filter((spot) => spot.visible),
    );

    return (
        <div class="grid gap-8 md:grid-cols-12 md:items-start">
            <div class="md:col-span-7">
                <div
                    ref={(element) => {
                        stage = element;
                    }}
                    class="relative mx-auto w-full max-w-[34rem] cursor-grab touch-pan-y overflow-hidden rounded-2xl bg-leaf-950 select-none active:cursor-grabbing"
                    style={{ "aspect-ratio": `${width} / ${height}` }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerEnd}
                    onPointerCancel={onPointerEnd}
                >
                    <img
                        src={systemUrl(props.data.code, frame()?.file ?? "")}
                        width={width}
                        height={height}
                        draggable={false}
                        decoding="async"
                        alt={t("hardware.viewer.image", {
                            system: props.name,
                            mode: t(
                                `hardware.viewer.mode.${mode()}` as TranslationKey,
                            ),
                            degrees: degrees(),
                        })}
                        class="h-full w-full object-contain"
                    />
                    <For each={spots()}>
                        {(spot) => {
                            const part = () => parts.get(spot.id);
                            const active = () =>
                                selectedLabel() !== undefined &&
                                part()?.label.en === selectedLabel();
                            return (
                                <button
                                    type="button"
                                    aria-label={part()?.label[locale()] ?? ""}
                                    aria-pressed={active()}
                                    onClick={() =>
                                        setSelected(
                                            active() ? undefined : spot.id,
                                        )
                                    }
                                    class="touch-target absolute -translate-x-1/2 -translate-y-1/2 rounded-full p-1"
                                    style={{
                                        left: `${spot.x * 100}%`,
                                        top: `${spot.y * 100}%`,
                                    }}
                                >
                                    <span
                                        aria-hidden="true"
                                        class={`block h-3.5 w-3.5 rounded-full border-2 border-white transition-transform duration-150 ${KIND_DOT[part()?.kind ?? "structure"]}`}
                                        classList={{ "scale-150": active() }}
                                    />
                                </button>
                            );
                        }}
                    </For>
                    <Show when={parts.get(selected() ?? "")}>
                        {(part) => (
                            <div
                                aria-live="polite"
                                class="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl bg-leaf-950/90 p-3 text-sm text-white"
                            >
                                <PartFacts part={part()} />
                            </div>
                        )}
                    </Show>
                </div>

                <div class="mx-auto mt-5 flex w-full max-w-[34rem] flex-col gap-4">
                    <fieldset>
                        <legend class="sr-only">
                            {t("hardware.viewer.mode")}
                        </legend>
                        <div class="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1">
                            <For each={VIEW_MODES}>
                                {(item) => (
                                    <label
                                        class="cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-leaf-700"
                                        classList={{
                                            "bg-card text-ink shadow-[var(--shadow-card)]":
                                                mode() === item,
                                            "text-muted hover:text-ink":
                                                mode() !== item,
                                        }}
                                    >
                                        <input
                                            type="radio"
                                            name={group}
                                            value={item}
                                            checked={mode() === item}
                                            onChange={() => setMode(item)}
                                            class="sr-only"
                                        />
                                        {t(
                                            `hardware.viewer.mode.${item}` as TranslationKey,
                                        )}
                                    </label>
                                )}
                            </For>
                        </div>
                    </fieldset>
                    <label class="flex items-center gap-4 text-sm font-semibold">
                        <span class="shrink-0">
                            {t("hardware.viewer.rotate")}
                        </span>
                        <input
                            type="range"
                            min="0"
                            max={count - 1}
                            step="1"
                            value={index()}
                            onInput={(event) =>
                                setIndex(Number(event.currentTarget.value))
                            }
                            aria-valuetext={t("hardware.viewer.degrees", {
                                degrees: degrees(),
                            })}
                            class="demo-range w-full"
                        />
                        <span class="w-12 shrink-0 text-right tabular-nums text-muted">
                            {degrees()}°
                        </span>
                    </label>
                </div>
            </div>
            <PartList
                parts={props.data.parts}
                selected={selectedLabel()}
                onSelect={(part) =>
                    setSelected(
                        part.label.en === selectedLabel() ? undefined : part.id,
                    )
                }
            />
        </div>
    );
}

function PartFacts(props: { part: Part }) {
    return (
        <>
            <p class="font-semibold">{props.part.label[locale()]}</p>
            <Show when={props.part.telemetry.length > 0}>
                <p class="mt-0.5 text-leaf-100">
                    {t("hardware.parts.reads")}:{" "}
                    {props.part.telemetry
                        .map((key) => METRICS[key]?.label ?? key)
                        .join(", ")}
                </p>
            </Show>
            <Show when={props.part.actuators.length > 0}>
                <p class="mt-0.5 text-leaf-100">
                    {t("hardware.parts.drives")}:{" "}
                    {props.part.actuators
                        .map((key) => ACTUATORS[key]?.label ?? key)
                        .join(", ")}
                </p>
            </Show>
        </>
    );
}

/** Lo que mide y acciona una pieza, sin repetir su propio nombre («Bomba de agua» no acciona «Bomba de agua»). */
function partTags(part: Part): string {
    const own = part.label[locale()].toLocaleLowerCase();
    return [
        ...part.telemetry.map((key) => METRICS[key]?.label ?? key),
        ...part.actuators.map((key) => ACTUATORS[key]?.label ?? key),
    ]
        .filter((tag) => tag.toLocaleLowerCase() !== own)
        .join(" · ");
}

/** Piezas por tipo. Cada una es un botón que resalta sus puntos en el visor; entran con el scroll. */
function PartList(props: {
    parts: Part[];
    selected: string | undefined;
    onSelect: (part: Part) => void;
}) {
    const groups = createMemo(() => groupParts(props.parts));
    return (
        <div class="grid gap-6 sm:grid-cols-2 md:col-span-5 md:grid-cols-1">
            <For each={PART_KINDS.filter((kind) => groups()[kind].length > 0)}>
                {(kind) => (
                    <section class="reveal">
                        <h3 class="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted uppercase">
                            <span
                                aria-hidden="true"
                                class={`h-2.5 w-2.5 rounded-full ${KIND_DOT[kind]}`}
                            />
                            {t(`hardware.parts.kind.${kind}` as TranslationKey)}
                        </h3>
                        <ul class="mt-2 flex flex-col">
                            <For each={groups()[kind]}>
                                {(part) => (
                                    <li>
                                        <button
                                            type="button"
                                            aria-pressed={
                                                props.selected === part.label.en
                                            }
                                            onClick={() => props.onSelect(part)}
                                            class="w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface aria-pressed:bg-surface"
                                        >
                                            <span class="block font-medium">
                                                {part.label[locale()]}
                                            </span>
                                            <Show when={partTags(part)}>
                                                {(tags) => (
                                                    <span class="block text-sm text-muted">
                                                        {tags()}
                                                    </span>
                                                )}
                                            </Show>
                                        </button>
                                    </li>
                                )}
                            </For>
                        </ul>
                    </section>
                )}
            </For>
        </div>
    );
}
