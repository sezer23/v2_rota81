import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { fileURLToPath } from "node:url";
import { createApp } from "./server/app";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: [
    path.join(__dirname, ".env.local"),
    path.join(__dirname, ".env")
  ],
  override: false
});

async function startServer() {
  const app = createApp();

  const distPath = path.resolve(__dirname, "dist");

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");

    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));

    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Rota81 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();