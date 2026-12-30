const PORT = Number(process.env.PORT ?? 8080);
const server = Bun.serve({
  port: PORT,
  fetch(req) {
    if (new URL(req.url).pathname === "/healthz") return new Response("ok\n");
    return Response.json(
      { error: "Nothing here." },
      { status: 404, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } },
    );
  },
});
console.log(`basket on ${server.port}`);