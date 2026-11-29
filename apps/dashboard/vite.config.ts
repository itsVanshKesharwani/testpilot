import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * The dashboard talks to the API through `/api`. When the API process is not
 * running the proxy used to die with an empty 500, which the UI surfaced as a
 * useless "Request failed (500)". Answer with a clear, actionable JSON error
 * instead so the banner can tell the user exactly what to start.
 */
const API_DOWN = JSON.stringify({
  error:
    "Cannot reach the TestPilot API - it is not running on http://localhost:8787. Start it with `npm run dev` (API + dashboard together), then this page recovers on its own.",
});

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("error", (_err, _req, res) => {
            // `res` is a ServerResponse for normal requests, a Socket while
            // streaming/upgrade - only answer the former.
            if (res && "writeHead" in res && typeof res.writeHead === "function" && !res.headersSent) {
              res.writeHead(503, { "Content-Type": "application/json" });
              res.end(API_DOWN);
            }
          });
        },
      },
    },
  },
});
