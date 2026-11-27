// Wraps an async controller so a rejected promise goes to the error handler,
// which removes the need for try/catch in every controller.
export const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
