import { createMemo, createSignal, For, Show } from "solid-js";
import { useElementSize } from "../../../hooks/useElementSize";
import { METRICS } from "../../../lib/catalog";
import {
    nearestIndex,
    niceScale,
    pointerX,
    stepDecimals,
    timeTicks,
    xTickCount,
} from "../../../lib/chart";
import { downsampleLTTB } from "../../../lib/lttb";
import {
    formatDateTime,
    formatMetric,
    formatNumber,
    formatTime,
} from "../../../lib/format";
import type { MetricKey, ProfileRange, Reading } from "../../../lib/api/types";
import { t } from "../../../lib/i18n";

interface ReadingsChartProps {
    readings: Reading[];
    metric: MetricKey;
    range?: ProfileRange;
    height?: number;
    loading?: boolean;
    error?: string | null;
}

const MAX_POINTS = 480;

/** Serie de una variable con la franja del rango ideal de la especie (SVG nativo sin dependencias pesadas). */
export function ReadingsChart(props: ReadingsChartProps) {
    const info = () => METRICS[props.metric];
    const [hoverIdx, setHoverIdx] = createSignal<number | null>(null);
    // El SVG se dibuja al tamaño real del contenedor: en un teléfono el texto no se encoge ni sobra alto.
    const box = useElementSize({ width: 640, height: props.height ?? 280 });

    // Con miles de lecturas (24 h a 15 s) se dibujan como mucho MAX_POINTS, elegidos por LTTB para no perder picos.
    const data = createMemo(() =>
        downsampleLTTB(
            props.readings
                .filter(
                    (reading) => reading.measures[props.metric] !== undefined,
                )
                .map((reading) => ({
                    time: new Date(reading.measuredAt).getTime(),
                    iso: reading.measuredAt,
                    value: Number(reading.measures[props.metric]),
                }))
                .sort((a, b) => a.time - b.time),
            MAX_POINTS,
            (point) => point.time,
            (point) => point.value,
        ),
    );

    const geometry = createMemo(() => {
        const points = data();
        if (points.length === 0) return null;

        const width = Math.max(260, box.size().width);
        const height = box.size().height;
        const padLeft = 48;
        const padRight = 16;
        const padTop = 12;
        const padBottom = 28;
        const plotW = width - padLeft - padRight;
        const plotH = height - padTop - padBottom;

        let low = Math.min(...points.map((p) => p.value));
        let high = Math.max(...points.map((p) => p.value));
        if (props.range) {
            low = Math.min(low, props.range.min);
            high = Math.max(high, props.range.max);
        }
        // Marcas redondas (10, 15, 20…) en vez de cuartos exactos del rango; el redondeo deja el margen.
        const scale = niceScale(low, high);
        const minVal = scale.min;
        const maxVal = scale.max;

        const minTime = points[0]!.time;
        const maxTime = points[points.length - 1]!.time;
        const timeSpan = Math.max(1, maxTime - minTime);

        const toX = (t: number) =>
            points.length === 1
                ? padLeft + plotW / 2
                : padLeft + ((t - minTime) / timeSpan) * plotW;
        const toY = (v: number) =>
            padTop + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

        const coords = points.map((p) => ({
            ...p,
            x: toX(p.time),
            y: toY(p.value),
        }));
        const path = coords
            .map(
                (c, idx) =>
                    `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`,
            )
            .join(" ");

        const yTicks = scale.ticks.map((value) => ({
            value,
            label: formatNumber(value, stepDecimals(scale.step)),
            y: toY(value),
        }));

        const xTicks = timeTicks(
            minTime,
            maxTime,
            xTickCount(width, points.length),
        ).map((tick) => ({ ...tick, x: toX(tick.time) }));
        const xs = coords.map((c) => c.x);

        const rangeBand = props.range
            ? {
                  y: Math.min(toY(props.range.min), toY(props.range.max)),
                  height: Math.abs(toY(props.range.min) - toY(props.range.max)),
              }
            : null;

        return {
            width,
            height,
            padLeft,
            padRight,
            padTop,
            padBottom,
            plotW,
            plotH,
            coords,
            xs,
            path,
            yTicks,
            xTicks,
            rangeBand,
        };
    });

    // Soporte de navegación por teclado accesible (WCAG 2.2).
    const onKeyDown = (event: KeyboardEvent) => {
        const total = data().length;
        if (total === 0) return;
        if (event.key === "ArrowRight") {
            event.preventDefault();
            setHoverIdx((curr) =>
                curr === null ? 0 : Math.min(curr + 1, total - 1),
            );
        } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            setHoverIdx((curr) =>
                curr === null ? total - 1 : Math.max(curr - 1, 0),
            );
        } else if (event.key === "Home") {
            event.preventDefault();
            setHoverIdx(0);
        } else if (event.key === "End") {
            event.preventDefault();
            setHoverIdx(total - 1);
        } else if (event.key === "Escape") {
            event.preventDefault();
            setHoverIdx(null);
        }
    };

    return (
        <Show
            when={data().length > 0}
            fallback={
                <p class="flex h-40 items-center justify-center text-sm text-muted">
                    {props.error
                        ? t("chart.loadFailed", {
                              metric: info().label.toLowerCase(),
                          })
                        : props.loading
                          ? t("common.loading")
                          : t("chart.noReadings", {
                                metric: info().label.toLowerCase(),
                            })}
                </p>
            }
        >
            <div
                style={{ height: `${props.height ?? 280}px` }}
                role="region"
                tabindex={0}
                ref={box.ref}
                onKeyDown={onKeyDown}
                aria-label={t("chart.label", {
                    metric: info().label.toLowerCase(),
                    count: data().length,
                })}
                class="relative w-full select-none rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf-700 dark:focus-visible:outline-leaf-300"
            >
                <Show when={geometry()}>
                    {(g) => {
                        const hovered = () => {
                            const idx = hoverIdx();
                            return idx !== null ? g().coords[idx] : null;
                        };
                        // Puntero y dedo usan el mismo camino: el punto más cercano en X.
                        const track = (
                            event: PointerEvent & {
                                currentTarget: SVGSVGElement;
                            },
                        ) =>
                            setHoverIdx(
                                nearestIndex(
                                    g().xs,
                                    pointerX(
                                        event,
                                        event.currentTarget,
                                        g().width,
                                    ),
                                ),
                            );
                        return (
                            <>
                                <div
                                    class="sr-only"
                                    aria-live="polite"
                                    aria-atomic="true"
                                >
                                    <Show when={hovered()}>
                                        {(pt) => (
                                            <span>
                                                {info().label}:{" "}
                                                {formatMetric(
                                                    props.metric,
                                                    pt().value,
                                                )}
                                                , {formatDateTime(pt().iso)}
                                            </span>
                                        )}
                                    </Show>
                                </div>
                                <svg
                                    viewBox={`0 0 ${g().width} ${g().height}`}
                                    class="h-full w-full overflow-visible"
                                    style={{ "touch-action": "pan-y" }}
                                    onPointerMove={track}
                                    onPointerDown={track}
                                    onPointerLeave={(event) =>
                                        event.pointerType === "mouse" &&
                                        setHoverIdx(null)
                                    }
                                >
                                    <For each={g().yTicks}>
                                        {(tick) => (
                                            <g>
                                                <line
                                                    x1={g().padLeft}
                                                    x2={
                                                        g().width - g().padRight
                                                    }
                                                    y1={tick.y}
                                                    y2={tick.y}
                                                    class="stroke-line"
                                                />
                                                <text
                                                    x={g().padLeft - 8}
                                                    y={tick.y + 4}
                                                    text-anchor="end"
                                                    class="fill-muted tabular-nums"
                                                    font-size="11"
                                                >
                                                    {tick.label}
                                                </text>
                                            </g>
                                        )}
                                    </For>
                                    <Show when={g().rangeBand}>
                                        {(band) => (
                                            <rect
                                                x={g().padLeft}
                                                y={band().y}
                                                width={g().plotW}
                                                height={band().height}
                                                fill="#00B074"
                                                fill-opacity="0.08"
                                            />
                                        )}
                                    </Show>
                                    <path
                                        d={g().path}
                                        fill="none"
                                        stroke={info().color}
                                        stroke-width="2.5"
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                    />
                                    <For each={g().xTicks}>
                                        {(tick) => (
                                            <text
                                                x={tick.x}
                                                y={g().height - 6}
                                                text-anchor={tick.anchor}
                                                class="fill-muted tabular-nums"
                                                font-size="11"
                                            >
                                                {formatTime(tick.time)}
                                            </text>
                                        )}
                                    </For>
                                    <Show when={hovered()}>
                                        {(pt) => (
                                            <>
                                                <line
                                                    x1={pt().x}
                                                    x2={pt().x}
                                                    y1={g().padTop}
                                                    y2={
                                                        g().height -
                                                        g().padBottom
                                                    }
                                                    class="stroke-line"
                                                />
                                                <circle
                                                    cx={pt().x}
                                                    cy={pt().y}
                                                    r="4.5"
                                                    fill={info().color}
                                                    class="stroke-card"
                                                    stroke-width="2"
                                                />
                                            </>
                                        )}
                                    </Show>
                                </svg>
                                <Show when={hovered()}>
                                    {(pt) => (
                                        <div class="pointer-events-none absolute right-3 top-2 rounded-xl border border-line bg-card/95 px-3 py-1.5 text-xs shadow-sm">
                                            <p class="font-medium text-muted">
                                                {formatDateTime(pt().iso)}
                                            </p>
                                            <p class="font-semibold text-ink tabular-nums">
                                                {info().label}:{" "}
                                                {formatMetric(
                                                    props.metric,
                                                    pt().value,
                                                )}
                                            </p>
                                        </div>
                                    )}
                                </Show>
                            </>
                        );
                    }}
                </Show>
            </div>
        </Show>
    );
}
