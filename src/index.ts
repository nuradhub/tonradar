import express from "express";
import cors from "cors";
import { env } from "./env";
import { projectsRouter } from "./routes/projects";
import { bot } from "./bot";
import "./admin";
import { startDetector } from "./detector";

const app = express();
app.use(cors({ 
  origin: env.CLIENT_ORIGIN,
  credentials: true 
}));
app.use(express.json({ limit: "100kb" }));

app.get("/", (_req, res) => res.json({ message: 'server is running' }));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/projects", projectsRouter);

app.listen(env.PORT, () => {
  console.log(`API on :${env.PORT}`)
});

bot.start({ onStart: (me) => console.log(`Bot @${me.username} running`) });
if (env.DETECTOR_ENABLED === "true") startDetector();