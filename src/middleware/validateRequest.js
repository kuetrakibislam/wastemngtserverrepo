import ApiError from "../utils/ApiError.js";

function formatIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path?.join(".") || "body",
    message: issue.message,
  }));
}

/**
 * Validates and replaces req.body / req.query / req.params with the parsed,
 * typed result of a Zod schema. Invalid payloads never reach controllers.
 */
export function validate(schema, source = "body") {
  return function validateMiddleware(req, res, next) {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      return next(
        ApiError.badRequest("Validation failed", "VALIDATION_ERROR", formatIssues(result.error.issues))
      );
    }

    if (source === "query") {
      // req.query is a getter in Express 5; store parsed values separately.
      req.validatedQuery = result.data;
    } else {
      req[source] = result.data;
    }

    return next();
  };
}

export default validate;
