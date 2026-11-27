import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the app calls /api on its own address and Vite forwards it to the API.
    // The browser then sees one origin, exactly like production on Vercel, so the
    // httpOnly login cookie just works and no CORS setup is needed.
    proxy: {
      "/api": { target: process.env.VITE_PROXY_TARGET || "http://localhost:5000", changeOrigin: true }
    }
  },
  build: { sourcemap: false },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.js"],
    css: false
  }
});
