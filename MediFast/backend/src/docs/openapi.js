// Builds the OpenAPI 3.1 description of the API by walking the real Express router.
// Request schemas come straight from the Zod validators attached to each route, and
// roles from authorize(), so the documentation can't drift away from the code.
import { z } from "zod";
import routes from "../routes/index.js";
import { authenticate } from "../middleware/auth.js";
import { prescriptionUpload } from "../middleware/upload.js";

// One-line descriptions, keyed by "METHOD /path" as written in routes/index.js.
const SUMMARIES = {
  "GET /health": "Health check",
  "GET /config": "Public settings: which optional features are switched on",
  "POST /auth/register": "Create a student account and sign in",
  "POST /auth/login": "Sign in. Sets the httpOnly refresh cookie and returns a short-lived access token",
  "POST /auth/refresh": "Swap the refresh cookie for a new access token (rotates the cookie)",
  "POST /auth/logout": "Sign out and revoke the refresh cookie",
  "GET /auth/me": "The signed-in user",
  "PATCH /auth/me": "Update name, phone or hostel",
  "POST /auth/me/password": "Change password; signs out other devices",
  "GET /notifications": "Latest notifications and unread count",
  "POST /notifications/read-all": "Mark every notification read",
  "POST /notifications/:id/read": "Mark one notification read",
  "POST /realtime/auth": "Authorise a Pusher private channel (called by pusher-js)",
  "GET /categories": "Medicine categories",
  "GET /medicines": "Search the catalogue (paginated)",
  "GET /medicines/:id": "One medicine and the pharmacies that stock it",
  "GET /pharmacies": "Active pharmacies",
  "GET /pharmacies/:id": "One pharmacy",
  "GET /pharmacies/dashboard/orders/list": "Pharmacy dashboard: orders",
  "GET /pharmacies/dashboard/inventory": "Pharmacy dashboard: stock",
  "PATCH /pharmacies/dashboard/inventory/:id": "Change stock or price for one medicine",
  "PATCH /pharmacies/dashboard/status": "Open or close the pharmacy",
  "POST /orders": "Place an order (cash on delivery or online)",
  "GET /orders": "The student's orders",
  "GET /orders/:id": "One order with items, status history and live location",
  "POST /orders/:id/cancel": "Cancel before the pharmacy accepts (refunds online payments)",
  "POST /orders/:id/pay": "Start or restart the online payment",
  "POST /orders/:id/payment/verify": "Confirm a Razorpay payment (signature checked)",
  "GET /cron/expire-payments": "Cancel unpaid online orders (Vercel Cron, needs CRON_SECRET)",
  "PATCH /orders/:id/status": "Move an order to its next status",
  "GET /delivery/orders": "Delivery dashboard: mine, available, upcoming",
  "POST /delivery/orders/:id/claim": "Accept a delivery (first come, first served)",
  "POST /delivery/orders/:id/location": "Share the delivery partner's live position",
  "GET /maps/search": "Find places near campus (OpenStreetMap)",
  "GET /maps/reverse": "Turn coordinates into an address",
  "GET /maps/route": "Road route, distance and time between two points",
  "POST /prescriptions": "Upload a prescription to a pharmacy (multipart form)",
  "GET /prescriptions": "The student's prescriptions",
  "GET /prescriptions/pharmacy/all": "Pharmacy review queue",
  "GET /prescriptions/:id/file": "The prescription file (owner, that pharmacy, admins)",
  "PATCH /prescriptions/:id": "Verify or reject a prescription",
  "GET /admin/stats": "Admin dashboard numbers",
  "GET /admin/users": "List users",
  "POST /admin/users": "Create a staff account",
  "PATCH /admin/users/:id": "Change a user's role, pharmacy or active state",
  "GET /admin/pharmacies": "All pharmacies, including inactive",
  "POST /admin/pharmacies": "Add a pharmacy",
  "PATCH /admin/pharmacies/:id": "Edit a pharmacy",
  "GET /admin/medicines": "All medicines, including inactive",
  "POST /admin/medicines": "Add a medicine",
  "PATCH /admin/medicines/:id": "Edit a medicine"
};

const jsonSchema = schema => {
  const out = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  delete out.$schema;
  return out;
};

function parametersFrom(schema, where) {
  const s = jsonSchema(schema);
  return Object.entries(s.properties || {}).map(([name, prop]) => ({
    name, in: where, required: where === "path" || (s.required || []).includes(name), schema: prop
  }));
}

export function buildOpenApi() {
  const paths = {};
  for (const layer of routes.stack) {
    if (!layer.route) continue;
    const route = layer.route;
    const handlers = route.stack.map(l => l.handle);
    const method = Object.keys(route.methods)[0];
    const key = `${method.toUpperCase()} ${route.path}`;
    const op = { summary: SUMMARIES[key] || key, tags: [route.path.split("/")[1]], responses: {} };

    const needsAuth = handlers.includes(authenticate);
    const roles = handlers.find(f => f.roles)?.roles;
    if (needsAuth) op.security = [{ bearerAuth: [] }];
    if (roles) op.description = `Roles: ${roles.join(", ")}`;
    if (route.path.startsWith("/cron/")) op.security = [{ cronSecret: [] }];

    const schemas = Object.assign({}, ...handlers.filter(f => f.schemas).map(f => f.schemas));
    const parameters = [];
    if (schemas.params) parameters.push(...parametersFrom(schemas.params, "path"));
    else for (const [, name] of route.path.matchAll(/:(\w+)/g)) parameters.push({ name, in: "path", required: true, schema: { type: "string" } });
    if (schemas.query) parameters.push(...parametersFrom(schemas.query, "query"));
    if (parameters.length) op.parameters = parameters;

    if (handlers.includes(prescriptionUpload)) {
      const fields = schemas.body ? jsonSchema(schemas.body) : { type: "object", properties: {} };
      op.requestBody = { required: true, content: { "multipart/form-data": { schema: {
        ...fields, properties: { ...fields.properties, prescription: { type: "string", format: "binary", description: "JPG, PNG or PDF, up to 4 MB" } },
        required: [...(fields.required || []), "prescription"]
      } } } };
    } else if (schemas.body) {
      op.requestBody = { required: true, content: { "application/json": { schema: jsonSchema(schemas.body) } } };
    }

    op.responses["200"] = { description: "Success. JSON with `success: true`." };
    if (schemas.body || schemas.query || schemas.params) op.responses["400"] = { $ref: "#/components/responses/ValidationError" };
    if (needsAuth) op.responses["401"] = { description: "Not signed in, or the access token expired (call /auth/refresh)" };
    if (roles) op.responses["403"] = { description: "Your role can't do this" };

    const path = route.path.replace(/:(\w+)/g, "{$1}");
    (paths[path] ??= {})[method] = op;
  }

  paths["/payments/razorpay/webhook"] = { post: {
    summary: "Razorpay webhook (signed with RAZORPAY_WEBHOOK_SECRET in X-Razorpay-Signature)",
    tags: ["payments"], responses: { 200: { description: "Processed" }, 400: { description: "Bad signature" } }
  } };

  return {
    openapi: "3.1.0",
    info: {
      title: "MediFast API",
      version: "1.0.0",
      description: "Hyperlocal medicine delivery for a college campus. Sign in with POST /auth/login, then click Authorize and paste the `token` from the response."
    },
    servers: [{ url: "/api" }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        cronSecret: { type: "http", scheme: "bearer", description: "CRON_SECRET" }
      },
      responses: {
        ValidationError: {
          description: "Invalid input",
          content: { "application/json": { example: { success: false, message: "Enter a valid email address", errors: [{ field: "email", message: "Enter a valid email address" }] } } }
        }
      }
    },
    paths
  };
}

// A small HTML page that loads Swagger UI from a CDN and points it at /api/openapi.json.
export const docsPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MediFast API docs</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css">
<style>body{margin:0}.topbar{display:none}</style></head>
<body><div id="ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
<script src="/api/docs/init.js"></script></body></html>`;

// Kept as a separate file (not inline) so the page works under a strict Content-Security-Policy.
export const docsInit = `window.ui = SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#ui", persistAuthorization: true, tryItOutEnabled: true });`;
