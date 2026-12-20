declare global {
    interface Window {
        SMARTPOT_CONFIG?: {
            apiUrl?: string;
            mcpUrl?: string;
            mediaUrl?: string;
        };
    }
}

// La URL de la API llega en /config.js, que el contenedor genera al arrancar.
const runtimeUrl =
    typeof window !== "undefined" ? window.SMARTPOT_CONFIG?.apiUrl : undefined;

export const API_URL = (
    runtimeUrl ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:8091"
).replace(/\/+$/, "");

// URL pública del servidor MCP (opcional): la PWA la muestra en la configuración de cada conexión.
const runtimeMcpUrl =
    typeof window !== "undefined" ? window.SMARTPOT_CONFIG?.mcpUrl : undefined;

export const MCP_URL = (
    runtimeMcpUrl ||
    import.meta.env.VITE_MCP_URL ||
    ""
).replace(/\/+$/, "");

// Raíz pública de los medios de hardware (copia de `.github/docs/hardware`: catálogo, secuencias, videos y láminas).
// Sin valor, la página de hardware explica que los medios no están publicados y la barra no la enlaza.
const runtimeMediaUrl =
    typeof window !== "undefined"
        ? window.SMARTPOT_CONFIG?.mediaUrl
        : undefined;

export const MEDIA_URL = (
    runtimeMediaUrl ||
    import.meta.env.VITE_MEDIA_URL ||
    ""
).replace(/\/+$/, "");

export const SITE_URL = "https://smartpot.app";
