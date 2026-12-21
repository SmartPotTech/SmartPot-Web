import { describe, expect, it } from "vitest";
import {
    actAt,
    type CatalogStill,
    type CatalogVideo,
    chapterAt,
    clock,
    frameAt,
    framePair,
    groupParts,
    loadOrder,
    mediaConfigured,
    mediaUrl,
    nearestLoaded,
    type Part,
    pickStills,
    pickVideo,
    type ScrollAct,
    spinFrame,
    springStep,
    stickyProgress,
    systemUrl,
    viewFormat,
} from "./media";

const act = (from: number, to: number): ScrollAct => ({
    from,
    to,
    es: { title: "t", text: "x" },
    en: { title: "t", text: "x" },
});

const video = (
    kind: CatalogVideo["kind"],
    format: CatalogVideo["format"],
    lang: CatalogVideo["lang"],
): CatalogVideo => ({
    kind,
    format,
    lang,
    crop: null,
    file: `${kind}_${format}_${lang ?? "x"}.mp4`,
    size: format === "desktop" ? [1920, 1080] : [1080, 1920],
    duration: 54,
    poster: "p.webp",
});

const still = (
    crop: CatalogStill["crop"],
    format: CatalogStill["format"] = null,
): CatalogStill => ({
    file: `${crop}_${format ?? "x"}.webp`,
    size: [800, 1000],
    original: "o.jpg",
    originalSize: [1440, 1800],
    crop,
    detail: null,
    format,
});

const part = (id: string, kind: Part["kind"], en: string): Part => ({
    id,
    kind,
    label: { es: en, en },
    actuators: [],
    telemetry: [],
});

describe("medios de hardware", () => {
    it("arma las URL desde la raíz publicada y sabe si hay medios", () => {
        expect(mediaConfigured("")).toBe(false);
        expect(mediaConfigured("https://media.test")).toBe(true);
        expect(mediaUrl("/web/catalog.json", "https://media.test")).toBe(
            "https://media.test/web/catalog.json",
        );
        expect(
            systemUrl("SP-POT", "modes/solid/00.webp", "https://media.test"),
        ).toBe("https://media.test/web/SP-POT/modes/solid/00.webp");
    });

    it("elige el formato vertical solo cuando la ventana es más alta que ancha", () => {
        expect(viewFormat(390, 844)).toBe("mobile");
        expect(viewFormat(1440, 900)).toBe("desktop");
        expect(viewFormat(800, 800)).toBe("desktop");
    });

    it("convierte la posición de la sección fija en avance y cuadro", () => {
        expect(stickyProgress(0, 3000, 1000)).toBe(0);
        expect(stickyProgress(-1000, 3000, 1000)).toBe(0.5);
        expect(stickyProgress(-5000, 3000, 1000)).toBe(1);
        expect(stickyProgress(200, 3000, 1000)).toBe(0);
        expect(stickyProgress(-100, 800, 1000)).toBe(0);
        expect(frameAt(0, 160)).toBe(0);
        expect(frameAt(0.5, 160)).toBe(80);
        expect(frameAt(1, 160)).toBe(159);
        expect(frameAt(2, 160)).toBe(159);
        expect(frameAt(0.5, 0)).toBe(0);
    });

    it("sigue el scroll con inercia: frena despacio, no se pasa y da igual la tasa de refresco", () => {
        const run = (hz: number, seconds: number) => {
            let position = 0;
            let velocity = 0;
            let peak = 0;
            const trail: number[] = [];
            for (let i = 0; i < Math.round(seconds * hz); i++) {
                [position, velocity] = springStep(position, velocity, 10, 1 / hz, 6);
                peak = Math.max(peak, position);
                trail.push(position);
            }
            return { position, velocity, peak, trail };
        };
        const at60 = run(60, 0.5);
        const at120 = run(120, 0.5);
        // Medio segundo después sigue en camino, sin haberse pasado del objetivo.
        expect(at60.position).toBeGreaterThan(5);
        expect(at60.position).toBeLessThan(10);
        expect(at60.peak).toBeLessThanOrEqual(10);
        // Avanza siempre hacia el objetivo: nunca retrocede.
        expect(at60.trail.every((value, i) => i === 0 || value >= (at60.trail[i - 1] ?? 0))).toBe(true);
        expect(Math.abs(at60.position - at120.position)).toBeLessThan(1e-9);
        // Tres segundos después quedó quieto sobre el objetivo.
        const settled = run(60, 3);
        expect(Math.abs(settled.position - 10)).toBeLessThan(0.01);
        expect(Math.abs(settled.velocity)).toBeLessThan(0.05);
    });

    it("mezcla el cuadro siguiente solo entre dos cuadros y nunca fuera de la secuencia", () => {
        expect(framePair(4, 10)).toEqual({ from: 4, to: 5, mix: 0 });
        expect(framePair(4.25, 10)).toEqual({ from: 4, to: 5, mix: 0.25 });
        expect(framePair(9, 10)).toEqual({ from: 9, to: 9, mix: 0 });
        expect(framePair(12, 10)).toEqual({ from: 9, to: 9, mix: 0 });
        expect(framePair(-3, 10)).toEqual({ from: 0, to: 1, mix: 0 });
        expect(framePair(2, 0)).toEqual({ from: 0, to: 0, mix: 0 });
    });

    it("encuentra el rótulo y el capítulo de cada cuadro", () => {
        const acts = [act(2, 20), act(30, 50)];
        expect(actAt(10, acts)).toBe(0);
        expect(actAt(25, acts)).toBe(-1);
        expect(actAt(50, acts)).toBe(1);
        const chapters = [{ from: 0 }, { from: 25 }, { from: 60 }];
        expect(chapterAt(0, chapters)).toBe(0);
        expect(chapterAt(40, chapters)).toBe(1);
        expect(chapterAt(159, chapters)).toBe(2);
    });

    it("descarga primero un cuadro de cada ocho y después todos, sin repetir", () => {
        const order = loadOrder(20);
        expect(order.slice(0, 3)).toEqual([0, 8, 16]);
        expect([...order].sort((a, b) => a - b)).toEqual(
            Array.from({ length: 20 }, (_, index) => index),
        );
        expect(loadOrder(0)).toEqual([]);
    });

    it("dibuja el cuadro cargado más cercano mientras llega el pedido", () => {
        const ready = new Set([0, 8, 16]);
        expect(nearestLoaded(9, (i) => ready.has(i), 20)).toBe(8);
        expect(nearestLoaded(13, (i) => ready.has(i), 20)).toBe(16);
        expect(nearestLoaded(5, () => false, 20)).toBe(-1);
    });

    it("gira una vuelta completa por cada ancho arrastrado y da la vuelta en los bordes", () => {
        expect(spinFrame(0, 0, 500, 36)).toBe(0);
        expect(spinFrame(0, 500, 500, 36)).toBe(0);
        expect(spinFrame(0, 250, 500, 36)).toBe(18);
        expect(spinFrame(2, -50, 500, 36)).toBe(6);
        expect(spinFrame(0, 30, 500, 36)).toBe(34);
        expect(spinFrame(0, 100, 0, 36)).toBe(0);
    });

    it("prefiere el video del formato y del idioma de la persona", () => {
        const videos = [
            video("ad", "desktop", "es"),
            video("ad", "desktop", "en"),
            video("ad", "mobile", "es"),
            video("turntable", "desktop", null),
        ];
        expect(pickVideo(videos, "ad", "mobile", "es")?.file).toBe(
            "ad_mobile_es.mp4",
        );
        expect(pickVideo(videos, "ad", "desktop", "en")?.file).toBe(
            "ad_desktop_en.mp4",
        );
        // Sin versión vertical en inglés gana el formato correcto con subtítulos del otro idioma.
        expect(pickVideo(videos, "ad", "mobile", "en")?.file).toBe(
            "ad_mobile_es.mp4",
        );
        expect(pickVideo(videos, "turntable", "mobile", "en")?.file).toBe(
            "turntable_desktop_x.mp4",
        );
        expect(pickVideo(videos, "assembly", "desktop", "es")).toBeUndefined();
    });

    it("muestra de cada cultivo la foto del formato de pantalla y siempre los detalles", () => {
        const stills: CatalogStill[] = [
            still("TOMATO"),
            still("TOMATO", "desktop"),
            still("TOMATO", "mobile"),
            still("PEPPER"),
            { ...still("TOMATO"), file: "drip.webp", detail: "drip" },
        ];
        const files = (format: "desktop" | "mobile") =>
            pickStills(stills, format).map((s) => s.file);
        expect(files("desktop")).toEqual([
            "TOMATO_desktop.webp",
            "PEPPER_x.webp",
            "drip.webp",
        ]);
        // El pimentón aún no tiene encuadre por formato: queda su foto de catálogo.
        expect(files("mobile")).toEqual([
            "TOMATO_mobile.webp",
            "PEPPER_x.webp",
            "drip.webp",
        ]);
    });

    it("agrupa las piezas por tipo sin repetir las que el modelo tiene varias veces", () => {
        const groups = groupParts([
            part("SENSOR_PH", "sensor", "pH probe"),
            part("UV_LIGHT", "actuator", "LED grow light"),
            part("UV_LIGHT_2", "actuator", "LED grow light"),
            part("CONTROL_UNIT", "controller", "Control unit"),
        ]);
        expect(groups.sensor.map((item) => item.id)).toEqual(["SENSOR_PH"]);
        expect(groups.actuator.map((item) => item.id)).toEqual(["UV_LIGHT"]);
        expect(groups.controller).toHaveLength(1);
        expect(groups.structure).toEqual([]);
    });

    it("escribe la duración en minutos y segundos", () => {
        expect(clock(54)).toBe("0:54");
        expect(clock(125.4)).toBe("2:05");
        expect(clock(-3)).toBe("0:00");
    });
});
