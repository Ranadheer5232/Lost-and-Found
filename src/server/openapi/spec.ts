import { zodToJsonSchema } from "zod-to-json-schema";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/server/validators/auth";
import { createItemSchema } from "@/server/validators/item";
import { reviewClaimSchema, submitClaimSchema } from "@/server/validators/claim";
import {
  completeHandoverSchema,
  recordCustodyEventSchema,
  startHandoverSchema,
} from "@/server/validators/handover";
import { disposeItemSchema, upsertAgeingPolicySchema } from "@/server/validators/ageing";
import { createCategorySchema, createLocationSchema } from "@/server/validators/taxonomy";

function schemaRef(schema: Parameters<typeof zodToJsonSchema>[0], name: string) {
  return zodToJsonSchema(schema, { name, $refStrategy: "none" });
}

export function buildOpenApiSpec() {
  return {
    openapi: "3.0.3",
    info: {
      title: "CampusVerify — Lost & Found API",
      version: "1.0.0",
      description:
        "Contract-first OpenAPI 3 specification generated from Zod validators for the Campus Lost & Found Platform with Ownership Verification and Custody Chain.",
    },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: {
        cookieAuth: { type: "apiKey", in: "cookie", name: "authjs.session-token" },
        cronBearer: { type: "http", scheme: "bearer" },
      },
      schemas: {
        RegisterInput: schemaRef(registerSchema, "RegisterInput"),
        LoginInput: schemaRef(loginSchema, "LoginInput"),
        ForgotPasswordInput: schemaRef(forgotPasswordSchema, "ForgotPasswordInput"),
        ResetPasswordInput: schemaRef(resetPasswordSchema, "ResetPasswordInput"),
        ChangePasswordInput: schemaRef(changePasswordSchema, "ChangePasswordInput"),
        CreateItemInput: schemaRef(createItemSchema, "CreateItemInput"),
        SubmitClaimInput: schemaRef(submitClaimSchema, "SubmitClaimInput"),
        ReviewClaimInput: schemaRef(reviewClaimSchema, "ReviewClaimInput"),
        StartHandoverInput: schemaRef(startHandoverSchema, "StartHandoverInput"),
        CompleteHandoverInput: schemaRef(completeHandoverSchema, "CompleteHandoverInput"),
        RecordCustodyEventInput: schemaRef(recordCustodyEventSchema, "RecordCustodyEventInput"),
        UpsertAgeingPolicyInput: schemaRef(upsertAgeingPolicySchema, "UpsertAgeingPolicyInput"),
        DisposeItemInput: schemaRef(disposeItemSchema, "DisposeItemInput"),
        CreateCategoryInput: schemaRef(createCategorySchema, "CreateCategoryInput"),
        CreateLocationInput: schemaRef(createLocationSchema, "CreateLocationInput"),
      },
    },
    paths: {
      "/api/health": { get: { summary: "Liveness check", responses: { "200": { description: "OK" } } } },
      "/api/ready": { get: { summary: "Readiness check (Mongo + Redis)", responses: { "200": { description: "Ready" }, "503": { description: "Degraded" } } } },
      "/api/auth/register": {
        post: {
          summary: "Register student or staff account",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/RegisterInput" } } } },
          responses: { "201": { description: "Created" } },
        },
      },
      "/api/auth/forgot-password": {
        post: {
          summary: "Request password reset link (enumeration-safe)",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ForgotPasswordInput" } } } },
          responses: { "200": { description: "Generic success message" } },
        },
      },
      "/api/auth/reset-password": {
        get: { summary: "Validate password reset token", responses: { "200": { description: "Validity flag" } } },
        post: {
          summary: "Complete password reset and invalidate sessions",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ResetPasswordInput" } } } },
          responses: { "200": { description: "Password reset" } },
        },
      },
      "/api/auth/change-password": {
        post: {
          summary: "Change password (authenticated)",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ChangePasswordInput" } } } },
          responses: { "200": { description: "Password changed" } },
        },
      },
      "/api/public/board": { get: { summary: "Query public redacted board", responses: { "200": { description: "Paginated public items" } } } },
      "/api/public/map": { get: { summary: "Generalized campus zone hotspots", responses: { "200": { description: "Zone aggregates" } } } },
      "/api/items": {
        get: { summary: "List current user's reports", security: [{ cookieAuth: [] }], responses: { "200": { description: "Items" } } },
        post: {
          summary: "Create lost or found item report",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateItemInput" } } } },
          responses: { "201": { description: "Item created" } },
        },
      },
      "/api/matches": { get: { summary: "List match suggestions (public DTOs only)", security: [{ cookieAuth: [] }], responses: { "200": { description: "Matches" } } } },
      "/api/items/{id}/claims": {
        post: {
          summary: "Submit ownership verification claim",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SubmitClaimInput" } } } },
          responses: { "201": { description: "Claim evaluated" } },
        },
      },
      "/api/claims/{id}/review": {
        post: {
          summary: "Security/Admin manual claim review",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ReviewClaimInput" } } } },
          responses: { "200": { description: "Claim updated" } },
        },
      },
      "/api/handovers/{claimId}/start": {
        post: {
          summary: "Start supervised handover and issue 6-digit OTP to claimant",
          security: [{ cookieAuth: [] }],
          responses: { "201": { description: "OTP issued" } },
        },
      },
      "/api/handovers/{claimId}/complete": {
        post: {
          summary: "Complete handover with OTP + signature PNG and generate PDF proof",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CompleteHandoverInput" } } } },
          responses: { "200": { description: "Handover completed" } },
        },
      },
      "/api/custody/{itemId}": {
        get: { summary: "Get hash-chained custody timeline & verification status", security: [{ cookieAuth: [] }], responses: { "200": { description: "Timeline" } } },
        post: {
          summary: "Append security custody event (append-only)",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/RecordCustodyEventInput" } } } },
          responses: { "201": { description: "Event appended" } },
        },
      },
      "/api/jobs/ageing": {
        post: {
          summary: "Run unclaimed-item ageing sweep",
          security: [{ cronBearer: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "Sweep summary" } },
        },
      },
      "/api/admin/items/{id}/dispose": {
        post: {
          summary: "Admin approve disposal disposition",
          security: [{ cookieAuth: [] }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/DisposeItemInput" } } } },
          responses: { "200": { description: "Disposed" } },
        },
      },
      "/api/admin/analytics": { get: { summary: "Admin KPIs & charts", security: [{ cookieAuth: [] }], responses: { "200": { description: "Analytics" } } } },
      "/api/events/stream": { get: { summary: "SSE real-time notifications", security: [{ cookieAuth: [] }], responses: { "200": { description: "text/event-stream" } } } },
    },
  };
}
