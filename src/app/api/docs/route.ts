import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const nonce = (req.headers.get("x-nonce") || "").replace(/[^A-Za-z0-9+/=_-]/g, "");
  const nonceAttr = nonce ? ` nonce="${nonce}"` : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CampusVerify API Docs (Swagger UI)</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script${nonceAttr} src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script${nonceAttr}>
    window.onload = function() {
      if (window.SwaggerUIBundle) {
        window.SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#swagger-ui" });
      }
    };
  </script>
</body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
