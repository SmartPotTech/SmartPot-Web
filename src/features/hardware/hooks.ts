import { type Accessor, createSignal, onCleanup } from "solid-js";
import { type ViewFormat, viewFormat } from "./media";

function query(media: string): MediaQueryList | undefined {
    return typeof window !== "undefined" &&
        typeof window.matchMedia === "function"
        ? window.matchMedia(media)
        : undefined;
}

/** Preferencia de menos movimiento, al día si la persona la cambia con la página abierta. */
export function useReducedMotion(): Accessor<boolean> {
    const list = query("(prefers-reduced-motion: reduce)");
    const [reduced, setReduced] = createSignal(list?.matches ?? false);
    const update = (event: MediaQueryListEvent) => setReduced(event.matches);
    list?.addEventListener("change", update);
    onCleanup(() => list?.removeEventListener("change", update));
    return reduced;
}

/**
 * Pasa a verdadero cuando el elemento se acerca a la ventana y se queda así: las secuencias pesadas se descargan solo
 * si la persona llega hasta ellas. Sin IntersectionObserver (pruebas) se considera cerca desde el principio.
 */
export function useNear(margin = "100% 0px"): {
    ref: (element: Element) => void;
    near: Accessor<boolean>;
} {
    const supported = typeof IntersectionObserver !== "undefined";
    const [near, setNear] = createSignal(!supported);
    let observer: IntersectionObserver | undefined;
    const ref = (element: Element) => {
        if (!supported) return;
        observer?.disconnect();
        observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setNear(true);
                    observer?.disconnect();
                }
            },
            { rootMargin: margin },
        );
        observer.observe(element);
    };
    onCleanup(() => observer?.disconnect());
    return { ref, near };
}

/** Formato de los medios según la forma de la ventana: vertical en un teléfono de pie, horizontal en lo demás. */
export function useViewFormat(): Accessor<ViewFormat> {
    const current = () =>
        typeof window === "undefined"
            ? "desktop"
            : viewFormat(window.innerWidth, window.innerHeight);
    const [format, setFormat] = createSignal<ViewFormat>(current());
    if (typeof window !== "undefined") {
        const update = () => setFormat(current());
        window.addEventListener("resize", update, { passive: true });
        onCleanup(() => window.removeEventListener("resize", update));
    }
    return format;
}
