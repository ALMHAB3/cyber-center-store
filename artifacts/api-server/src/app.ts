import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { pool } from "@workspace/db";
import router from "./routes";
import { logger } from "./lib/logger";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: "customer" | "admin" };
      isAuthenticated?: () => boolean;
    }
  }
}

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(async (req, _res, next) => {
  const sessionId = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("voltura_session="))
    ?.slice("voltura_session=".length);

  if (!sessionId || !/^[a-f0-9]{64}$/i.test(sessionId)) {
    req.isAuthenticated = () => false;
    return next();
  }

  try {
    const result = await pool.query<{ id: string; role: "customer" | "admin" }>(
      `SELECT p.id, p.role
       FROM public.sessions s
       JOIN public.profiles p ON p.id = s.user_id
       WHERE s.id = $1 AND s.expires_at > now()
       LIMIT 1`,
      [sessionId],
    );
    const user = result.rows[0];
    req.user = user ? { id: user.id, role: user.role } : undefined;
    req.isAuthenticated = () => Boolean(user);
  } catch (error) {
    req.log.error({ err: error }, "Failed to validate storage session");
    req.isAuthenticated = () => false;
  }
  next();
});

app.use("/api", router);

export default app;
