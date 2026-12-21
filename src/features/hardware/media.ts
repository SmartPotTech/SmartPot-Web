import { MEDIA_URL } from "../../config/env";
import type {
    ActuatorType,
    CropForm,
    CropType,
    MetricKey,
} from "../../lib/api/types";
import type { Locale } from "../../lib/i18n";

/**
 * Datos de la página de hardware. Todo sale de `web/catalog.json` y de los JSON de cada sistema que genera
 * `.github/docs/hardware/blender` (make_catalog.py, make_scroll.py y el visor por modos): la página no conoce nombres
 * de archivo, solo lee lo que el catálogo declara.
 */

export type ViewFormat = "desktop" | "mobile";
export type Localized = Record<Locale, string>;
export type Size = [number, number];
export type VideoKind = "ad" | "assembly" | "turntable";
export type ViewMode = "solid" | "exploded" | "xray";
export type PartKind = "sensor" | "actuator" | "controller" | "structure";

export const VIEW_MODES: ViewMode[] = ["solid", "exploded", "xray"];
export const PART_KINDS: PartKind[] = [
    "sensor",
    "actuator",
    "controller",
    "structure",
];

export interface MediaImage {
    file: string;
    size: Size;
}

export interface CatalogStill extends MediaImage {
    original: string;
    originalSize: Size;
    crop?: CropType;
    detail?: string | null;
    /** Encuadre para una pantalla; sin él es la foto de catálogo (4:5). */
    format?: ViewFormat | null;
    view?: string;
}

export interface CatalogVideo {
    kind: VideoKind;
    format: ViewFormat;
    lang: Locale | null;
    crop: CropType | null;
    file: string;
    size: Size;
    duration: number;
    poster: string;
}

export interface CatalogPlan {
    sheet: string;
    pdf: string;
    pages: MediaImage[];
}

export interface CatalogSpin {
    dir: string;
    count: number;
    size: Size;
}

export interface CatalogSystem {
    code: string;
    key: string;
    form: CropForm;
    name: Localized;
    crops: CropType[];
    manifest: string;
    modes: string | null;
    scroll: Partial<Record<ViewFormat, string>>;
    spin: Partial<Record<CropType, CatalogSpin>>;
    videos: CatalogVideo[];
    plan: CatalogPlan | null;
    stills: CatalogStill[];
}

export interface Catalog {
    version: number;
    generated: string;
    systems: CatalogSystem[];
    control: { code: string; plan: CatalogPlan | null; stills: CatalogStill[] };
    lineup: CatalogStill | null;
}

export interface Part {
    id: string;
    kind: PartKind;
    label: Localized;
    actuators: ActuatorType[];
    telemetry: MetricKey[];
}

export interface Manifest {
    code: string;
    name: Localized;
    crops: CropType[];
    parts: Part[];
}

export interface ScrollAct {
    from: number;
    to: number;
    es: { title: string; text: string };
    en: { title: string; text: string };
}

export interface ScrollSequence {
    code: string;
    format: ViewFormat;
    count: number;
    size: Size;
    frames: { file: string; source: number }[];
    chapters: { id: string; from: number }[];
    acts: ScrollAct[];
}

export interface Hotspot {
    id: string;
    x: number;
    y: number;
    visible: boolean;
}

export interface ModeFrame {
    file: string;
    yaw: number;
    hotspots: Hotspot[];
}

export interface ModeSequence {
    code: string;
    crop: CropType;
    frames: number;
    size: Size;
    parts: Part[];
    modes: Record<ViewMode, ModeFrame[]>;
}

/** Hay medios publicados: sin raíz configurada la página no intenta descargar nada. */
export function mediaConfigured(base: string = MEDIA_URL): boolean {
    return base.length > 0;
}

/** URL pública de un archivo del catálogo (ruta relativa a `docs/hardware`). */
export function mediaUrl(path: string, base: string = MEDIA_URL): string {
    return `${base}/${path.replace(/^\/+/, "")}`;
}

/** URL de un archivo de un sistema: las secuencias guardan rutas relativas a `web/<código>/`. */
export function systemUrl(
    code: string,
    path: string,
    base: string = MEDIA_URL,
): string {
    return mediaUrl(`web/${code}/${path}`, base);
}

export async function fetchJson<T>(url: string, signal?: AbortSignal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
}

/** Formato que mejor llena la pantalla: vertical cuando el alto supera al ancho. */
export function viewFormat(width: number, height: number): ViewFormat {
    return height > width ? "mobile" : "desktop";
}

export function clamp(value: number, min = 0, max = 1): number {
    return Math.min(max, Math.max(min, value));
}

/**
 * Avance de 0 a 1 de una sección alta con escenario fijo: 0 cuando su borde superior toca el de la ventana y 1 cuando
 * su borde inferior toca el inferior de la ventana.
 */
export function stickyProgress(
    top: number,
    height: number,
    viewport: number,
): number {
    const travel = height - viewport;
    return travel > 0 ? clamp(-top / travel) : 0;
}

/** Cuadro de la secuencia para un avance de 0 a 1. */
export function frameAt(progress: number, count: number): number {
    if (count <= 0) return 0;
    return Math.round(clamp(progress) * (count - 1));
}

/**
 * Un paso de un resorte con amortiguamiento crítico hacia `target`: la posición acelera, se queda un poco atrás del
 * scroll y al soltarlo sigue y frena despacio, sin pasarse. Es la solución exacta para `dt` segundos, así que se siente
 * igual a 60 o a 120 Hz. `stiffness` en 1/s: más alto sigue más pegado, más bajo deja más inercia.
 */
export function springStep(
    position: number,
    velocity: number,
    target: number,
    dt: number,
    stiffness: number,
): [number, number] {
    const offset = position - target;
    const decay = Math.exp(-stiffness * dt);
    const pull = (velocity + stiffness * offset) * dt;
    return [
        target + (offset + pull) * decay,
        (velocity - stiffness * pull) * decay,
    ];
}

/** Cuadros vecinos de una posición fraccionaria y cuánto pesa el segundo en la mezcla (0 en un cuadro exacto). */
export function framePair(
    position: number,
    count: number,
): { from: number; to: number; mix: number } {
    if (count <= 0) return { from: 0, to: 0, mix: 0 };
    const last = count - 1;
    const clamped = Math.min(Math.max(position, 0), last);
    const from = Math.floor(clamped);
    const to = Math.min(from + 1, last);
    return { from, to, mix: to === from ? 0 : clamped - from };
}

/** Rótulo activo en un cuadro, o ninguno entre dos rótulos. */
export function actAt(frame: number, acts: ScrollAct[]): number {
    return acts.findIndex((act) => frame >= act.from && frame <= act.to);
}

/** Capítulo al que pertenece un cuadro: el último que empezó. */
export function chapterAt(frame: number, chapters: { from: number }[]): number {
    let found = 0;
    chapters.forEach((chapter, index) => {
        if (frame >= chapter.from) found = index;
    });
    return found;
}

/**
 * Orden de descarga de una secuencia: primero un cuadro de cada `step` (la historia ya se puede recorrer a saltos) y
 * después los intermedios, de modo que al hacer scroll rápido siempre hay un cuadro cercano listo.
 */
export function loadOrder(count: number, step = 8): number[] {
    const order: number[] = [];
    const seen = new Set<number>();
    for (let gap = step; gap >= 1; gap = Math.floor(gap / 2)) {
        for (let index = 0; index < count; index += gap) {
            if (!seen.has(index)) {
                seen.add(index);
                order.push(index);
            }
        }
        if (gap === 1) break;
    }
    if (count > 0 && !seen.has(count - 1)) order.push(count - 1);
    return order;
}

/** Cuadro cargado más cercano al pedido, para no dejar el escenario vacío mientras llega el exacto. */
export function nearestLoaded(
    wanted: number,
    loaded: (index: number) => boolean,
    count: number,
): number {
    for (let distance = 0; distance < count; distance++) {
        if (wanted - distance >= 0 && loaded(wanted - distance))
            return wanted - distance;
        if (wanted + distance < count && loaded(wanted + distance))
            return wanted + distance;
    }
    return -1;
}

/** Cuadro del giro tras arrastrar `dx` píxeles: una vuelta completa por cada `width` píxeles. */
export function spinFrame(
    start: number,
    dx: number,
    width: number,
    count: number,
): number {
    if (count <= 0 || width <= 0) return 0;
    const steps = Math.round((dx / width) * count);
    return (((start - steps) % count) + count) % count;
}

/**
 * Video que corresponde al formato y al idioma: primero el exacto, después el del otro formato y por último el del
 * otro idioma. Los giros no tienen idioma.
 */
export function pickVideo(
    videos: CatalogVideo[],
    kind: VideoKind,
    format: ViewFormat,
    lang: Locale,
): CatalogVideo | undefined {
    const candidates = videos.filter((video) => video.kind === kind);
    const score = (video: CatalogVideo) =>
        (video.format === format ? 0 : 2) +
        (video.lang === null || video.lang === lang ? 0 : 1);
    return [...candidates].sort((a, b) => score(a) - score(b))[0];
}

/**
 * Fotos de la galería para el formato de la pantalla: de cada cultivo, su encuadre de escritorio o de móvil si existe
 * y si no la foto de catálogo. Los detalles se muestran siempre.
 */
export function pickStills(
    stills: CatalogStill[],
    format: ViewFormat,
): CatalogStill[] {
    const framed = new Set(
        stills
            .filter((still) => still.format === format && !still.detail)
            .map((still) => still.crop),
    );
    return stills.filter((still) => {
        if (still.detail) return true;
        if (still.format) return still.format === format;
        return !framed.has(still.crop);
    });
}

/** Piezas agrupadas por tipo, sin repetir las que el modelo tiene varias veces (tres luces, por ejemplo). */
export function groupParts(parts: Part[]): Record<PartKind, Part[]> {
    const groups: Record<PartKind, Part[]> = {
        sensor: [],
        actuator: [],
        controller: [],
        structure: [],
    };
    const seen = new Set<string>();
    for (const part of parts) {
        const key = `${part.kind}:${part.label.en}`;
        if (seen.has(key)) continue;
        seen.add(key);
        groups[part.kind]?.push(part);
    }
    return groups;
}

/** Duración legible en m:ss. */
export function clock(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
