import assert from "node:assert/strict";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(new Request("http://localhost/", { headers: { accept: "text/html" } }), {
    ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
  }, { waitUntil() {}, passThroughOnException() {} });
}

test("muestra el estudio de miniaturas local", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<html lang="es">/i);
  assert.match(html, /<title>ThumbForge — Miniaturas de YouTube en 4K<\/title>/i);
  assert.match(html, /100% LOCAL · SIN IA/);
  assert.match(html, /3840 × 2160/);
  assert.match(html, /2160 × 3840/);
  assert.match(html, /Generar miniaturas 4K/);
  assert.equal((html.match(/<option>Yellowtail<\/option>/g) ?? []).length, 2);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});
