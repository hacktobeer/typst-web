import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { handleApi } from "./server/http.mjs";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "typst-api",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith("/api/")) return handleApi(req, res);
          next();
        });
      },
    },
  ],
  server: { port: 5173 },
});
