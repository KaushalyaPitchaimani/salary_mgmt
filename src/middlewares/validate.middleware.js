
import { sendError } from "../utils/apiResponse.js";

export const validate = (schema) => {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));

      return sendError(res, {
        statusCode: 400,
        message: "Validation failed",
        errors,
      });
    }

    req.body = result.data;

    next();
  };
};
