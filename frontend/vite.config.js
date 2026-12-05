import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// We run the dev server on 127.0.0.1:5500 on purpose. The certificate API
// (server/certificate-api.js) only allows requests from the origin set in
// CERTIFICATE_ALLOWED_ORIGIN, which defaults to http://127.0.0.1:5500. Keeping
// the same port means certificate upload and verify work with no extra setup.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5500,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5500,
    strictPort: true,
  },
});
