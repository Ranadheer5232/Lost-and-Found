import { test, expect, type Page } from "@playwright/test";

async function signInWithCredentials(page: Page, email: string, password = "CampusUser123!") {
  await page.goto("/login");
  await page.getByLabel("University Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("main").getByRole("button", { name: /^Sign In$/i }).click();
  await expect(page).toHaveURL(/\/board/);
}

test.describe("CampusVerify Critical E2E Flows", () => {
  test("(a) full flow: report found -> report lost -> match -> claim -> verify -> OTP + signature handover -> PDF proof", async ({
    browser,
  }) => {
    const securityCtx = await browser.newContext();
    const studentCtx = await browser.newContext();
    const secPage = await securityCtx.newPage();
    const stuPage = await studentCtx.newPage();

    // 1. Security logs in and reports a Found item with private details & 2 verification questions
    await signInWithCredentials(secPage, "security@lpu.in");

    await secPage.goto("/report/found");
    const uniqueTitle = `E2E Titanium Keyfob ${Date.now()}`;
    await secPage.getByLabel("Item Title").fill(uniqueTitle);
    await secPage
      .getByLabel("Description")
      .fill("Found titanium keyfob near library circulation entrance");
    await secPage.getByLabel("Color", { exact: true }).fill("Titanium");
    await secPage.getByLabel("Brand", { exact: true }).fill("Orbitkey");
    await secPage.getByLabel("Serial Number / Last 4 Digits").fill("E2E-SECRET-7711");
    await secPage.getByLabel("Question 1", { exact: true }).fill("What animal charm is attached?");
    await secPage.getByLabel("Expected Answer", { exact: true }).first().fill("Owl");
    await secPage.getByLabel("Question 2", { exact: true }).fill("How many keys are on the ring?");
    await secPage.getByLabel("Expected Answer", { exact: true }).nth(1).fill("4");
    await secPage.getByRole("button", { name: /Submit Found Report/i }).click();
    await expect(secPage).toHaveURL(/\/items\/[a-f0-9]+/);
    const foundUrl = secPage.url();
    const foundId = foundUrl.split("/items/")[1]!;

    // 2. Student logs in and reports matching Lost item
    await signInWithCredentials(stuPage, "student@lpu.in");

    await stuPage.goto("/report/lost");
    await stuPage.getByLabel("Item Title").fill(uniqueTitle);
    await stuPage
      .getByLabel("Description")
      .fill("Lost titanium Orbitkey keyfob near library");
    await stuPage.getByLabel("Color", { exact: true }).fill("Titanium");
    await stuPage.getByLabel("Brand", { exact: true }).fill("Orbitkey");
    await stuPage.getByRole("button", { name: /Submit Lost Report/i }).click();
    await expect(stuPage).toHaveURL(/\/items\/[a-f0-9]+/);

    // 3. Student opens Matches and navigates to Verify & Claim
    await stuPage.goto("/matches");
    await expect(stuPage.getByText(uniqueTitle).first()).toBeVisible();

    await stuPage.goto(`/items/${foundId}/claim`);
    await stuPage.getByLabel(/What animal charm is attached/i).fill("Owl");
    await stuPage.getByLabel(/How many keys are on the ring/i).fill("4");
    await stuPage.getByRole("button", { name: /Submit Ownership Answers/i }).click();
    await expect(stuPage.getByText(/Outcome: AUTO_PASSED/i).first()).toBeVisible();

    // 4. Security opens Claims queue and runs Handover Wizard
    await secPage.goto("/security/claims");
    await expect(secPage.getByText(uniqueTitle).first()).toBeVisible();
    await secPage.getByRole("link", { name: "Run Handover Wizard" }).first().click();
    await expect(secPage).toHaveURL(/\/security\/handover\/[a-f0-9]+/);

    await secPage.getByRole("button", { name: /Start Handover & Send OTP/i }).click();
    await expect(secPage.getByText(/Resend OTP/i)).toBeVisible();

    // 5. Student receives 6-digit OTP over live SSE without saving plaintext OTP to Notification DB
    const otpBanner = stuPage.getByText(/Provide this 6-digit OTP/i).first();
    await expect(otpBanner).toBeVisible({ timeout: 10000 });
    const bannerText = await otpBanner.innerText();
    const otpCode = bannerText.match(/\b(\d{6})\b/)?.[1];
    expect(otpCode).toBeTruthy();

    const savedNotifsText = await (await stuPage.request.get("/api/notifications")).text();
    expect(savedNotifsText).not.toContain(otpCode!);

    // 6. Security enters OTP, draws signature on canvas, and completes handover
    await secPage.getByLabel(/Claimant 6-Digit OTP/i).fill(otpCode!);
    const canvas = secPage.locator("canvas");
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    await secPage.mouse.move(box!.x + 30, box!.y + 40);
    await secPage.mouse.down();
    await secPage.mouse.move(box!.x + 150, box!.y + 80);
    await secPage.mouse.up();

    await secPage.getByRole("button", { name: /Verify OTP & Complete Handover/i }).click();
    await expect(secPage.getByText(/Handover Complete!/i).first()).toBeVisible();
    const proofLink = secPage.getByRole("link", { name: /Download Signed Handover Proof/i });
    await expect(proofLink).toBeVisible();
    const proofHref = await proofLink.getAttribute("href");
    const pdfRes = await secPage.request.get(proofHref!);
    expect(pdfRes.status()).toBe(200);
    expect((await pdfRes.body()).subarray(0, 4).toString("ascii")).toBe("%PDF");

    // 7. Verify Custody Chain shows verified integrity
    await secPage.goto(`/custody/${foundId}`);
    await expect(secPage.getByText(/Chain Integrity Verified/i)).toBeVisible();
    await expect(secPage.getByText("HANDOVER_COMPLETED")).toBeVisible();

    await securityCtx.close();
    await studentCtx.close();
  });

  test("(b) public board redaction hides private details and reporter identity", async ({
    page,
    request,
  }) => {
    await page.goto("/board");
    await expect(page.getByRole("heading", { name: /Public Lost & Found Register/i })).toBeVisible();

    const apiRes = await request.get("/api/public/board");
    expect(apiRes.status()).toBe(200);
    const bodyText = await apiRes.text();
    expect(bodyText).not.toContain("LPU-SEC-");
    expect(bodyText).not.toContain("staff@lpu.in");
    expect(bodyText).not.toContain("security@lpu.in");
    expect(bodyText).not.toContain("orig/");
  });

  test("(d) lost item reported by one student appears in real time on another student's open board", async ({
    browser,
  }) => {
    const viewerCtx = await browser.newContext();
    const reporterCtx = await browser.newContext();
    const viewerPage = await viewerCtx.newPage();
    const reporterPage = await reporterCtx.newPage();

    // Viewer opens /board and waits for SSE live connection
    await viewerPage.goto("/board");
    await expect(viewerPage.getByText(/Live register updates/i)).toBeVisible();

    // Reporter signs in as Student and files a Lost item
    await signInWithCredentials(reporterPage, "student@lpu.in");

    const lostTitle = `Realtime LPU Casio Calculator ${Date.now()}`;
    await reporterPage.goto("/report/lost");
    await reporterPage.getByLabel("Item Title").fill(lostTitle);
    await reporterPage
      .getByLabel("Description")
      .fill("Lost silver Casio scientific calculator after CSE lecture in Block 32");
    await reporterPage.getByRole("button", { name: /Submit Lost Report/i }).click();
    await expect(reporterPage).toHaveURL(/\/items\/[a-f0-9]+/);

    // Viewer's already-open /board tab receives SSE board-update and renders the new lost item WITHOUT reload
    await expect(viewerPage.getByText(lostTitle)).toBeVisible({ timeout: 10000 });

    await viewerCtx.close();
    await reporterCtx.close();
  });

  test("(c) RBAC denial blocks students and anonymous users from privileged endpoints, orig files, and admin/security shells", async ({
    page,
    request,
  }) => {
    // Unauthenticated API calls rejected with 401
    const unauthMine = await request.get("/api/items/mine");
    expect(unauthMine.status()).toBe(401);

    // Anonymous visitors cannot load /admin or /security page shells (server redirect to /login)
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/security");
    await expect(page).toHaveURL(/\/login/);

    // Verify CSP header blocks unsafe-inline and unsafe-eval scripts in production
    const boardPageRes = await request.get("/board");
    const csp = boardPageRes.headers()["content-security-policy"] || "";
    expect(csp).toContain("nonce-");
    expect(csp).not.toContain("'unsafe-inline' 'unsafe-eval'");

    // Demo buttons and credentials must NOT be exposed by default
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Login as Admin" })).toHaveCount(0);

    // Sign in as Student
    await signInWithCredentials(page, "student@lpu.in");

    // Student cannot load /admin or /security shells (redirected to /board)
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/board/);
    await page.goto("/security");
    await expect(page).toHaveURL(/\/board/);

    // Student cannot access admin analytics or security claims
    const adminRes = await page.request.get("/api/admin/analytics");
    expect(adminRes.status()).toBe(403);

    const secClaimsRes = await page.request.get("/api/claims");
    expect(secClaimsRes.status()).toBe(403);

    const secItemsRes = await page.request.get("/api/security/items");
    expect(secItemsRes.status()).toBe(403);

    // Student cannot fetch unblurred orig/ image files (even with a valid key)
    const boardJson = await (await request.get("/api/public/board?limit=1")).json();
    const blurredUrl: string | undefined = boardJson.items?.[0]?.blurredImageUrls?.[0];
    if (blurredUrl) {
      const origUrl = blurredUrl.replace("/api/files/blurred/", "/api/files/orig/");
      const stuOrigRes = await page.request.get(origUrl);
      expect(stuOrigRes.status()).toBe(403);
      const anonOrigRes = await request.get(origUrl);
      expect(anonOrigRes.status()).toBe(401);
      const pubBlurRes = await request.get(blurredUrl);
      expect(pubBlurRes.status()).toBe(200);
    }
  });
});
