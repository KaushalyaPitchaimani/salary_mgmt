
import { AppError } from "../utils/appError.js";
import { sendError } from "../utils/apiResponse.js";

export const errorHandler = (err, req, res, next) => {
  console.error(err);

  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors,
    });
  }

  return sendError(res, {
    statusCode: 500,
    message: "Internal server error",
  });
};
