import "server-only";

export function welcomeDemoAllowed(headers: Pick<Headers, "get" | "has">, env: Readonly<Record<string, string | undefined>> = process.env) {
  const port = /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(env.AUTH_URL ?? "")?.[1];
  const host = headers.get("host");
  return env.NODE_ENV === "development" && !env.VERCEL
    && env.PLANETLS_DEV_LAUNCHER === "approved-loopback"
    && env.NEXT_PUBLIC_PLANETLS_WELCOME_DEMO === "true"
    && Boolean(port && host && [`127.0.0.1:${port}`, `localhost:${port}`].includes(host))
    && !headers.has("forwarded") && !headers.has("x-real-ip")
    && (headers.get("x-forwarded-host") ?? host) === host
    && (headers.get("x-forwarded-port") ?? port) === port
    && (headers.get("x-forwarded-proto") ?? "http") === "http"
    && [null, "127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(headers.get("x-forwarded-for"))
    && headers.get("sec-fetch-site") !== "cross-site";
}
