import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { buildOpenApiSpec } from "@/server/openapi/spec";
import { GET as openapiGet } from "@/app/api/openapi.json/route";
import { GET as docsGet } from "@/app/api/docs/route";

describe("Phase 13: OpenAPI Contract & Swagger UI", () => {
  it("generates a valid OpenAPI 3.0.3 spec from Zod schemas and serves Swagger UI at /api/docs", async () => {
    const spec = buildOpenApiSpec();
    expect(spec.openapi).toBe("3.0.3");
    expect(Object.keys(spec.components.schemas).length).toBeGreaterThanOrEqual(12);
    expect(spec.paths["/api/items"]).toBeDefined();
    expect(spec.paths["/api/handovers/{claimId}/complete"]).toBeDefined();

    const jsonRes = await openapiGet();
    expect(jsonRes.status).toBe(200);
    const json = await jsonRes.json();
    expect(json.info.title).toContain("CampusVerify");

    const docsRes = await docsGet(
      new NextRequest("http://localhost:3000/api/docs", {
        headers: { "x-nonce": "testnonce123" },
      }),
    );
    expect(docsRes.status).toBe(200);
    const html = await docsRes.text();
    expect(html).toContain("SwaggerUIBundle");
    expect(html).toContain("/api/openapi.json");
    expect(html).toContain('nonce="testnonce123"');
  });
});
