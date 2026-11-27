import { badRequest } from "../utils/httpError.js";

// validate({ body, query, params }) checks each part of the request against a Zod schema.
// On success the parsed (and type-converted) values replace the originals; on failure
// the client gets a 400 with the first problem as the message and all problems in `errors`.
export const validate = schemas => Object.assign((req, res, next) => {
  for (const part of ["params", "query", "body"]) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const errors = result.error.issues.map(i => ({ field: i.path.join("."), message: i.message }));
      return next(badRequest(errors[0].message, errors));
    }
    // Express 5 makes req.query a getter, so store parsed values on req.valid as well.
    req.valid = { ...req.valid, [part]: result.data };
    if (part !== "query") req[part] = result.data;
  }
  next();
}, { schemas }); // the schemas are also read by docs/openapi.js to document each route
