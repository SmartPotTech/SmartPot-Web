import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "../../lib/i18n";
import { HardwarePage } from "./HardwarePage";
import type { Catalog, Manifest, ModeSequence, ScrollSequence } from "./media";

const env = vi.hoisted(() => ({ MEDIA_URL: "https://media.test" }));
vi.mock("../../config/env", async (original) => ({
    ...(await original<typeof import("../../config/env")>()),
    get MEDIA_URL() {
        return env.MEDIA_URL;
    },
}));

const parts: Manifest["parts"] = [
    {
        id: "SENSOR_PH",
        kind: "sensor",
        label: { es: "Sonda de pH", en: "pH probe" },
        actuators: [],
        telemetry: ["ph"],
    },
    {
        id: "WATER_PUMP",
        kind: "actuator",
        label: { es: "Bomba de agua", en: "Water pump" },
        actuators: ["WATER_PUMP"],
        telemetry: [],
    },
];

const catalog: Catalog = {
    version: 1,
    generated: "2026-12-20",
    systems: [
        {
            code: "SP-POT",
            key: "pot",
            form: "POT",
            name: {
                es: "Maceta con goteo recirculante",
                en: "Recirculating drip pot",
            },
            crops: ["TOMATO", "PEPPER"],
            manifest: "web/SP-POT/manifest.json",
            modes: "web/SP-POT/modes.json",
            scroll: { desktop: "web/SP-POT/scroll_desktop.json" },
            spin: {
                TOMATO: {
                    dir: "web/SP-POT/spin/tomato",
                    count: 24,
                    size: [800, 800],
                },
            },
            videos: [
                {
                    kind: "ad",
                    format: "desktop",
                    lang: "es",
                    crop: null,
                    file: "videos/SmartPot_SP-POT_ad_desktop_es.mp4",
                    size: [1920, 1080],
                    duration: 54,
                    poster: "web/posters/SmartPot_SP-POT_ad_desktop_es.webp",
                },
                {
                    kind: "ad",
                    format: "desktop",
                    lang: "en",
                    crop: null,
                    file: "videos/SmartPot_SP-POT_ad_desktop_en.mp4",
                    size: [1920, 1080],
                    duration: 54,
                    poster: "web/posters/SmartPot_SP-POT_ad_desktop_en.webp",
                },
            ],
            plan: {
                sheet: "SP-HW-01",
                pdf: "plans/SP-HW-01_SP-POT.pdf",
                pages: [
                    {
                        file: "plans/SP-HW-01_SP-POT_p1.webp",
                        size: [1819, 1286],
                    },
                ],
            },
            stills: [
                {
                    crop: "TOMATO",
                    detail: null,
                    file: "web/stills/SP-POT_TOMATO.webp",
                    size: [1280, 720],
                    original: "renders/SP-POT_TOMATO.jpg",
                    originalSize: [2560, 1440],
                },
            ],
        },
        {
            code: "SP-NFT",
            key: "nft",
            form: "NFT",
            name: {
                es: "Rack NFT de tres niveles",
                en: "Three-level NFT rack",
            },
            crops: ["LETTUCE"],
            manifest: "web/SP-NFT/manifest.json",
            modes: null,
            scroll: {},
            spin: {
                LETTUCE: {
                    dir: "web/SP-NFT/spin/lettuce",
                    count: 24,
                    size: [800, 800],
                },
            },
            videos: [],
            plan: null,
            stills: [],
        },
    ],
    control: { code: "SP-CTL", plan: null, stills: [] },
    lineup: null,
};

const modes: ModeSequence = {
    code: "SP-POT",
    crop: "TOMATO",
    frames: 4,
    size: [960, 1200],
    parts,
    modes: {
        solid: [0, 90, 180, 270].map((yaw, index) => ({
            file: `modes/solid/0${index}.webp`,
            yaw,
            hotspots: [{ id: "SENSOR_PH", x: 0.4, y: 0.6, visible: true }],
        })),
        exploded: [0, 90, 180, 270].map((yaw, index) => ({
            file: `modes/exploded/0${index}.webp`,
            yaw,
            hotspots: [],
        })),
        xray: [0, 90, 180, 270].map((yaw, index) => ({
            file: `modes/xray/0${index}.webp`,
            yaw,
            hotspots: [{ id: "WATER_PUMP", x: 0.5, y: 0.8, visible: true }],
        })),
    },
};

const scroll: ScrollSequence = {
    code: "SP-POT",
    format: "desktop",
    count: 3,
    size: [1280, 720],
    frames: [0, 1, 2].map((index) => ({
        file: `scroll/desktop/00${index}.webp`,
        source: index,
    })),
    chapters: [{ id: "hero", from: 0 }],
    acts: [
        {
            from: 0,
            to: 2,
            es: { title: "Siente cada variable", text: "pH, TDS y clima" },
            en: { title: "Senses every variable", text: "pH, TDS and climate" },
        },
    ],
};

const BODIES: Record<string, unknown> = {
    "https://media.test/web/catalog.json": catalog,
    "https://media.test/web/SP-POT/modes.json": modes,
    "https://media.test/web/SP-POT/scroll_desktop.json": scroll,
    "https://media.test/web/SP-NFT/manifest.json": {
        code: "SP-NFT",
        name: catalog.systems[1]?.name,
        crops: ["LETTUCE"],
        parts,
    },
};

let fetchMock: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    env.MEDIA_URL = "https://media.test";
    fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
        const body = BODIES[String(input)];
        return Promise.resolve(
            body
                ? new Response(JSON.stringify(body), { status: 200 })
                : new Response("", { status: 404 }),
        );
    });
});

afterEach(() => {
    fetchMock.mockRestore();
});

function renderPage(path = "/hardware") {
    const history = createMemoryHistory();
    history.set({ value: path });
    render(() => (
        <MemoryRouter history={history}>
            <Route path="/hardware" component={HardwarePage} />
        </MemoryRouter>
    ));
}

describe("HardwarePage", () => {
    it("sin medios publicados lo explica y no descarga nada", () => {
        env.MEDIA_URL = "";
        renderPage();
        expect(screen.getByRole("status")).toHaveTextContent(
            "todavía no están publicados",
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("muestra los sistemas del catálogo y cambia de sistema desde el selector", async () => {
        renderPage();
        expect(
            await screen.findByRole("img", {
                name: "Maceta con goteo recirculante",
            }),
        ).toBeInTheDocument();
        const nft = screen.getByRole("radio", { name: /NFT/ });
        fireEvent.click(nft);
        expect(
            await screen.findByRole("img", {
                name: "Rack NFT de tres niveles",
            }),
        ).toBeInTheDocument();
        // Sin visor publicado para el NFT, quedan sus piezas desde el manifiesto.
        expect(
            await screen.findByText(
                /visor de este sistema todavía no está listo/,
            ),
        ).toBeInTheDocument();
        expect(
            await screen.findByRole("button", { name: /Sonda de pH/ }),
        ).toBeInTheDocument();
    });

    it("gira el visor, cambia de vista y explica cada pieza", async () => {
        renderPage();
        const view = await screen.findByRole("img", {
            name: /vista Armado, girado 0 grados/,
        });
        fireEvent.input(screen.getByRole("slider", { name: /Girar/ }), {
            target: { value: "2" },
        });
        expect(view).toHaveAccessibleName(
            "Maceta con goteo recirculante, vista Armado, girado 180 grados",
        );
        expect(view.getAttribute("src")).toBe(
            "https://media.test/web/SP-POT/modes/solid/02.webp",
        );

        const dot = screen.getAllByRole("button", { name: "Sonda de pH" })[0];
        fireEvent.click(dot as HTMLElement);
        expect(await screen.findByText("Mide: pH")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("radio", { name: "Rayos X" }));
        expect(view.getAttribute("src")).toBe(
            "https://media.test/web/SP-POT/modes/xray/02.webp",
        );
        expect(
            screen.getAllByRole("button", { name: "Bomba de agua" }).length,
        ).toBeGreaterThan(0);
    });

    it("cuenta la historia para lectores de pantalla y ofrece el video y la lámina del idioma activo", async () => {
        renderPage();
        expect(
            await screen.findByText("Siente cada variable: pH, TDS y clima"),
        ).toBeInTheDocument();
        await waitFor(() =>
            expect(
                document.querySelector("video source")?.getAttribute("src"),
            ).toBe(
                "https://media.test/videos/SmartPot_SP-POT_ad_desktop_es.mp4",
            ),
        );
        expect(
            screen.getByRole("link", {
                name: "Descargar la lámina SP-HW-01 en PDF",
            }),
        ).toHaveAttribute(
            "href",
            "https://media.test/plans/SP-HW-01_SP-POT.pdf",
        );

        await setLocale("en");
        await waitFor(() =>
            expect(
                document.querySelector("video source")?.getAttribute("src"),
            ).toBe(
                "https://media.test/videos/SmartPot_SP-POT_ad_desktop_en.mp4",
            ),
        );
    });
});
